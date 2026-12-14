import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { config } from '../config.js';
import { health } from '../health.js';
import { store } from '../store.js';
import { log } from '../logger.js';
import { collectGuildMetrics, protectionScore } from '../stats.js';
import { applySettingsForm, textChannels } from './forms.js';
import { link, renderDashboard, renderLogin } from './pages.js';

const logger = log.child('web');
const SESSION_HOURS = 12;
const MAX_BODY_BYTES = 128 * 1024;
const LOGIN_WINDOW_MS = 10 * 60_000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map();

const sha256 = (value) => createHash('sha256').update(String(value)).digest();
const sign = (value) => createHmac('sha256', sha256(config.webAdminToken)).update(value).digest('base64url');

function makeSession() {
  const expires = String(Date.now() + SESSION_HOURS * 3_600_000);
  return `${expires}.${sign(expires)}`;
}

function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return cookies;
}

function isLoggedIn(request) {
  const raw = parseCookies(request.headers.cookie).sentinel_session;
  if (!raw) return false;
  const [expires, signature] = raw.split('.');
  if (!expires || !signature || !/^\d+$/.test(expires)) return false;
  if (Number(expires) < Date.now()) return false;
  const expected = Buffer.from(sign(expires));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function tokenMatches(input) {
  const expected = sha256(config.webAdminToken);
  const actual = sha256(input);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function tooManyFailures(ip) {
  const entry = loginFailures.get(ip);
  return Boolean(entry && entry.resetAt > Date.now() && entry.count >= LOGIN_MAX_FAILURES);
}

function recordFailure(ip) {
  const now = Date.now();
  const entry = loginFailures.get(ip);
  if (!entry || entry.resetAt < now) loginFailures.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  else entry.count += 1;
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('The request body is too large.'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function securityHeaders(response) {
  response.setHeader('x-frame-options', 'DENY');
  response.setHeader('x-content-type-options', 'nosniff');
  response.setHeader('referrer-policy', 'no-referrer');
  response.setHeader('cache-control', 'no-store');
  response.setHeader(
    'content-security-policy',
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  );
}

function sendHtml(response, status, body) {
  securityHeaders(response);
  response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
  response.end(body);
}

function redirect(response, location) {
  response.writeHead(303, { location, 'cache-control': 'no-store' });
  response.end();
}

function crossSite(request) {
  const origin = request.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.host;
  } catch {
    return true;
  }
}

function stripBase(pathname) {
  if (config.webBasePath === '/') return pathname;
  if (pathname === config.webBasePath) return '/';
  if (pathname.startsWith(`${config.webBasePath}/`)) return pathname.slice(config.webBasePath.length);
  return null;
}

function sessionCookie(request) {
  const secure = request.headers['x-forwarded-proto'] === 'https' || Boolean(request.socket.encrypted);
  return [
    `sentinel_session=${makeSession()}`,
    `Path=${config.webBasePath}`,
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${SESSION_HOURS * 3600}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

export function startWebServer(client) {
  if (!config.webPort) return null;

  if (!config.webAdminToken || config.webAdminToken.length < 16) {
    logger.warn('WEB_PORT is set but WEB_ADMIN_TOKEN is missing or shorter than 16 characters. The web panel is off.');
    return null;
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error) => {
      logger.error(`Web request failed: ${error.stack ?? error.message}`);
      if (!response.headersSent) sendHtml(response, 500, 'Internal error. See the bot log.');
      else response.end();
    });
  });

  async function handle(request, response) {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const route = stripBase(url.pathname);
    if (route === null) {
      sendHtml(response, 404, 'Not found.');
      return;
    }

    if (request.method === 'GET' && route === '/login') {
      if (isLoggedIn(request)) {
        redirect(response, `${link(config.webBasePath, '/')}${url.search}`);
        return;
      }
      sendHtml(response, 200, renderLogin({ base: config.webBasePath, publicUrl: config.webPublicUrl }));
      return;
    }

    if (request.method === 'POST' && route === '/login') {
      if (crossSite(request)) {
        sendHtml(response, 403, 'Cross-site request blocked.');
        return;
      }
      const ip = request.socket.remoteAddress ?? 'unknown';
      if (tooManyFailures(ip)) {
        sendHtml(
          response,
          429,
          renderLogin({
            base: config.webBasePath,
            publicUrl: config.webPublicUrl,
            error: 'Too many tries. Wait 10 minutes, then try again.',
          }),
        );
        return;
      }
      const form = new URLSearchParams(await readBody(request));
      if (!tokenMatches(form.get('token') ?? '')) {
        recordFailure(ip);
        logger.warn(`Web login failed from ${ip}.`);
        sendHtml(
          response,
          401,
          renderLogin({
            base: config.webBasePath,
            publicUrl: config.webPublicUrl,
            error: 'That token is not correct.',
          }),
        );
        return;
      }
      loginFailures.delete(ip);
      response.setHeader('set-cookie', sessionCookie(request));
      redirect(response, link(config.webBasePath, '/'));
      return;
    }

    if (request.method === 'POST' && route === '/logout') {
      if (crossSite(request)) {
        sendHtml(response, 403, 'Cross-site request blocked.');
        return;
      }
      response.setHeader(
        'set-cookie',
        `sentinel_session=; Path=${config.webBasePath}; HttpOnly; SameSite=Strict; Max-Age=0`,
      );
      redirect(response, link(config.webBasePath, '/login'));
      return;
    }

    if (!isLoggedIn(request)) {
      if (request.method === 'GET') {
        sendHtml(response, 200, renderLogin({ base: config.webBasePath, publicUrl: config.webPublicUrl }));
      } else {
        sendHtml(response, 401, 'Log in first.');
      }
      return;
    }

    const guilds = [...client.guilds.cache.values()].sort((a, b) => a.name.localeCompare(b.name));

    if (request.method === 'GET' && route === '/') {
      const guild = guilds.find((item) => item.id === url.searchParams.get('guild')) ?? guilds[0] ?? null;
      const snapshot = health.snapshot();
      const score = health.score({ ping: client.ws.ping });

      if (!guild) {
        sendHtml(
          response,
          200,
          renderDashboard({
            base: config.webBasePath,
            guilds,
            health: { ...score, snapshot, ping: client.ws.ping },
            publicUrl: config.webPublicUrl,
            inviteUrl: `https://discord.com/api/oauth2/authorize?client_id=${client.application?.id ?? config.clientId}&permissions=1099780156630&scope=bot%20applications.commands`,
          }),
        );
        return;
      }

      const settings = store.settings(guild.id);
      sendHtml(
        response,
        200,
        renderDashboard({
          base: config.webBasePath,
          guilds,
          guild,
          settings,
          channels: textChannels(guild),
          metrics: collectGuildMetrics(guild, client),
          protection: protectionScore(settings),
          health: { ...score, snapshot, ping: client.ws.ping },
          saved: url.searchParams.get('saved') === '1',
          notes: (url.searchParams.get('note') ?? '').slice(0, 400),
          publicUrl: config.webPublicUrl,
        }),
      );
      return;
    }

    if (request.method === 'POST' && (route === '/save' || route === '/reset')) {
      if (crossSite(request)) {
        sendHtml(response, 403, 'Cross-site request blocked.');
        return;
      }
      const form = new URLSearchParams(await readBody(request));
      const guild = guilds.find((item) => item.id === form.get('guild'));
      if (!guild) {
        sendHtml(response, 404, 'That server is not in the bot list.');
        return;
      }

      if (route === '/reset') {
        store.reset(guild.id);
        logger.info(`Settings reset from the web panel: ${guild.name} (${guild.id}).`);
        redirect(response, `${link(config.webBasePath, '/')}?guild=${guild.id}&saved=1`);
        return;
      }

      const settings = store.settings(guild.id);
      const notes = applySettingsForm(settings, form);
      store.save();
      logger.info(`Settings saved from the web panel: ${guild.name} (${guild.id}).`);
      const note = notes.length > 0 ? `&note=${encodeURIComponent(notes.join(' ').slice(0, 400))}` : '';
      redirect(response, `${link(config.webBasePath, '/')}?guild=${guild.id}&saved=1${note}`);
      return;
    }

    sendHtml(response, 404, 'Not found.');
  }

  server.on('error', (error) => logger.warn(`Web panel error: ${error.message}`));
  server.listen(config.webPort, config.webHost, () => {
    logger.info(`Settings page on http://${config.webHost}:${config.webPort}${config.webBasePath}`);
  });
  return server;
}
