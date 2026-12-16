import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { store } from '../store.js';
import { COLORS } from '../theme.js';
import { canAssignRole } from '../features/util.js';
import { ensurePermissions } from './helpers.js';

export const autoroleCommand = {
  data: new SlashCommandBuilder()
    .setName('autorole')
    .setDescription('Choose roles that new members get when they join')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('Give a role to every new member')
        .addRoleOption((option) => option.setName('role').setDescription('Role to add').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('Stop giving a role to new members')
        .addRoleOption((option) => option.setName('role').setDescription('Role to remove').setRequired(true)),
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('Show the join roles')),

  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ManageGuild] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    const sub = interaction.options.getSubcommand();

    if (sub === 'add') {
      const role = interaction.options.getRole('role', true);
      if (role.id === guild.id) return interaction.editReply('Pick a normal role, not @everyone.');
      if (role.managed) return interaction.editReply('That role belongs to a bot or server integration, so I cannot give it.');
      if (settings.autoRoles.includes(role.id)) {
        return interaction.editReply(`${role} is already a join role.`);
      }
      if (settings.autoRoles.length >= 25) return interaction.editReply('You can have at most 25 join roles.');
      settings.autoRoles.push(role.id);
      store.save();
      const note = canAssignRole(guild, role)
        ? 'New members will get it when they join.'
        : `Move my role above ${role} in Server Settings -> Roles, or I cannot give it to new members.`;
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.good)
            .setTitle('Join role added')
            .setDescription(`${role} (${role.name})\n\n${note}`),
        ],
      });
    }

    if (sub === 'remove') {
      const role = interaction.options.getRole('role', true);
      const index = settings.autoRoles.indexOf(role.id);
      if (index === -1) return interaction.editReply(`${role} is not a join role.`);
      settings.autoRoles.splice(index, 1);
      store.save();
      return interaction.editReply(`Removed ${role} from join roles.`);
    }

    const list = settings.autoRoles.map((roleId) => `<@&${roleId}>`).join(', ');
    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.info)
          .setTitle(`Join roles — ${guild.name}`)
          .setDescription(list || 'No join roles yet. Use /autorole add to pick one.'),
      ],
    });
  },
};
