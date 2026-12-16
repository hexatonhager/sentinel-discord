import {
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { COLORS } from '../theme.js';
import { parseColor, canAssignRole } from '../features/util.js';
import { ensurePermissions } from './helpers.js';

const CHANNEL_TYPES = {
  text: ChannelType.GuildText,
  voice: ChannelType.GuildVoice,
  category: ChannelType.GuildCategory,
  announcement: ChannelType.GuildAnnouncement,
  forum: ChannelType.GuildForum,
};

const COLOR_HELP =
  'Use a hex color like #5865F2, or one of: red, green, blue, yellow, orange, purple, pink, black, white, gray, none.';

export const buildCommand = {
  data: new SlashCommandBuilder()
    .setName('build')
    .setDescription('Create channels and roles in this server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('channel')
        .setDescription('Create a new channel')
        .addStringOption((option) =>
          option.setName('name').setDescription('Channel name').setRequired(true).setMinLength(1).setMaxLength(80),
        )
        .addStringOption((option) =>
          option
            .setName('type')
            .setDescription('Channel type (default: text)')
            .addChoices(
              { name: 'Text', value: 'text' },
              { name: 'Voice', value: 'voice' },
              { name: 'Category', value: 'category' },
              { name: 'Announcement', value: 'announcement' },
              { name: 'Forum', value: 'forum' },
            ),
        )
        .addChannelOption((option) =>
          option.setName('category').setDescription('Category to put the channel in').addChannelTypes(ChannelType.GuildCategory),
        )
        .addBooleanOption((option) =>
          option.setName('private').setDescription('Only admins and the bot can see it'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('role')
        .setDescription('Create a new role')
        .addStringOption((option) =>
          option.setName('name').setDescription('Role name').setRequired(true).setMinLength(1).setMaxLength(100),
        )
        .addStringOption((option) =>
          option.setName('color').setDescription('Hex code like #5865F2 or a color name'),
        )
        .addBooleanOption((option) =>
          option.setName('hoist').setDescription('Show this role separately in the member list'),
        )
        .addBooleanOption((option) =>
          option.setName('mentionable').setDescription('Let members mention this role'),
        ),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;

    if (sub === 'channel') {
      if (
        !(await ensurePermissions(interaction, {
          user: [PermissionFlagsBits.ManageGuild],
          bot: [PermissionFlagsBits.ManageChannels],
        }))
      ) {
        return;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const name = interaction.options.getString('name', true).trim();
      if (!name) return interaction.editReply('Write a channel name.');

      const kind = interaction.options.getString('type') ?? 'text';
      const type = CHANNEL_TYPES[kind];
      const category = interaction.options.getChannel('category');
      if (category && kind === 'category') {
        return interaction.editReply('A category cannot go inside another category.');
      }
      const isPrivate = interaction.options.getBoolean('private') ?? false;

      const options = {
        name,
        type,
        reason: `Created by ${interaction.user.tag} with /build channel`,
      };
      if (category && kind !== 'category') options.parent = category.id;
      if (isPrivate) {
        options.permissionOverwrites = [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: interaction.client.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.EmbedLinks,
              PermissionFlagsBits.ManageChannels,
            ],
          },
        ];
      }

      const channel = await guild.channels.create(options);
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.good)
            .setTitle('Channel created')
            .addFields(
              {
                name: 'Name',
                value: type === ChannelType.GuildCategory ? channel.name : `<#${channel.id}>`,
                inline: true,
              },
              { name: 'Type', value: kind, inline: true },
              { name: 'Private', value: isPrivate ? 'Yes' : 'No', inline: true },
            )
            .setFooter({ text: `Channel ID ${channel.id}` }),
        ],
      });
    }

    if (sub === 'role') {
      if (
        !(await ensurePermissions(interaction, {
          user: [PermissionFlagsBits.ManageGuild],
          bot: [PermissionFlagsBits.ManageRoles],
        }))
      ) {
        return;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const name = interaction.options.getString('name', true).trim();
      if (!name) return interaction.editReply('Write a role name.');
      const color = parseColor(interaction.options.getString('color'));
      if (color === undefined) return interaction.editReply(COLOR_HELP);

      const role = await guild.roles.create({
        name,
        color: color ?? undefined,
        hoist: interaction.options.getBoolean('hoist') ?? false,
        mentionable: interaction.options.getBoolean('mentionable') ?? false,
        reason: `Created by ${interaction.user.tag} with /build role`,
      });

      const note = canAssignRole(guild, role)
        ? 'Ready to give to members.'
        : 'Move my role above this role in Server Settings -> Roles before I can give it to members.';
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.good)
            .setTitle('Role created')
            .setDescription(`${role} (${role.name})`)
            .addFields(
              { name: 'Color', value: color === null ? 'Default' : `#${color.toString(16).padStart(6, '0')}`, inline: true },
              { name: 'Mentionable', value: role.mentionable ? 'Yes' : 'No', inline: true },
              { name: 'Note', value: note, inline: false },
            )
            .setFooter({ text: `Role ID ${role.id}` }),
        ],
      });
    }
  },
};
