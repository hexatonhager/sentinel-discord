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

const TARGET_CHOICES = [
  { name: 'Welcome messages', value: 'welcome' },
  { name: 'Leave messages', value: 'leave' },
  { name: 'Both', value: 'both' },
];

function channelOption(option) {
  return option
    .setName('channel')
    .setDescription('Where to send the message')
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setRequired(true);
}

function messageOption(option) {
  return option
    .setName('message')
    .setDescription('Use {user}, {username}, {server} and {count}; leave empty to keep the current text')
    .setMaxLength(500);
}

function botCanPost(channel, interaction) {
  const perms = channel.permissionsFor?.(interaction.guild.members.me);
  return Boolean(
    perms?.has([
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
    ]),
  );
}

function preview(guild, settings) {
  const welcomeChannel = settings.welcome.channelId ? `<#${settings.welcome.channelId}>` : 'off';
  const leaveChannel = settings.welcome.leaveChannelId ? `<#${settings.welcome.leaveChannelId}>` : 'off';
  return new EmbedBuilder()
    .setColor(COLORS.info)
    .setTitle(`Welcome and leave messages — ${guild.name}`)
    .addFields(
      { name: 'Welcome channel', value: welcomeChannel, inline: true },
      { name: 'Leave channel', value: leaveChannel, inline: true },
      { name: 'Welcome message', value: settings.welcome.message, inline: false },
      { name: 'Leave message', value: settings.welcome.leaveMessage, inline: false },
      {
        name: 'Placeholders',
        value: '`{user}` mentions the member · `{username}` · `{server}` · `{count}`',
        inline: false,
      },
    );
}

export const welcomeCommand = {
  data: new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('Set welcome and leave messages for this server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('Set the welcome channel and message')
        .addChannelOption(channelOption)
        .addStringOption(messageOption),
    )
    .addSubcommand((sub) =>
      sub
        .setName('leave')
        .setDescription('Set the leave channel and message')
        .addChannelOption(channelOption)
        .addStringOption(messageOption),
    )
    .addSubcommand((sub) =>
      sub
        .setName('off')
        .setDescription('Turn welcome or leave messages off')
        .addStringOption((option) =>
          option.setName('target').setDescription('Which message to turn off').setRequired(true).addChoices(...TARGET_CHOICES),
        ),
    )
    .addSubcommand((sub) => sub.setName('view').setDescription('Show the current welcome and leave messages')),

  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ManageGuild] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    const sub = interaction.options.getSubcommand();

    if (sub === 'set') {
      const channel = interaction.options.getChannel('channel', true);
      if (!botCanPost(channel, interaction)) {
        return interaction.editReply(`I need View Channel, Send Messages and Embed Links in ${channel}.`);
      }
      settings.welcome.channelId = channel.id;
      const message = interaction.options.getString('message');
      if (message && message.trim()) settings.welcome.message = message.trim();
      store.save();
      return interaction.editReply({ embeds: [preview(guild, settings)] });
    }

    if (sub === 'leave') {
      const channel = interaction.options.getChannel('channel', true);
      if (!botCanPost(channel, interaction)) {
        return interaction.editReply(`I need View Channel, Send Messages and Embed Links in ${channel}.`);
      }
      settings.welcome.leaveChannelId = channel.id;
      const message = interaction.options.getString('message');
      if (message && message.trim()) settings.welcome.leaveMessage = message.trim();
      store.save();
      return interaction.editReply({ embeds: [preview(guild, settings)] });
    }

    if (sub === 'off') {
      const target = interaction.options.getString('target', true);
      if (target === 'welcome' || target === 'both') settings.welcome.channelId = null;
      if (target === 'leave' || target === 'both') settings.welcome.leaveChannelId = null;
      store.save();
      return interaction.editReply({ embeds: [preview(guild, settings)] });
    }

    return interaction.editReply({ embeds: [preview(guild, settings)] });
  },
};
