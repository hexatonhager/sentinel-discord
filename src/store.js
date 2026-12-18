import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { config } from './config.js';
import { log } from './logger.js';

export const DEFAULT_SETTINGS = {
  enabled: true,
  modLogChannelId: null,
  alertChannelId: null,
  statChannels: {
    members: null,
    online: null,
    health: null,
  },
  welcome: {
    channelId: null,
    message: 'Welcome {user} to **{server}**! You are member #{count}.',
    leaveChannelId: null,
    leaveMessage: '**{username}** left {server}.',
  },
  suggestionsChannelId: null,
  autoRoles: [],
  autoResponses: [],
  roleMenus: [],
  tempVoice: {
    channelId: null,
    nameTemplate: "{user}'s room",
  },
  facelift: {
    appliedAt: null,
  },
  automod: {
    spam: { enabled: true, maxMessages: 6, windowSeconds: 8, action: 'timeout', timeoutMinutes: 10 },
    duplicates: { enabled: true, maxDuplicates: 3, windowSeconds: 20, action: 'warn' },
    mentions: { enabled: true, maxMentions: 6, action: 'delete' },
    invites: { enabled: true, action: 'delete' },
    links: { enabled: false, action: 'delete', allowlist: [] },
    words: { enabled: true, action: 'delete', list: [] },
    caps: { enabled: true, minLength: 15, ratio: 0.7, action: 'delete' },
    emojis: { enabled: true, maxEmojis: 12, action: 'delete' },
    raid: { enabled: true, joinsPerMinute: 12, minAccountAgeDays: 7, lockdownMinutes: 10 },
  },
  exemptions: { roles: [], channels: [], users: [] },
  warnEscalation: [
    { warns: 3, action: 'timeout', minutes: 60 },
    { warns: 5, action: 'kick' },
  ],
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Merge stored values over the defaults. Arrays are replaced as a whole.
 * Unknown keys are dropped so old state files stay valid after updates.
 */
export function mergeDefaults(defaults, value) {
  if (Array.isArray(defaults)) return Array.isArray(value) ? value : structuredClone(defaults);
  if (isPlainObject(defaults)) {
    const source = isPlainObject(value) ? value : {};
    const out = {};
    for (const key of Object.keys(defaults)) out[key] = mergeDefaults(defaults[key], source[key]);
    return out;
  }
  return value === undefined ? defaults : value;
}

class Store {
  constructor() {
    this.file = join(config.dataDir, 'state.json');
    this.state = { guilds: {}, warnings: {}, tempRooms: {} };
    this.timer = null;
    this.pending = null;
  }

  async load() {
    await mkdir(config.dataDir, { recursive: true });
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8'));
      this.state = {
        guilds: isPlainObject(parsed.guilds) ? parsed.guilds : {},
        warnings: isPlainObject(parsed.warnings) ? parsed.warnings : {},
        tempRooms: isPlainObject(parsed.tempRooms) ? parsed.tempRooms : {},
      };
      log.info(`State loaded from ${this.file} (${Object.keys(this.state.guilds).length} guild(s)).`);
    } catch (error) {
      if (error.code !== 'ENOENT') log.warn(`Could not read state file: ${error.message}`);
    }
  }

  settings(guildId) {
    if (!guildId) throw new Error('guildId is required');
    const merged = mergeDefaults(DEFAULT_SETTINGS, this.state.guilds[guildId]);
    this.state.guilds[guildId] = merged;
    return merged;
  }

  warnings(guildId) {
    this.state.warnings[guildId] ??= {};
    return this.state.warnings[guildId];
  }

  warningsFor(guildId, userId) {
    return this.warnings(guildId)[userId] ?? [];
  }

  addWarning(guildId, userId, warning) {
    const perUser = this.warnings(guildId);
    const list = perUser[userId] ?? [];
    list.push({
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      source: 'manual',
      moderatorId: null,
      ...warning,
    });
    perUser[userId] = list;
    this.save();
    return list;
  }

  clearWarnings(guildId, userId) {
    const perUser = this.warnings(guildId);
    const count = (perUser[userId] ?? []).length;
    delete perUser[userId];
    this.save();
    return count;
  }

  tempRooms() {
    this.state.tempRooms ??= {};
    return this.state.tempRooms;
  }

  tempRoom(channelId) {
    return this.tempRooms()[channelId] ?? null;
  }

  tempRoomForOwner(guildId, ownerId) {
    for (const [channelId, room] of Object.entries(this.tempRooms())) {
      if (room.guildId === guildId && room.ownerId === ownerId) return { channelId, ...room };
    }
    return null;
  }

  addTempRoom(channelId, guildId, ownerId) {
    this.tempRooms()[channelId] = { guildId, ownerId };
    this.save();
  }

  removeTempRoom(channelId) {
    const rooms = this.tempRooms();
    if (!rooms[channelId]) return false;
    delete rooms[channelId];
    this.save();
    return true;
  }

  reset(guildId) {
    delete this.state.guilds[guildId];
    this.save();
    return this.settings(guildId);
  }

  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.pending = this.#write().catch((error) => log.warn(`Could not save state: ${error.message}`));
    }, 500);
  }

  async flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pending) await this.pending.catch(() => {});
    await this.#write().catch((error) => log.warn(`Could not save state: ${error.message}`));
  }

  async #write() {
    const temp = `${this.file}.tmp`;
    await writeFile(temp, JSON.stringify(this.state, null, 2), 'utf8');
    await rename(temp, this.file);
  }
}

export const store = new Store();
