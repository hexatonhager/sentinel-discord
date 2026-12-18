import {
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { store } from '../store.js';
import { COLORS } from '../theme.js';
import { ensurePermissions } from './helpers.js';

function setupEmbed(guild, settings) {
  const channel = settings.tempVoice.channelId ? `<#${settings.tempVoice.channelId}>` : 'off';
  return new EmbedBuilder()
    .setColor(COLORS.info)
    .setTitle(`Temporary voice rooms — ${guild.name}`)
    .addFields(
      { name: 'Join-to-create channel', value: channel, inline: true },
      { name: 'Room name', value: `\`${settings.tempVoice.nameTemplate}\``, inline: true },
      {
        name: 'How it works',
        value: 'A member joins the join-to-create channel and gets a private room. The room is deleted when everyone leaves.',
        inline: false,
      },
      { name: 'Placeholders', value: '`{user}` · `{username}` · `{displayname}`', inline: false },
    );
}

export const tempvoiceCommand = {
  data: new SlashCommandBuilder()
    .setName('tempvoice')
    .setDescription('Set up join-to-create temporary voice channels')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('Pick the voice channel members join to make a room')
        .addChannelOption((option) =>
          option
            .setName('channel')
            .setDescription('The "Join to create" voice channel')
            .addChannelTypes(ChannelType.GuildVoice)
            .setRequired(true),
        )
        .addStringOption((option) =>
          option
            .setName('name')
            .setDescription('Room name template with {user} (default: {user}\'s room)')
            .setMaxLength(80),
        ),
    )
    .addSubcommand((sub) => sub.setName('off').setDescription('Turn temporary voice rooms off'))
    .addSubcommand((sub) => sub.setName('view').setDescription('Show the current temporary voice setup')),

  async execute(interaction) {
    if (
      !(await ensurePermissions(interaction, {
        user: [PermissionFlagsBits.ManageGuild],
        bot: [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers],
      }))
    ) {
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    const sub = interaction.options.getSubcommand();

    if (sub === 'set') {
      const channel = interaction.options.getChannel('channel', true);
      const perms = channel.permissionsFor?.(guild.members.me);
      if (!perms?.has(PermissionFlagsBits.ViewChannel)) {
        return interaction.editReply(`I need View Channel in ${channel} so I can see when members join it.`);
      }
      const name = interaction.options.getString('name');
      settings.tempVoice.channelId = channel.id;
      if (name && name.trim()) settings.tempVoice.nameTemplate = name.trim();
      store.save();
      return interaction.editReply({ embeds: [setupEmbed(guild, settings)] });
    }

    if (sub === 'off') {
      settings.tempVoice.channelId = null;
      store.save();
      return interaction.editReply({ embeds: [setupEmbed(guild, settings)] });
    }

    return interaction.editReply({ embeds: [setupEmbed(guild, settings)] });
  },
};
