import { ChannelType } from 'discord.js';
import { ACTIONS, ACTION_VALUES, CHANNEL_TARGETS, LIMITS, RULE_NAMES, TOGGLES, setByPath } from '../settings-schema.js';

const CHANNEL_ID = /^\d{15,25}$/;

function parseLines(value) {
  return String(value ?? '')
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Apply one submitted settings form to a guild settings object. Values are
 * clamped and validated, and the function returns short notes for anything it
 * had to correct. The caller saves the state.
 */
export function applySettingsForm(settings, form) {
  const notes = [];

  for (const [key, target] of Object.entries(TOGGLES)) {
    setByPath(settings, target.path, form.has(`toggle_${key}`));
  }

  for (const [key, limit] of Object.entries(LIMITS)) {
    const raw = form.get(`limit_${key}`);
    if (raw === null || String(raw).trim() === '') continue;
    const value = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(value)) {
      notes.push(`${limit.label}: kept the old value because "${String(raw).slice(0, 20)}" is not a number.`);
      continue;
    }
    const clamped = Math.min(limit.max, Math.max(limit.min, value));
    if (clamped !== value) notes.push(`${limit.label}: set to ${clamped}, the allowed range is ${limit.min}-${limit.max}.`);
    setByPath(settings, limit.path, clamped);
  }

  for (const rule of RULE_NAMES) {
    const raw = form.get(`action_${rule}`);
    if (raw === null) continue;
    if (!ACTION_VALUES.includes(raw)) {
      notes.push(`Action for ${rule}: ignored an unknown value.`);
      continue;
    }
    setByPath(settings, [...ACTIONS[rule], 'action'], raw);
  }

  for (const [key, target] of Object.entries(CHANNEL_TARGETS)) {
    const raw = form.get(`channel_${key}`);
    if (raw === null) continue;
    const value = String(raw).trim();
    if (value && !CHANNEL_ID.test(value)) {
      notes.push(`${target.label}: ignored a value that is not a channel ID.`);
      continue;
    }
    setByPath(settings, target.path, value || null);
  }

  if (form.has('words')) {
    const words = [];
    for (const item of parseLines(form.get('words'))) {
      const word = item.toLowerCase();
      if (word.length < 2 || word.length > 32) continue;
      if (!words.includes(word)) words.push(word);
    }
    if (words.length > 200) notes.push('Blocked words: kept the first 200 words.');
    settings.automod.words.list = words.slice(0, 200);
  }

  if (form.has('allowlist')) {
    const hosts = [];
    for (const item of parseLines(form.get('allowlist'))) {
      const host = item.toLowerCase().replace(/^www\./, '');
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) continue;
      if (!hosts.includes(host)) hosts.push(host);
    }
    settings.automod.links.allowlist = hosts.slice(0, 100);
  }

  return notes;
}

export function textChannels(guild) {
  return [...guild.channels.cache.values()]
    .filter((channel) => channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}
