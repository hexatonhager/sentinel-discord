import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function toInt(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeBasePath(value) {
  let path = String(value || '/').trim();
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/+$/, '');
  return path === '' ? '/' : path;
}

export const config = {
  token: (process.env.DISCORD_TOKEN || '').trim(),
  clientId: (process.env.DISCORD_CLIENT_ID || '').trim(),
  devGuildId: (process.env.DISCORD_DEV_GUILD_ID || '').trim() || null,
  dataDir: resolve(process.env.DATA_DIR || 'data'),
  healthPort: toInt(process.env.HEALTH_PORT, 0),
  statsIntervalSeconds: Math.max(600, toInt(process.env.STATS_INTERVAL_SECONDS, 600)),
  logLevel: (process.env.LOG_LEVEL || 'info').toLowerCase(),
  presence: (process.env.ENABLE_PRESENCE || 'false').toLowerCase() === 'true',
  webPort: toInt(process.env.WEB_PORT, 0),
  webHost: (process.env.WEB_HOST || '127.0.0.1').trim(),
  webAdminToken: (process.env.WEB_ADMIN_TOKEN || '').trim(),
  adminApiToken: (process.env.ADMIN_API_TOKEN || '').trim(),
  webPublicUrl: (process.env.WEB_PUBLIC_URL || '').trim(),
  webBasePath: normalizeBasePath(process.env.WEB_BASE_PATH),
  discordClientSecret: (process.env.DISCORD_CLIENT_SECRET || '').trim(),
  discordRedirectUri: (process.env.DISCORD_REDIRECT_URI || '').trim(),
  webAdminUserIds: (process.env.WEB_ADMIN_USER_IDS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
  version: pkg.version,
};

export function assertConfig() {
  const missing = [];
  if (!config.token) missing.push('DISCORD_TOKEN');
  if (!config.clientId) missing.push('DISCORD_CLIENT_ID');
  if (missing.length > 0) {
    throw new Error(
      `Missing environment variables: ${missing.join(', ')}. ` +
        'Copy .env.example to .env and fill in the values.',
    );
  }
}
