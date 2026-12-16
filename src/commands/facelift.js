import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { store } from '../store.js';
import { COLORS } from '../theme.js';
import { truncate } from '../format.js';
import { applyFacelift, previewFacelift } from '../features/facelift.js';
import { ensurePermissions } from './helpers.js';

function list(values, empty = 'none') {
  return values.length > 0 ? values.join(', ') : empty;
}

function summaryEmbed(guild, summary) {
  const fields = [
    {
      name: 'Roles',
      value: `Created: ${list(summary.rolesCreated)}\nAlready there: ${list(summary.rolesSkipped)}`,
      inline: false,
    },
    {
      name: 'Categories',
      value: `Created: ${list(summary.categoriesCreated)}\nAlready there: ${list(summary.categoriesSkipped)}${summary.categoriesRemoved.length ? `\nRemoved empty defaults: ${list(summary.categoriesRemoved)}` : ''}`,
      inline: false,
    },
    {
      name: 'Channels',
      value: `Created: ${list(summary.channelsCreated)}\nMoved: ${list(summary.channelsMoved)}\nAlready in place: ${list(summary.channelsSkipped)}`,
      inline: false,
    },
    {
      name: 'Messages and setup',
      value: [
        summary.posts.length > 0 ? summary.posts.map((item) => `• ${item}`).join('\n') : '• Starter messages were already posted',
        `• Settings updated: ${list(summary.settingsChanged)}`,
      ].join('\n'),
      inline: false,
    },
  ];
  return new EmbedBuilder()
    .setColor(COLORS.good)
    .setTitle(`Facelift complete — ${guild.name}`)
    .addFields(fields.map((field) => ({ ...field, value: truncate(field.value, 1_024) })))
    .setFooter({ text: 'Use /facelift force:true later to add missing items' });
}

export const faceliftCommand = {
  data: new SlashCommandBuilder()
    .setName('facelift')
    .setDescription('Give this server a full community layout: channels, roles, rules, welcome and role menu')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption((option) =>
      option.setName('preview').setDescription('Show what will change without changing anything'),
    )
    .addBooleanOption((option) =>
      option.setName('force').setDescription('Add missing items and refresh messages if the facelift was already applied'),
    ),

  async execute(interaction) {
    if (
      !(await ensurePermissions(interaction, {
        user: [PermissionFlagsBits.ManageGuild],
        bot: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ManageRoles,
          PermissionFlagsBits.MoveMembers,
        ],
      }))
    ) {
      return;
    }

    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    const preview = interaction.options.getBoolean('preview') ?? false;
    const force = interaction.options.getBoolean('force') ?? false;

    if (preview) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const plan = previewFacelift(guild);
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.info)
            .setTitle(`Facelift preview — ${guild.name}`)
            .addFields(
              { name: 'Roles to create', value: truncate(list(plan.rolesMissing), 1_024), inline: false },
              { name: 'Categories to create', value: truncate(list(plan.categoriesMissing), 1_024), inline: false },
              { name: 'Channels to create', value: truncate(list(plan.channelsMissing), 1_024), inline: false },
              { name: 'Channels to move', value: truncate(list(plan.moves), 1_024), inline: false },
              {
                name: 'Already in place',
                value: `${plan.rolesExisting} role(s), ${plan.existing} channel(s)`,
                inline: false,
              },
            )
            .setFooter({ text: 'Run /facelift with no options to apply' }),
        ],
      });
    }

    if (settings.facelift.appliedAt && !force) {
      const at = Math.floor(new Date(settings.facelift.appliedAt).getTime() / 1_000);
      return interaction.reply({
        content: `The facelift was already applied <t:${at}:R>. Use \`/facelift force:true\` to add anything missing.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const summary = await applyFacelift(guild, { actor: interaction.user.tag });
    return interaction.editReply({ embeds: [summaryEmbed(guild, summary)] });
  },
};
