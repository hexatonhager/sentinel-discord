import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { buildStatsEmbed } from '../stats.js';

export const statsCommand = {
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Show live health and activity stats for this server')
    .addBooleanOption((option) =>
      option.setName('public').setDescription('Show the result to everyone (default: only you)'),
    ),

  async execute(interaction) {
    const isPublic = interaction.options.getBoolean('public') ?? false;
    if (isPublic) await interaction.deferReply();
    else await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const embed = buildStatsEmbed(interaction.guild, interaction.client);
    await interaction.editReply({ embeds: [embed] });
  },
};
