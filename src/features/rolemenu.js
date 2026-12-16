import { MessageFlags } from 'discord.js';
import { store } from '../store.js';
import { log } from '../logger.js';
import { canAssignRole } from './util.js';

const logger = log.child('rolemenu');

export async function handleRoleMenuSelect(interaction) {
  const [prefix, guildId, menuId] = interaction.customId.split(':');
  if (prefix !== 'rolemenu' || !interaction.guild || guildId !== interaction.guild.id) return false;

  const settings = store.settings(interaction.guild.id);
  const menu = settings.roleMenus.find((item) => item.id === menuId);
  if (!menu) {
    await interaction.reply({
      content: 'This role menu is no longer active.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const member = interaction.member?.roles?.add
    ? interaction.member
    : await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  if (!member) {
    await interaction.reply({
      content: 'I could not find your member record in this server.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const selected = new Set(interaction.values);
  const added = [];
  const removed = [];
  const failed = [];

  for (const roleId of menu.roleIds) {
    const role = interaction.guild.roles.cache.get(roleId) ?? (await interaction.guild.roles.fetch(roleId).catch(() => null));
    if (!role) continue;
    const hasRole = member.roles.cache.has(roleId);
    const wantsRole = selected.has(roleId);
    if (hasRole === wantsRole) continue;

    if (!canAssignRole(interaction.guild, role)) {
      failed.push(role.name);
      continue;
    }

    try {
      if (wantsRole) {
        await member.roles.add(role, `Role menu ${menu.id}`);
        added.push(role.name);
      } else {
        await member.roles.remove(role, `Role menu ${menu.id}`);
        removed.push(role.name);
      }
    } catch (error) {
      logger.warn(`Could not change role ${role.name} for ${member.user.tag}: ${error.message}`);
      failed.push(role.name);
    }
  }

  const lines = [];
  if (added.length > 0) lines.push(`Added: ${added.map((name) => `**${name}**`).join(', ')}`);
  if (removed.length > 0) lines.push(`Removed: ${removed.map((name) => `**${name}**`).join(', ')}`);
  if (failed.length > 0) {
    lines.push(
      `Could not change ${failed.map((name) => `**${name}**`).join(', ')}. Move my role above ${failed.length === 1 ? 'it' : 'them'} in Server Settings -> Roles.`,
    );
  }
  if (lines.length === 0) lines.push('No role changes.');

  await interaction.reply({ content: lines.join('\n'), flags: MessageFlags.Ephemeral });
  return true;
}
