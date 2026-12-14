import { capsRatio, containsTerm, countEmojis, extractHosts, normalizeText } from './util.js';

const INVITE_PATTERN = /(discord\.gg|discord(?:app)?\.com\/invite|discord\.me|dsc\.gg)\//i;
const LINK_PATTERN = /(https?:\/\/|www\.)/i;

const history = new Map();
const HISTORY_TTL_MS = 60_000;

const keyFor = (guildId, userId) => `${guildId}:${userId}`;

function pushHistory(key, entry, windowMs) {
  const now = Date.now();
  const list = history.get(key) ?? [];
  list.push(entry);
  const cutoff = now - Math.max(windowMs, 30_000);
  while (list.length > 0 && list[0].at < cutoff) list.shift();
  history.set(key, list);
  return list;
}

export function pruneHistory() {
  const cutoff = Date.now() - HISTORY_TTL_MS;
  for (const [key, list] of history) {
    while (list.length > 0 && list[0].at < cutoff) list.shift();
    if (list.length === 0) history.delete(key);
  }
}

export function resetHistory() {
  history.clear();
}

function violation(rule, reason, config, extra = {}) {
  return {
    rule,
    reason,
    action: config.action ?? 'delete',
    deleteMessage: true,
    ...extra,
  };
}

/**
 * Check one message against the guild rules. Returns the first violation, or
 * null. Exemptions (staff, roles, channels) are handled by the caller.
 */
export function checkMessage(message, settings, { canMentionEveryone = false } = {}) {
  const config = settings.automod;
  const content = message.content ?? '';
  const normalized = normalizeText(content);

  if (config.words.enabled && config.words.list.length > 0) {
    const hit = config.words.list.find((word) => containsTerm(content, word));
    if (hit) return violation('words', 'Contains a blocked word.', config.words);
  }

  if (config.invites.enabled && INVITE_PATTERN.test(content)) {
    return violation('invites', 'Posted a Discord invite link.', config.invites);
  }

  if (config.links.enabled && LINK_PATTERN.test(content)) {
    const hosts = extractHosts(content);
    const allowlist = config.links.allowlist.map((host) => host.toLowerCase());
    const blocked = hosts.some((host) => !allowlist.some((allowed) => host === allowed || host.endsWith(`.${allowed}`)));
    if (blocked) return violation('links', 'Posted a link that is not allowed.', config.links);
  }

  if (config.mentions.enabled && message.mentions?.everyone && !canMentionEveryone) {
    return violation('everyone', 'Used @everyone or @here without permission.', config.mentions);
  }

  if (config.mentions.enabled) {
    const count = (message.mentions?.users?.size ?? 0) + (message.mentions?.roles?.size ?? 0);
    if (count > config.mentions.maxMentions) {
      return violation('mentions', `Mentioned ${count} users or roles in one message.`, config.mentions);
    }
  }

  if (config.emojis.enabled) {
    const count = countEmojis(content);
    if (count > config.emojis.maxEmojis) {
      return violation('emojis', `Used ${count} emojis in one message.`, config.emojis);
    }
  }

  if (config.caps.enabled) {
    const letters = [...content].filter((char) => /\p{L}/u.test(char)).length;
    if (letters >= config.caps.minLength && capsRatio(content) >= config.caps.ratio) {
      return violation('caps', 'Used too many capital letters.', config.caps);
    }
  }

  const key = keyFor(message.guild.id, message.author.id);
  const windowMs = Math.max(config.duplicates.windowSeconds, config.spam.windowSeconds) * 1_000;
  const entries = pushHistory(key, { at: Date.now(), normalized, content }, windowMs);

  if (config.duplicates.enabled) {
    const cutoff = Date.now() - config.duplicates.windowSeconds * 1_000;
    const same = entries.filter((entry) => entry.at >= cutoff && entry.normalized === normalized && normalized.length > 0);
    if (same.length >= config.duplicates.maxDuplicates) {
      return violation('duplicates', `Sent the same message ${same.length} times.`, config.duplicates);
    }
  }

  if (config.spam.enabled) {
    const cutoff = Date.now() - config.spam.windowSeconds * 1_000;
    const recent = entries.filter((entry) => entry.at >= cutoff);
    if (recent.length >= config.spam.maxMessages) {
      return violation('spam', `Sent ${recent.length} messages in ${config.spam.windowSeconds} seconds.`, config.spam, {
        timeoutMinutes: config.spam.timeoutMinutes,
      });
    }
  }

  return null;
}
