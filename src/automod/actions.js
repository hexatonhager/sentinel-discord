import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { health } from '../health.js';
import { log } from '../logger.js';
import { store } from '../store.js';
import { recordModerationEvent } from '../moderation-log.js';
import { COLORS } from '../theme.js';
import { formatMinutes, truncate } from '../format.js';

const logger = log.child('actions');

export async function sendModLog(guild, settings, embed) {
  const channelId = settings.modLogChannelId;
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel) return;
  await channel.send({ embeds: [embed] }).catch((error) => logger.warn(`Mod log failed: ${error.message}`));
}

export async function sendAlert(guild, settings, embed) {
  const channelId = settings.alertChannelId ?? settings.modLogChannelId;
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel) return;
  await channel.send({ embeds: [embed] }).catch((error) => logger.warn(`Alert failed: ${error.message}`));
}

export async function notifyMember(member, content) {
  if (!member) return false;
  return member.send(content).then(() => true).catch(() => false);
}

export async function timeoutMember(guild, member, minutes, reason) {
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.ModerateMembers)) {
    return 'Failed: I lack the Moderate Members permission.';
  }
  if (!member.moderatable) return 'Failed: that member has an equal or higher role.';
  try {
    await member.timeout(minutes * 60_000, truncate(reason, 512));
    health.record('timeouts');
    return `Timed out for ${formatMinutes(minutes)}`;
  } catch (error) {
    logger.warn(`Timeout failed: ${error.message}`);
    return `Failed: ${error.message}`;
  }
}

export async function kickMember(guild, member, reason) {
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.KickMembers)) {
    return 'Failed: I lack the Kick Members permission.';
  }
  if (!member.kickable) return 'Failed: that member has an equal or higher role.';
  try {
    await member.kick(truncate(reason, 512));
    health.record('kicks');
    return 'Member kicked';
  } catch (error) {
    logger.warn(`Kick failed: ${error.message}`);
    return `Failed: ${error.message}`;
  }
}

export async function banMember(guild, userId, reason, deleteDays = 0) {
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers)) {
    return 'Failed: I lack the Ban Members permission.';
  }
  try {
    await guild.members.ban(userId, {
      reason: truncate(reason, 512),
      deleteMessageSeconds: Math.max(0, Math.min(7, deleteDays)) * 86_400,
    });
    health.record('bans');
    return 'Member banned';
  } catch (error) {
    logger.warn(`Ban failed: ${error.message}`);
    return `Failed: ${error.message}`;
  }
}

export async function addWarning({
  guild,
  member,
  userId,
  reason,
  moderatorId = null,
  settings,
  source = 'manual',
  logWarning = true,
}) {
  const list = store.addWarning(guild.id, userId, { reason, moderatorId, source });
  health.record('warns');
  if (source === 'manual') {
    recordModerationEvent({
      source: 'moderation',
      action: 'warn',
      username: member?.user?.tag ?? userId,
      userId,
      guildId: guild.id,
      detail: `Warning ${list.length}: ${reason}`,
    });
  }

  if (member) {
    await notifyMember(
      member,
      `You received a warning in **${guild.name}**.\nReason: ${reason}\nThis is warning ${list.length} on your record.`,
    );
  }

  if (logWarning) {
    const embed = new EmbedBuilder()
      .setColor(COLORS.warn)
      .setTitle('Warning issued')
      .addFields(
        { name: 'User', value: member ? `${member.user.tag} (<@${userId}>)` : `<@${userId}>`, inline: true },
        { name: 'Total warnings', value: String(list.length), inline: true },
        { name: 'Moderator', value: moderatorId ? `<@${moderatorId}>` : 'Automod', inline: true },
        { name: 'Reason', value: truncate(reason, 1_024), inline: false },
      )
      .setTimestamp();
    await sendModLog(guild, settings, embed);
  }

  const escalation = settings.warnEscalation.find((step) => step.warns === list.length);
  if (escalation && member) {
    let outcome = 'No action';
    if (escalation.action === 'timeout') {
      outcome = await timeoutMember(guild, member, escalation.minutes ?? 60, `Warning escalation (${list.length} warnings)`);
    } else if (escalation.action === 'kick') {
      outcome = await kickMember(guild, member, `Warning escalation (${list.length} warnings)`);
    } else if (escalation.action === 'ban') {
      outcome = await banMember(guild, member.id, `Warning escalation (${list.length} warnings)`);
    }

    const embed = new EmbedBuilder()
      .setColor(COLORS.bad)
      .setTitle('Warning escalation')
      .setDescription(`**${member.user.tag}** reached **${list.length}** warnings.\nAction: ${outcome}`)
      .setTimestamp();
    await sendAlert(guild, settings, embed);
  }

  return list.length;
}

export async function applyViolation({ guild, member, message, violation, settings }) {
  const rule = violation.rule ?? 'unknown';
  const reason = violation.reason ?? 'Automated moderation';
  const notes = [];

  if (violation.deleteMessage && message?.deletable) {
    const deleted = await message.delete().then(() => true).catch(() => false);
    if (deleted) {
      health.record('deleted');
      notes.push('Message removed');
    }
  }

  const action = violation.action ?? 'delete';
  let outcome = notes[0] ?? 'No action';

  if (action === 'warn' && member) {
    const total = await addWarning({
      guild,
      member,
      userId: member.id,
      reason: `${reason} (rule: ${rule})`,
      settings,
      source: 'automod',
      logWarning: false,
    });
    outcome = `Warning added (${total} total)`;
  } else if (action === 'timeout' && member) {
    const minutes = violation.timeoutMinutes ?? settings.automod.spam.timeoutMinutes ?? 10;
    outcome = await timeoutMember(guild, member, minutes, `${reason} (rule: ${rule})`);
  } else if (action === 'kick' && member) {
    outcome = await kickMember(guild, member, `${reason} (rule: ${rule})`);
  } else if (action === 'ban' && member) {
    outcome = await banMember(guild, member.id, `${reason} (rule: ${rule})`);
  } else if (notes.length === 0) {
    outcome = 'No action';
  }

  if (!notes.includes('Message removed') && violation.deleteMessage === false && action === 'delete') {
    outcome = 'No action';
  }

  if (member && action !== 'none') {
    await notifyMember(
      member,
      `Your activity in **${guild.name}** was moderated.\nRule: ${rule}\nAction: ${outcome}\nReason: ${reason}`,
    );
  }

  const embed = new EmbedBuilder()
    .setColor(COLORS.warn)
    .setTitle('Automod action')
    .addFields(
      { name: 'Rule', value: rule, inline: true },
      { name: 'Action', value: truncate(outcome, 256), inline: true },
      { name: 'User', value: member ? `${member.user.tag} (<@${member.id}>)` : 'Unknown', inline: false },
      { name: 'Channel', value: message?.channelId ? `<#${message.channelId}>` : '—', inline: true },
      { name: 'Reason', value: truncate(reason, 1_024), inline: false },
    )
    .setTimestamp();

  await sendModLog(guild, settings, embed);
  health.record('violations');
  recordModerationEvent({
    source: 'automod',
    action,
    rule,
    username: member?.user?.tag ?? 'Unknown',
    userId: member?.id ?? null,
    channelId: message?.channelId ?? null,
    guildId: guild.id,
    detail: outcome,
  });
  return outcome;
}
