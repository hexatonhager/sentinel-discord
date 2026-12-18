import { randomUUID } from 'node:crypto';
import {
  ActionRowBuilder,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { store } from '../store.js';
import { COLORS } from '../theme.js';
import { truncate } from '../format.js';
import { canAssignRole } from '../features/util.js';
import { ensurePermissions } from './helpers.js';

function addRoleChoice(option, name, required) {
  return option
    .setName(name)
    .setDescription(required ? 'Role members can pick' : 'Another role members can pick')
    .setRequired(required);
}

export const rolemenuCommand = {
  data: new SlashCommandBuilder()
    .setName('rolemenu')
    .setDescription('Create a menu where members pick their own roles')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Post a role menu in a channel')
        .addChannelOption((option) =>
          option
            .setName('channel')
            .setDescription('Channel for the role menu')
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true),
        )
        .addRoleOption((option) => addRoleChoice(option, 'role1', true))
        .addRoleOption((option) => addRoleChoice(option, 'role2', false))
        .addRoleOption((option) => addRoleChoice(option, 'role3', false))
        .addRoleOption((option) => addRoleChoice(option, 'role4', false))
        .addRoleOption((option) => addRoleChoice(option, 'role5', false))
        .addStringOption((option) =>
          option.setName('title').setDescription('Menu title (default: Pick your roles)').setMaxLength(100),
        )
        .addStringOption((option) =>
          option.setName('description').setDescription('Text above the menu').setMaxLength(300),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('delete')
        .setDescription('Remove a role menu')
        .addStringOption((option) =>
          option
            .setName('message')
            .setDescription('Message link or message ID of the role menu')
            .setRequired(true)
            .setMaxLength(200),
        ),
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('Show the role menus in this server')),

  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ManageGuild] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    const sub = interaction.options.getSubcommand();

    if (sub === 'create') {
      const channel = interaction.options.getChannel('channel', true);
      const perms = channel.permissionsFor?.(guild.members.me);
      if (
        !perms?.has([
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
        ])
      ) {
        return interaction.editReply(`I need View Channel, Send Messages and Embed Links in ${channel}.`);
      }

      const roles = [];
      for (let index = 1; index <= 5; index += 1) {
        const role = interaction.options.getRole(`role${index}`);
        if (!role) continue;
        if (role.id === guild.id) return interaction.editReply('Pick normal roles, not @everyone.');
        if (role.managed) return interaction.editReply(`${role} belongs to a bot or server integration, so I cannot give it.`);
        if (!roles.some((item) => item.id === role.id)) roles.push(role);
      }
      if (roles.length === 0) return interaction.editReply('Pick at least one role.');

      const title = (interaction.options.getString('title') || 'Pick your roles').trim();
      const description =
        (interaction.options.getString('description') || 'Choose the roles you want from the menu below.').trim();
      const menuId = randomUUID();

      const select = new StringSelectMenuBuilder()
        .setCustomId(`rolemenu:${guild.id}:${menuId}`)
        .setPlaceholder('Select your roles')
        .setMinValues(0)
        .setMaxValues(roles.length)
        .addOptions(
          roles.map((role) =>
            new StringSelectMenuOptionBuilder()
              .setLabel(role.name.slice(0, 100))
              .setValue(role.id)
              .setDescription('Add or remove this role'),
          ),
        );

      const message = await channel.send({
        embeds: [new EmbedBuilder().setColor(COLORS.info).setTitle(title).setDescription(description)],
        components: [new ActionRowBuilder().addComponents(select)],
      });

      settings.roleMenus.push({
        id: menuId,
        messageId: message.id,
        channelId: channel.id,
        title,
        roleIds: roles.map((role) => role.id),
      });
      store.save();

      const blocked = roles.filter((role) => !canAssignRole(guild, role));
      const note =
        blocked.length > 0
          ? `\n\nMove my role above ${blocked.map((role) => role.name).join(', ')} in Server Settings -> Roles before members can pick ${blocked.length === 1 ? 'it' : 'them'}.`
          : '';
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.good)
            .setTitle('Role menu created')
            .setDescription(
              `Posted in ${channel}: https://discord.com/channels/${guild.id}/${channel.id}/${message.id}${note}`,
            ),
        ],
      });
    }

    if (sub === 'delete') {
      const raw = interaction.options.getString('message', true);
      const ids = raw.match(/\d{15,25}/g) ?? [];
      const messageId = ids.at(-1);
      const index = settings.roleMenus.findIndex((item) => item.messageId === messageId);
      if (!messageId || index === -1) return interaction.editReply('I could not find a role menu with that message ID.');
      const [menu] = settings.roleMenus.splice(index, 1);
      store.save();
      const channel = guild.channels.cache.get(menu.channelId);
      if (channel?.isTextBased()) {
        const message = await channel.messages.fetch(menu.messageId).catch(() => null);
        await message?.delete().catch(() => {});
      }
      return interaction.editReply(`Removed the role menu "${menu.title}".`);
    }

    const lines = settings.roleMenus.map((menu) => {
      const names = menu.roleIds.map((roleId) => `<@&${roleId}>`).join(', ');
      return `• **${menu.title}** in <#${menu.channelId}> (message ID \`${menu.messageId}\`)\n  Roles: ${names}`;
    });
    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.info)
          .setTitle(`Role menus — ${guild.name}`)
          .setDescription(truncate(lines.join('\n') || 'None yet. Use /rolemenu create to make one.', 4_000)),
      ],
    });
  },
};
