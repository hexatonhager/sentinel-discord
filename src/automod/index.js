import { EmbedBuilder, Events, PermissionFlagsBits } from 'discord.js';
import { store } from '../store.js';
import { health } from '../health.js';
import { recordModerationEvent } from '../moderation-log.js';
import { log } from '../logger.js';
import { COLORS } from '../theme.js';
import { applyViolation, sendAlert } from './actions.js';
import { checkMessage, pruneHistory } from './rules.js';

const logger = log.child('automod');
const joinTracker = new Map();
const raidUntil = new Map();

export function raidActive(guildId) {
  const until = raidUntil.get(guildId);
  return Boolean(until && until > Date.now());
}

export function raidRemainingMs(guildId) {
  const until = raidUntil.get(guildId);
  return until && until > Date.now() ? until - Date.now() : 0;
}

export function setRaid(guildId, minutes) {
  if (minutes <= 0) {
    raidUntil.delete(guildId);
    return 0;
  }
  const until = Date.now() + minutes * 60_000;
  raidUntil.set(guildId, until);
  return until;
}

function isExempt(message, settings) {
  const member = message.member;
  if (!member) return true;
  if (member.id === message.client.user?.id) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions.has(PermissionFlagsBits.ManageMessages)) return true;
  if (settings.exemptions.users.includes(member.id)) return true;
  if (settings.exemptions.channels.includes(message.channelId)) return true;
  if (settings.exemptions.roles.some((roleId) => member.roles.cache.has(roleId))) return true;
  return false;
}

async function onMessage(message) {
  if (!message.inGuild() || message.author.bot || message.system) return;
  health.recordMessage();

  const settings = store.settings(message.guild.id);
  if (!settings.enabled) return;
  if (!message.content && message.attachments.size === 0) return;
  if (isExempt(message, settings)) return;

  health.record('messagesScanned');
  const violation = checkMessage(message, settings, {
    canMentionEveryone: message.member?.permissions.has(PermissionFlagsBits.MentionEveryone) ?? false,
  });
  if (!violation) return;

  await applyViolation({
    guild: message.guild,
    member: message.member,
    message,
    violation,
    settings,
  }).catch((error) => {
    health.recordError(error.message);
    logger.error(`Automod failed: ${error.stack ?? error.message}`);
  });
}

async function onMemberAdd(member) {
  health.record('joins');
  const settings = store.settings(member.guild.id);
  if (!settings.enabled) return;

  const raid = settings.automod.raid;
  if (!raid.enabled) return;

  const now = Date.now();
  const recent = (joinTracker.get(member.guild.id) ?? []).filter((at) => now - at < 60_000);
  recent.push(now);
  joinTracker.set(member.guild.id, recent);

  if (recent.length >= raid.joinsPerMinute && !raidActive(member.guild.id)) {
    joinTracker.set(member.guild.id, []);
    setRaid(member.guild.id, raid.lockdownMinutes);
    health.record('raids');
    logger.warn(`Raid detected in ${member.guild.name} (${recent.length} joins in 60s).`);
    recordModerationEvent({
      source: 'automod',
      action: 'raidmode',
      rule: 'raid',
      guildId: member.guild.id,
      detail: `Raid mode enabled: ${recent.length} joins in 60 seconds`,
    });

    const embed = new EmbedBuilder()
      .setColor(COLORS.bad)
      .setTitle('Raid mode enabled')
      .setDescription(
        `**${raid.joinsPerMinute}+** members joined in 60 seconds.\n\n` +
          `New accounts younger than **${raid.minAccountAgeDays} days** get a 10 minute timeout.\n` +
          `Raid mode ends <t:${Math.floor((now + raid.lockdownMinutes * 60_000) / 1_000)}:R>.`,
      )
      .setTimestamp();
    await sendAlert(member.guild, settings, embed);
  }

  if (!raidActive(member.guild.id)) return;

  const ageDays = (now - member.user.createdTimestamp) / 86_400_000;
  if (ageDays < raid.minAccountAgeDays && member.moderatable) {
    const done = await member.timeout(10 * 60_000, 'Raid protection: new account during raid').then(() => true).catch(() => false);
    if (done) {
      health.record('timeouts');
      const embed = new EmbedBuilder()
        .setColor(COLORS.bad)
        .setTitle('Raid protection')
        .setDescription(`Timed out **${member.user.tag}** for 10 minutes.\nAccount age: ${ageDays.toFixed(1)} days.`)
        .setTimestamp();
      await sendAlert(member.guild, settings, embed);
      recordModerationEvent({
        source: 'automod',
        action: 'timeout',
        rule: 'raid',
        username: member.user.tag,
        userId: member.id,
        guildId: member.guild.id,
        detail: `New account during raid, ${ageDays.toFixed(1)} days old`,
      });
    }
  }
}

function onMemberRemove() {
  health.record('leaves');
}

export function setupAutomod(client) {
  client.on(Events.MessageCreate, (message) => {
    onMessage(message).catch((error) => {
      health.recordError(error.message);
      logger.error(`Message handler failed: ${error.stack ?? error.message}`);
    });
  });

  client.on(Events.GuildMemberAdd, (member) => {
    onMemberAdd(member).catch((error) => {
      health.recordError(error.message);
      logger.error(`Join handler failed: ${error.stack ?? error.message}`);
    });
  });

  client.on(Events.GuildMemberRemove, onMemberRemove);

  const sweeper = setInterval(() => pruneHistory(), 5 * 60_000);
  sweeper.unref();
}
