import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { store } from '../store.js';
import { COLORS } from '../theme.js';
import { truncate } from '../format.js';
import { normalizeTrigger } from '../features/util.js';
import { ensurePermissions } from './helpers.js';

function triggerOption(option) {
  return option
    .setName('trigger')
    .setDescription('The exact message to match (not case sensitive)')
    .setRequired(true)
    .setMinLength(1)
    .setMaxLength(100);
}

export const autoresponderCommand = {
  data: new SlashCommandBuilder()
    .setName('autoresponder')
    .setDescription('Reply automatically when someone types a set message')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('Add or update an automatic reply')
        .addStringOption(triggerOption)
        .addStringOption((option) =>
          option.setName('response').setDescription('What to reply').setRequired(true).setMinLength(1).setMaxLength(500),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('remove').setDescription('Remove an automatic reply').addStringOption(triggerOption),
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('Show the automatic replies')),

  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ManageGuild] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    const sub = interaction.options.getSubcommand();

    if (sub === 'add') {
      const trigger = interaction.options.getString('trigger', true).trim().replace(/\s+/g, ' ');
      const response = interaction.options.getString('response', true).trim();
      const key = normalizeTrigger(trigger);
      if (!key) return interaction.editReply('Write a trigger message.');
      const existing = settings.autoResponses.find((item) => normalizeTrigger(item.trigger) === key);
      if (existing) {
        existing.trigger = trigger;
        existing.response = response;
        store.save();
        return interaction.editReply('Updated the automatic reply.');
      }
      if (settings.autoResponses.length >= 50) return interaction.editReply('You can have at most 50 automatic replies.');
      settings.autoResponses.push({ trigger, response });
      store.save();
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.good)
            .setTitle('Automatic reply added')
            .addFields(
              { name: 'When someone types', value: truncate(trigger, 1_024), inline: false },
              { name: 'Reply', value: truncate(response, 1_024), inline: false },
            ),
        ],
      });
    }

    if (sub === 'remove') {
      const key = normalizeTrigger(interaction.options.getString('trigger', true));
      const index = settings.autoResponses.findIndex((item) => normalizeTrigger(item.trigger) === key);
      if (index === -1) return interaction.editReply('No automatic reply uses that trigger.');
      settings.autoResponses.splice(index, 1);
      store.save();
      return interaction.editReply('Removed the automatic reply.');
    }

    const lines = settings.autoResponses.map(
      (item) => `• **${truncate(item.trigger, 100)}** → ${truncate(item.response, 150)}`,
    );
    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.info)
          .setTitle(`Automatic replies — ${guild.name}`)
          .setDescription(truncate(lines.join('\n') || 'None yet. Use /autoresponder add to make one.', 4_000)),
      ],
    });
  },
};
