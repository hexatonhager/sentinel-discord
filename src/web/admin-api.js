import { createHash, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { health } from '../health.js';
import { recentModerationEvents } from '../moderation-log.js';

export const ADMIN_API_MIN_TOKEN = 16;
const MAX_BODY_BYTES = 128 * 1024;
const CHANNEL_ID_RE = /^\d{10,25}$/;
const MAX_MESSAGE_CHARS = 2000;
const MAX_CHANNELS = 300;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const sha256 = (value) => createHash('sha256').update(String(value)).digest();

export function adminApiReady(token = config.adminApiToken) {
  return typeof token === 'string' && token.length >= ADMIN_API_MIN_TOKEN;
}

export function tokenMatches(input, expected) {
  if (!expected || !input) return false;
  const want = sha256(expected);
  const got = sha256(input);
  return want.length === got.length && timingSafeEqual(want, got);
}

function providedToken(request) {
  const direct = request.headers['x-sentinel-key'];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const auth = String(request.headers.authorization ?? '');
  if (auth.toLowerCase().startsWith('bearer ')) {
    const key = auth.slice(7).trim();
    if (key) return key;
  }
  return '';
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  });
  response.end(body);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, 'Request body is too large.'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          reject(new HttpError(400, 'JSON body must be an object.'));
          return;
        }
        resolve(data);
      } catch {
        reject(new HttpError(400, 'Request body is not valid JSON.'));
      }
    });
    request.on('error', () => reject(new HttpError(400, 'Could not read the request body.')));
  });
}

/** Checks a POST /api/admin/send body. Returns the trimmed values or throws HttpError. */
export function validateSendPayload(data) {
  const channelId = typeof data?.channel_id === 'string' ? data.channel_id.trim() : '';
  if (!CHANNEL_ID_RE.test(channelId)) {
    throw new HttpError(400, 'channel_id must be a Discord channel id (10-25 digits).');
  }
  const text = typeof data?.text === 'string' ? data.text.trim() : '';
  if (!text) throw new HttpError(400, 'Message text cannot be empty.');
  if (text.length > MAX_MESSAGE_CHARS) {
    throw new HttpError(400, `Message text must be at most ${MAX_MESSAGE_CHARS} characters.`);
  }
  return { channelId, text };
}

function parseLimit(url) {
  const raw = url.searchParams.get('limit');
  if (raw === null || raw === '') return 25;
  if (!/^\d{1,4}$/.test(raw)) {
    throw new HttpError(400, 'limit must be a whole number between 1 and 100.');
  }
  const value = Number.parseInt(raw, 10);
  if (value < 1) throw new HttpError(400, 'limit must be a whole number between 1 and 100.');
  return Math.min(value, 100);
}

function listChannels(client) {
  const channels = [];
  for (const guild of client.guilds?.cache?.values?.() ?? []) {
    for (const channel of guild.channels?.cache?.values?.() ?? []) {
      if (typeof channel.isTextBased === 'function' && !channel.isTextBased()) continue;
      if (channel.isThread?.()) continue;
      channels.push({
        id: String(channel.id),
        name: String(channel.name ?? channel.id),
        guildId: String(guild.id),
        guildName: String(guild.name ?? guild.id),
      });
    }
  }
  channels.sort(
    (a, b) => a.guildName.localeCompare(b.guildName) || a.name.localeCompare(b.name),
  );
  return channels.slice(0, MAX_CHANNELS);
}

function statusPayload(client, version) {
  const pingMs = Number.isFinite(client.ws?.ping) ? client.ws.ping : 0;
  const { score, status, issues } = health.score({ ping: pingMs });
  const snapshot = health.snapshot();
  return {
    service: 'sentinel',
    version,
    online: Boolean(client.user),
    status,
    score,
    issues,
    uptimeSeconds: snapshot.uptimeSeconds,
    pingMs,
    guilds: client.guilds?.cache?.size ?? 0,
    members: [...(client.guilds?.cache?.values?.() ?? [])].reduce(
      (sum, guild) => sum + (guild.memberCount ?? 0),
      0,
    ),
    cpuPercent: snapshot.cpuPercent,
    memoryMb: Math.round(snapshot.memory.rss / 1_048_576),
    recentErrors: snapshot.recentErrors,
    lastError: snapshot.lastError,
    startedAt: snapshot.startedAt,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Small JSON admin API for the Command Room server.
 * Routes live under the web panel base path, for example /sentinel/api/admin/status.
 * Auth: X-Sentinel-Key: <ADMIN_API_TOKEN> or Authorization: Bearer <ADMIN_API_TOKEN>.
 */
export function createAdminApi(client, options = {}) {
  const token = options.token ?? config.adminApiToken;
  const version = options.version ?? config.version;

  return async function handleAdminApi(request, response, route, url) {
    try {
      if (!adminApiReady(token)) {
        sendJson(response, 503, {
          error: 'Admin API is off. Set ADMIN_API_TOKEN (16 or more characters) in the bot .env file.',
        });
        return true;
      }
      if (!tokenMatches(providedToken(request), token)) {
        sendJson(response, 401, { error: 'Unauthorized.' });
        return true;
      }

      if (request.method === 'GET' && route === '/api/admin/status') {
        sendJson(response, 200, statusPayload(client, version));
        return true;
      }

      if (request.method === 'GET' && route === '/api/admin/channels') {
        sendJson(response, 200, { channels: listChannels(client) });
        return true;
      }

      if (request.method === 'GET' && route === '/api/admin/moderation') {
        const limit = parseLimit(url);
        sendJson(response, 200, { events: recentModerationEvents(limit) });
        return true;
      }

      if (request.method === 'POST' && route === '/api/admin/send') {
        const type = String(request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
        if (type !== 'application/json') {
          throw new HttpError(415, 'Expected Content-Type: application/json.');
        }
        const data = await readJson(request);
        const { channelId, text } = validateSendPayload(data);
        const channel = client.channels?.cache?.get?.(channelId);
        if (!channel) {
          throw new HttpError(404, 'Channel not found. The bot is not in that channel or server.');
        }
        if (typeof channel.isTextBased === 'function' && !channel.isTextBased()) {
          throw new HttpError(400, 'That channel cannot receive messages.');
        }
        let message;
        try {
          // No mentions are parsed, so an announcement cannot ping everyone by accident.
          message = await channel.send({ content: text, allowedMentions: { parse: [] } });
        } catch (error) {
          throw new HttpError(
            502,
            `Discord refused the message: ${String(error?.message ?? 'unknown error').slice(0, 200)}`,
          );
        }
        sendJson(response, 200, {
          ok: true,
          channel_id: channelId,
          message_id: message?.id ? String(message.id) : null,
          guild_id: channel.guildId ? String(channel.guildId) : null,
        });
        return true;
      }

      sendJson(response, 404, { error: 'Unknown admin API route.' });
      return true;
    } catch (error) {
      if (error instanceof HttpError) sendJson(response, error.status, { error: error.message });
      else sendJson(response, 500, { error: 'Internal error.' });
      return true;
    }
  };
}
