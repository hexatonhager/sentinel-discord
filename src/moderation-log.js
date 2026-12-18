/**
 * Small in-memory list of recent moderation events, so the admin API can show
 * what happened. It keeps the newest 100 events since the bot started and
 * never stores message text or secrets.
 */
const MAX_EVENTS = 100;
const events = [];

function clean(value, max = 200) {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
}

export function recordModerationEvent(event = {}) {
  const entry = {
    at: new Date().toISOString(),
    source: clean(event.source, 20) ?? 'moderation',
    action: clean(event.action, 30) ?? 'unknown',
    rule: clean(event.rule, 30),
    username: clean(event.username, 80),
    userId: clean(event.userId, 30),
    channelId: clean(event.channelId, 30),
    guildId: clean(event.guildId, 30),
    detail: clean(event.detail, 240),
  };
  events.unshift(entry);
  if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
  return entry;
}

export function recentModerationEvents(limit = 25) {
  const count = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), MAX_EVENTS) : 25;
  return events.slice(0, count);
}

export function clearModerationEvents() {
  events.length = 0;
}
