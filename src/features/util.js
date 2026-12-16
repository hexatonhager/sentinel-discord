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
