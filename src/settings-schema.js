/**
 * One description of the editable settings. The /config command and the web
 * panel both use it, so a new field only needs to be added here.
 */

export const CHANNEL_TARGETS = {
  'mod-log': { path: ['modLogChannelId'], label: 'Mod log channel' },
  alerts: { path: ['alertChannelId'], label: 'Alert channel' },
  'stat-members': { path: ['statChannels', 'members'], label: 'Member counter channel' },
  'stat-online': { path: ['statChannels', 'online'], label: 'Online counter channel' },
  'stat-health': { path: ['statChannels', 'health'], label: 'Health counter channel' },
  welcome: { path: ['welcome', 'channelId'], label: 'Welcome channel' },
  leave: { path: ['welcome', 'leaveChannelId'], label: 'Leave message channel' },
  suggestions: { path: ['suggestionsChannelId'], label: 'Suggestions channel' },
};

export const TOGGLES = {
  automod: { path: ['enabled'], label: 'Automod master switch' },
  spam: { path: ['automod', 'spam', 'enabled'], label: 'Spam detection' },
  duplicates: { path: ['automod', 'duplicates', 'enabled'], label: 'Duplicate detection' },
  mentions: { path: ['automod', 'mentions', 'enabled'], label: 'Mention limit' },
  invites: { path: ['automod', 'invites', 'enabled'], label: 'Invite filter' },
  links: { path: ['automod', 'links', 'enabled'], label: 'Link filter' },
  words: { path: ['automod', 'words', 'enabled'], label: 'Blocked words' },
  caps: { path: ['automod', 'caps', 'enabled'], label: 'Caps filter' },
  emojis: { path: ['automod', 'emojis', 'enabled'], label: 'Emoji limit' },
  raid: { path: ['automod', 'raid', 'enabled'], label: 'Raid protection' },
};

export const LIMITS = {
  'spam-max': { path: ['automod', 'spam', 'maxMessages'], min: 2, max: 50, label: 'Spam: messages per window' },
  'spam-window': { path: ['automod', 'spam', 'windowSeconds'], min: 2, max: 60, label: 'Spam: window in seconds' },
  'duplicate-max': { path: ['automod', 'duplicates', 'maxDuplicates'], min: 2, max: 20, label: 'Duplicates: repeat count' },
  'mention-max': { path: ['automod', 'mentions', 'maxMentions'], min: 1, max: 50, label: 'Mentions: max per message' },
  'emoji-max': { path: ['automod', 'emojis', 'maxEmojis'], min: 2, max: 100, label: 'Emojis: max per message' },
  'caps-min-length': { path: ['automod', 'caps', 'minLength'], min: 5, max: 100, label: 'Caps: minimum message length' },
  'raid-joins': { path: ['automod', 'raid', 'joinsPerMinute'], min: 2, max: 100, label: 'Raid: joins per 60 seconds' },
  'raid-account-age': { path: ['automod', 'raid', 'minAccountAgeDays'], min: 0, max: 365, label: 'Raid: minimum account age in days' },
  'timeout-minutes': { path: ['automod', 'spam', 'timeoutMinutes'], min: 1, max: 1_440, label: 'Spam: timeout length in minutes' },
};

/** Rule name -> path of its settings object. */
export const ACTIONS = {
  spam: ['automod', 'spam'],
  duplicates: ['automod', 'duplicates'],
  mentions: ['automod', 'mentions'],
  invites: ['automod', 'invites'],
  links: ['automod', 'links'],
  words: ['automod', 'words'],
  caps: ['automod', 'caps'],
  emojis: ['automod', 'emojis'],
};

export const RULE_NAMES = Object.keys(ACTIONS);

export const ACTION_VALUES = ['delete', 'warn', 'timeout', 'kick', 'ban'];

export function getByPath(object, path) {
  return path.reduce((current, key) => current?.[key], object);
}

export function setByPath(object, path, value) {
  let current = object;
  for (const key of path.slice(0, -1)) current = current[key];
  current[path.at(-1)] = value;
}
