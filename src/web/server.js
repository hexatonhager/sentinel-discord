import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { config } from '../config.js';
import { health } from '../health.js';
import { store } from '../store.js';
import { log } from '../logger.js';
import { collectGuildMetrics, protectionScore } from '../stats.js';
import {
  canManageServer,
  discordAuthorizeUrl,
  discordIdentity,
  discordLoginReady,
  discordRedirectUri,
} from './discord.js';
import { applySettingsForm, textChannels } from './forms.js';
import { link, renderDashboard, renderLogin } from './pages.js';
import { adminApiReady, createAdminApi } from './admin-api.js';

const logger = log.child('web');
const SESSION_HOURS = 12;
const STATE_MINUTES = 10;
const MAX_BODY_BYTES = 128 * 1024;
const LOGIN_WINDOW_MS = 10 * 60_000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map();
const discordSessions = new Map();

const tokenLoginReady = Boolean(config.webAdminToken && config.webAdminToken.length >= 16);
// When token login is off there is no admin token to sign with. A random key
// per process is safe: a forged cookie matches no session in `discordSessions`.
const signingKey = tokenLoginReady
  ? createHash('sha256').update(config.webAdminToken).digest()
  : randomBytes(32);

const sign = (value) => createHmac('sha256', signingKey).update(value).digest('base64url');
const sha256 = (value) => createHash('sha256').update(String(value)).digest();

function tokenMatches(input) {
  if (!tokenLoginReady) return false;
  const expected = sha256(config.webAdminToken);
  const actual = sha256(input);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function createSession(userId) {
  const expiresAt = Date.now() + SESSION_HOURS * 3_600_000;
  return { value: `${expiresAt}.${userId}.${sign(`${expiresAt}.${userId}`)}`, expiresAt };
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

function sessionUser(request) {
  const raw = parseCookies(request.headers.cookie).sentinel_session;
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [expires, userId, signature] = parts;
  if (!/^\d+$/.test(expires) || Number(expires) < Date.now()) return null;
  const expected = Buffer.from(sign(`${expires}.${userId}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  if (userId === 'token') {
    return tokenLoginReady ? { id: 'token', name: 'the admin token', guildIds: null } : null;
  }
  const session = discordSessions.get(userId);
  if (!session || session.expiresAt < Date.now()) return null;
  return session;
}

function cookieString(request, name, value, maxAge) {
  const secure = request.headers['x-forwarded-proto'] === 'https' || Boolean(request.socket.encrypted);
  return [
    `${name}=${value}`,
    `Path=${config.webBasePath}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

function addCookie(response, value) {
  // The state cookie and the session cookie live in the same response.
  response.appendHeader('set-cookie', value);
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

function pruneSessions() {
  const now = Date.now();
  for (const [id, session] of discordSessions) {
    if (session.expiresAt < now) discordSessions.delete(id);
  }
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
    "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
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

function hostnameOf(value) {
  if (!value) return '';
  const text = String(value).trim().toLowerCase();
  if (text.startsWith('http://') || text.startsWith('https://')) {
    try {
      return new URL(text).hostname.toLowerCase();
    } catch {
      return '';
    }
  }
  // A Host header is name:port. Ignore the port; the name is what matters.
  return text.split(':')[0];
}

function crossSite(request) {
  const fetchSite = String(request.headers['sec-fetch-site'] ?? '').trim().toLowerCase();
  // Newer browsers state the relation themselves. A proxy cannot change it.
  if (fetchSite === 'same-origin' || fetchSite === 'none') return false;
  if (fetchSite === 'cross-site') {
    logger.warn(`Cross-site block: sec-fetch-site=cross-site origin=${String(request.headers.origin ?? '-').slice(0, 80)}`);
    return true;
  }

  const origin = request.headers.origin;
  if (!origin) return false;
  const originHost = hostnameOf(origin);
  // A proxy can keep or rewrite Host, and can add X-Forwarded-Host. The
  // configured public address is always this site.
  const candidates = [
    request.headers.host,
    request.headers['x-forwarded-host'],
    config.webPublicUrl,
  ]
    .map(hostnameOf)
    .filter(Boolean);

  if (originHost && candidates.includes(originHost)) return false;

  logger.warn(
    `Cross-site block: origin=${String(origin).slice(0, 80)} host=${request.headers.host ?? '-'} ` +
      `x-forwarded-host=${request.headers['x-forwarded-host'] ?? '-'} public=${config.webPublicUrl || '-'}`,
  );
  return true;
}

function stripBase(pathname) {
  if (config.webBasePath === '/') return pathname;
  if (pathname === config.webBasePath) return '/';
  if (pathname.startsWith(`${config.webBasePath}/`)) return pathname.slice(config.webBasePath.length);
  return null;
}

export function startWebServer(client) {
  if (!config.webPort) return null;

  const apiReady = adminApiReady();
  if (!tokenLoginReady && !discordLoginReady && !apiReady) {
    logger.warn(
      'WEB_PORT is set but no login method is ready. Set DISCORD_CLIENT_SECRET for Discord login, ' +
        'ADMIN_API_TOKEN with 16 or more characters for the admin API, ' +
        'or WEB_ADMIN_TOKEN with 16 or more characters. The web panel is off.',
    );
    return null;
  }
  if (apiReady) {
    logger.info(`Admin API is on at ${link(config.webBasePath, '/api/admin/')}`);
  }

  if (discordLoginReady) {
    logger.info(`Discord login redirect: ${discordRedirectUri()}`);
  } else {
    logger.warn('Discord login is off. Set DISCORD_CLIENT_SECRET to turn it on.');
  }

  const handleAdminApi = createAdminApi(client);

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

    // JSON admin API for the Command Room server. Token auth, never cookies.
    if (route === '/api/admin' || route.startsWith('/api/admin/')) {
      await handleAdminApi(request, response, route, url);
      return;
    }

    const login = (extra = {}) =>
      renderLogin({
        base: config.webBasePath,
        publicUrl: config.webPublicUrl,
        discord: discordLoginReady,
        tokenLogin: tokenLoginReady,
        ...extra,
      });

    if (request.method === 'GET' && route === '/login') {
      if (sessionUser(request)) {
        redirect(response, `${link(config.webBasePath, '/')}${url.search}`);
        return;
      }
      sendHtml(response, 200, login());
      return;
    }

    if (request.method === 'POST' && route === '/login') {
      if (crossSite(request)) {
        sendHtml(response, 403, 'Cross-site request blocked.');
        return;
      }
      const ip = request.socket.remoteAddress ?? 'unknown';
      if (tooManyFailures(ip)) {
        sendHtml(response, 429, login({ error: 'Too many tries. Wait 10 minutes, then try again.' }));
        return;
      }
      const form = new URLSearchParams(await readBody(request));
      if (!tokenLoginReady) {
        sendHtml(response, 401, login({ error: 'Token login is off on this server. Use Discord.' }));
        return;
      }
      if (!tokenMatches(form.get('token') ?? '')) {
        recordFailure(ip);
        logger.warn(`Web login failed from ${ip}.`);
        sendHtml(response, 401, login({ error: 'That token is not correct.' }));
        return;
      }
      loginFailures.delete(ip);
      addCookie(response, cookieString(request, 'sentinel_session', createSession('token').value, SESSION_HOURS * 3600));
      redirect(response, link(config.webBasePath, '/'));
      return;
    }

    if (request.method === 'GET' && route === '/auth/discord') {
      if (!discordLoginReady) {
        sendHtml(response, 404, 'Discord login is off on this server.');
        return;
      }
      const ip = request.socket.remoteAddress ?? 'unknown';
      if (tooManyFailures(ip)) {
        sendHtml(response, 429, login({ error: 'Too many tries. Wait 10 minutes, then try again.' }));
        return;
      }
      const state = randomBytes(24).toString('base64url');
      addCookie(response, cookieString(request, 'sentinel_state', state, STATE_MINUTES * 60));
      redirect(response, discordAuthorizeUrl(state));
      return;
    }

    if (request.method === 'GET' && route === '/auth/discord/callback') {
      if (!discordLoginReady) {
        sendHtml(response, 404, 'Discord login is off on this server.');
        return;
      }
      const ip = request.socket.remoteAddress ?? 'unknown';
      addCookie(response, cookieString(request, 'sentinel_state', '', 0));

      const fail = (status, message) => sendHtml(response, status, login({ error: message }));

      if (tooManyFailures(ip)) {
        fail(429, 'Too many tries. Wait 10 minutes, then try again.');
        return;
      }
      if (url.searchParams.get('error')) {
        fail(200, 'Discord login was cancelled. Try again.');
        return;
      }
      const expectedState = parseCookies(request.headers.cookie).sentinel_state ?? '';
      const givenState = url.searchParams.get('state') ?? '';
      const stateOk =
        expectedState.length > 0 &&
        givenState.length === expectedState.length &&
        timingSafeEqual(Buffer.from(givenState), Buffer.from(expectedState));
      if (!stateOk) {
        recordFailure(ip);
        logger.warn(`Discord login with a bad state value from ${ip}.`);
        fail(400, 'That login link is old or not from this site. Start again.');
        return;
      }
      const code = url.searchParams.get('code');
      if (!code) {
        fail(400, 'Discord did not send a login code. Start again.');
        return;
      }

      try {
        const identity = await discordIdentity(code);
        const botGuilds = [...client.guilds.cache.values()];
        const isListedAdmin = config.webAdminUserIds.includes(identity.id);
        const allowed = botGuilds.filter(
          (guild) =>
            isListedAdmin ||
            identity.guilds.some((item) => item.id === guild.id && canManageServer(item.permissions)),
        );

        if (allowed.length === 0) {
          logger.warn(`Discord login refused for ${identity.name} (${identity.id}): no server with Manage Server.`);
          fail(403, 'That Discord account cannot change the settings. Use an account with Manage Server in a server the bot is in.');
          return;
        }

        pruneSessions();
        const session = createSession(identity.id);
        discordSessions.set(identity.id, {
          id: identity.id,
          name: identity.name,
          guildIds: new Set(allowed.map((guild) => guild.id)),
          expiresAt: session.expiresAt,
        });
        loginFailures.delete(ip);
        logger.info(`Discord login: ${identity.name} (${identity.id}), ${allowed.length} server(s).`);
        addCookie(response, cookieString(request, 'sentinel_session', session.value, SESSION_HOURS * 3600));
        redirect(response, `${link(config.webBasePath, '/')}?guild=${allowed[0].id}`);
      } catch (error) {
        recordFailure(ip);
        logger.warn(`Discord login failed from ${ip}: ${error.message}`);
        fail(502, 'Discord login did not work. Try again.');
      }
      return;
    }

    if (request.method === 'POST' && route === '/logout') {
      if (crossSite(request)) {
        sendHtml(response, 403, 'Cross-site request blocked.');
        return;
      }
      const user = sessionUser(request);
      if (user && user.id !== 'token') discordSessions.delete(user.id);
      addCookie(response, cookieString(request, 'sentinel_session', '', 0));
      redirect(response, link(config.webBasePath, '/login'));
      return;
    }

    const user = sessionUser(request);
    if (!user) {
      if (request.method === 'GET') {
        sendHtml(response, 200, login());
      } else {
        sendHtml(response, 401, 'Log in first.');
      }
      return;
    }

    const allGuilds = [...client.guilds.cache.values()].sort((a, b) => a.name.localeCompare(b.name));
    const guilds =
      user.guildIds === null
        ? allGuilds
        : allGuilds.filter((guild) => user.guildIds.has(guild.id));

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
            user,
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
          user,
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
