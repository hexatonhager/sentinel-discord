import { EmbedBuilder } from 'discord.js';
import { store } from '../store.js';
import { log } from '../logger.js';
import { COLORS } from '../theme.js';
import { truncate } from '../format.js';
import { canAssignRole, renderTemplate } from './util.js';

const logger = log.child('greetings');

export async function welcomeMember(member) {
  const guild = member.guild;
  const settings = store.settings(guild.id);

  for (const roleId of settings.autoRoles) {
    const role = guild.roles.cache.get(roleId);
    if (!role) continue;
    if (!canAssignRole(guild, role)) {
      logger.warn(`Cannot assign auto role ${role.name} (${role.id}) in ${guild.name}: move the bot role above it.`);
      continue;
    }
    await member.roles.add(role, 'Auto role on join').catch((error) => {
      logger.warn(`Could not add auto role ${role.name} to ${member.user.tag}: ${error.message}`);
    });
  }

  const channel = settings.welcome.channelId ? guild.channels.cache.get(settings.welcome.channelId) : null;
  if (!channel || !channel.isTextBased()) return;

  const text = renderTemplate(settings.welcome.message, {
    user: `<@${member.id}>`,
    username: member.user.username,
    server: guild.name,
    count: guild.memberCount,
  });

  await channel
    .send({
      embeds: [new EmbedBuilder().setColor(COLORS.good).setDescription(truncate(text, 4_000))],
      allowedMentions: { users: [member.id] },
    })
    .catch((error) => logger.warn(`Could not send welcome message in ${guild.name}: ${error.message}`));
}

export async function farewellMember(member) {
  const guild = member.guild;
  const settings = store.settings(guild.id);
  const channel = settings.welcome.leaveChannelId
    ? guild.channels.cache.get(settings.welcome.leaveChannelId)
    : null;
  if (!channel || !channel.isTextBased()) return;

  const text = renderTemplate(settings.welcome.leaveMessage, {
    user: `<@${member.id}>`,
    username: member.user.username,
    server: guild.name,
    count: guild.memberCount,
  });

  await channel
    .send({
      embeds: [new EmbedBuilder().setColor(COLORS.muted).setDescription(truncate(text, 4_000))],
      allowedMentions: { parse: [] },
    })
    .catch((error) => logger.warn(`Could not send leave message in ${guild.name}: ${error.message}`));
}
