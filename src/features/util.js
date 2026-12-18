const NAMED_COLORS = {
  red: 0xed4245,
  green: 0x57f287,
  blue: 0x5865f2,
  yellow: 0xfee75c,
  orange: 0xe67e22,
  purple: 0x9b59b6,
  pink: 0xeb459e,
  black: 0x000000,
  white: 0xffffff,
  gray: 0x95a5a6,
  grey: 0x95a5a6,
};

/**
 * Replace {placeholders} with values. Unknown placeholders stay as written.
 */
export function renderTemplate(template, values) {
  return String(template ?? '').replace(/\{(\w+)\}/g, (match, key) => (Object.hasOwn(values, key) ? values[key] : match));
}

/**
 * Match auto-responder triggers without case or extra spacing differences.
 */
export function normalizeTrigger(text) {
  return String(text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Turn a hex code or a common color name into a Discord color number.
 * Returns null for "none", and undefined for an invalid value.
 */
export function parseColor(input) {
  if (input === null || input === undefined) return null;
  const text = String(input).trim().toLowerCase();
  if (!text || ['none', 'default', 'reset'].includes(text)) return null;
  if (Object.hasOwn(NAMED_COLORS, text)) return NAMED_COLORS[text];
  const hex = text.startsWith('#') ? text.slice(1) : text;
  if (/^[0-9a-f]{6}$/.test(hex)) return Number.parseInt(hex, 16);
  return undefined;
}

/**
 * True when the bot may give or take this role.
 */
export function canAssignRole(guild, role) {
  if (!role || role.id === guild.id || role.managed) return false;
  const me = guild.members?.me;
  if (!me) return false;
  if (guild.ownerId === me.id) return true;
  return me.roles.highest.position > role.position;
}

/** Parse a short delay such as 10m, 2h or 1d into milliseconds. */
export function parseDuration(text) {
  const match = /^(\d+)\s*([smhd])$/i.exec(String(text ?? '').trim());
  if (!match) return null;
  const value = Number.parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const factor = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit];
  return value > 0 ? value * factor : null;
}

/** Format seconds as m:ss or h:mm:ss. */
export function formatDuration(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '';
  const seconds = Math.round(totalSeconds);
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const rest = seconds % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/** Parse dice such as 1d20 or 2d6. */
export function parseDice(text) {
  const match = /^(\d{1,2})d(\d{1,3})$/i.exec(String(text ?? '').trim() || '1d20');
  if (!match) return null;
  const count = Number.parseInt(match[1], 10);
  const sides = Number.parseInt(match[2], 10);
  if (count < 1 || count > 10 || sides < 2 || sides > 100) return null;
  return { count, sides };
}

/** True for a direct audio file URL (mp3, ogg, wav, m4a, etc.). */
export function isDirectAudioUrl(text) {
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    return /\.(mp3|ogg|oga|opus|wav|m4a|aac|flac)$/i.test(url.pathname);
  } catch {
    return false;
  }
}
