import { MessageFlags, PermissionFlagsBits } from 'discord.js';

const PERMISSION_NAMES = new Map(
  Object.entries(PermissionFlagsBits)
    .filter(([, value]) => typeof value === 'bigint')
    .map(([name, value]) => [value.toString(), name]),
);

export function permissionName(bit) {
  return PERMISSION_NAMES.get(String(bit)) ?? String(bit);
}

export async function ensurePermissions(interaction, { user = [], bot = [] } = {}) {
  const missingUser = user.filter((bit) => !interaction.memberPermissions?.has(bit));
  if (missingUser.length > 0) {
    await interaction.reply({
      content: `You need: ${missingUser.map((bit) => `\`${permissionName(bit)}\``).join(', ')}.`,
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  const missingBot = bot.filter((bit) => !interaction.appPermissions?.has(bit));
  if (missingBot.length > 0) {
    await interaction.reply({
      content: `I need: ${missingBot.map((bit) => `\`${permissionName(bit)}\``).join(', ')}.`,
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  return true;
}

export async function resolveMember(guild, userId) {
  const cached = guild.members.cache.get(userId);
  if (cached) return cached;
  return guild.members.fetch(userId).catch(() => null);
}

export function moderationBlockReason(interaction, target) {
  if (target.id === interaction.user.id) return 'You cannot use this on yourself.';
  if (target.id === interaction.client.user.id) return 'You cannot use this on me.';
  if (target.id === interaction.guild.ownerId) return 'You cannot use this on the server owner.';
  const actor = interaction.member;
  if (actor.id !== interaction.guild.ownerId && actor.roles.highest.position <= target.roles.highest.position) {
    return 'That member has an equal or higher role than you.';
  }
  return null;
}

export const BOT_MODERATION_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.ManageMessages,
];
