import { config } from '../config.js';

const AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const TOKEN_URL = 'https://discord.com/api/oauth2/token';
const API_URL = 'https://discord.com/api';
const TIMEOUT_MS = 15_000;

// Discord permission bits: Administrator and Manage Server.
const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;

export function discordRedirectUri() {
  if (config.discordRedirectUri) return config.discordRedirectUri;
  if (!config.webPublicUrl) return '';
  return `${config.webPublicUrl.replace(/\/+$/, '')}/auth/discord/callback`;
}

export const discordLoginReady = Boolean(
  config.clientId && config.discordClientSecret && discordRedirectUri(),
);

export function canManageServer(permissions) {
  try {
    const bits = BigInt(permissions ?? 0);
    return (bits & ADMINISTRATOR) !== 0n || (bits & MANAGE_GUILD) !== 0n;
  } catch {
    return false;
  }
}

export function discordAuthorizeUrl(state) {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'identify guilds');
  url.searchParams.set('redirect_uri', discordRedirectUri());
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'none');
  return url.toString();
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Swap the one-time code for a Discord access token, then read the user and
 * the list of servers that the user can manage.
 */
export async function discordIdentity(code) {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.discordClientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: discordRedirectUri(),
  });

  const tokenResponse = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!tokenResponse.ok) {
    throw new Error(`Discord refused the login code (HTTP ${tokenResponse.status}).`);
  }
  const token = await readJson(tokenResponse);
  if (!token?.access_token) throw new Error('Discord did not return an access token.');

  const headers = { authorization: `Bearer ${token.access_token}` };
  const [userResponse, guildsResponse] = await Promise.all([
    fetch(`${API_URL}/users/@me`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) }),
    fetch(`${API_URL}/users/@me/guilds`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) }),
  ]);
  if (!userResponse.ok) throw new Error(`Discord refused the user lookup (HTTP ${userResponse.status}).`);
  if (!guildsResponse.ok) {
    throw new Error(`Discord refused the server list (HTTP ${guildsResponse.status}).`);
  }

  const user = await readJson(userResponse);
  const guilds = await readJson(guildsResponse);
  if (!user?.id) throw new Error('Discord returned no user.');

  return {
    id: user.id,
    name: user.global_name || user.username || user.id,
    guilds: (Array.isArray(guilds) ? guilds : []).map((guild) => ({
      id: guild.id,
      permissions: guild.permissions,
    })),
  };
}
