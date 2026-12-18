import {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { store } from '../store.js';
import { recordModerationEvent } from '../moderation-log.js';
import { COLORS } from '../theme.js';
import { fmt, formatMinutes, truncate } from '../format.js';
import { addWarning, banMember, kickMember, sendAlert, timeoutMember } from '../automod/actions.js';
import { raidActive, raidRemainingMs, setRaid } from '../automod/index.js';
import { ensurePermissions, moderationBlockReason, resolveMember } from './helpers.js';

const modOnly = (command) => command.setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

const warnCommand = {
  data: modOnly(
    new SlashCommandBuilder()
      .setName('warn')
      .setDescription('Warn a member and add a warning to their record')
      .addUserOption((option) => option.setName('user').setDescription('Member to warn').setRequired(true))
      .addStringOption((option) => option.setName('reason').setDescription('Why').setRequired(true).setMaxLength(500)),
  ),
  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ModerateMembers] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = interaction.options.getUser('user', true);
    const member = await resolveMember(interaction.guild, user.id);
    if (!member) return interaction.editReply('That user is not a member of this server.');

    const blocked = moderationBlockReason(interaction, member);
    if (blocked) return interaction.editReply(blocked);

    const reason = interaction.options.getString('reason', true);
    const settings = store.settings(interaction.guild.id);
    const total = await addWarning({
      guild: interaction.guild,
      member,
      userId: member.id,
      reason,
      moderatorId: interaction.user.id,
      settings,
    });

    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.warn)
          .setTitle('Warning added')
          .addFields(
            { name: 'Member', value: `${member.user.tag} (<@${member.id}>)`, inline: true },
            { name: 'Total warnings', value: String(total), inline: true },
            { name: 'Reason', value: truncate(reason, 1_024), inline: false },
          ),
      ],
    });
  },
};

const warningsCommand = {
  data: new SlashCommandBuilder()
    .setName('warnings')
    .setDescription('Show the warnings on a member record')
    .addUserOption((option) => option.setName('user').setDescription('Member to look up').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ModerateMembers] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = interaction.options.getUser('user', true);
    const list = store.warningsFor(interaction.guild.id, user.id);
    if (list.length === 0) return interaction.editReply(`**${user.tag}** has no warnings.`);

    const lines = list.slice(-10).map((warning, index) => {
      const at = Math.floor(new Date(warning.createdAt).getTime() / 1_000);
      const by = warning.moderatorId ? `<@${warning.moderatorId}>` : 'Automod';
      return `**${index + 1}.** ${truncate(warning.reason, 200)}\n<t:${at}:d> · ${by} · ${warning.source}`;
    });

    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.warn)
          .setTitle(`Warnings for ${user.tag}`)
          .setDescription(lines.join('\n\n'))
          .setFooter({ text: `${list.length} warning(s) total` }),
      ],
    });
  },
};

const unwarnCommand = {
  data: modOnly(
    new SlashCommandBuilder()
      .setName('unwarn')
      .setDescription('Remove one warning, or all warnings, from a member')
      .addUserOption((option) => option.setName('user').setDescription('Member').setRequired(true))
      .addIntegerOption((option) =>
        option.setName('index').setDescription('Warning number from /warnings (leave empty to clear all)').setMinValue(1),
      ),
  ),
  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ModerateMembers] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = interaction.options.getUser('user', true);
    const index = interaction.options.getInteger('index');
    const list = store.warningsFor(interaction.guild.id, user.id);
    if (list.length === 0) return interaction.editReply(`**${user.tag}** has no warnings.`);

    if (index === null) {
      const count = store.clearWarnings(interaction.guild.id, user.id);
      return interaction.editReply(`Cleared ${fmt(count)} warning(s) for **${user.tag}**.`);
    }

    const targetIndex = Math.min(index, list.length) - 1;
    const [removed] = list.splice(targetIndex, 1);
    store.save();
    return interaction.editReply(
      `Removed warning **${targetIndex + 1}** (${truncate(removed.reason, 200)}). ${fmt(list.length)} warning(s) remain.`,
    );
  },
};

const timeoutCommand = {
  data: modOnly(
    new SlashCommandBuilder()
      .setName('timeout')
      .setDescription('Put a member in time out')
      .addUserOption((option) => option.setName('user').setDescription('Member').setRequired(true))
      .addIntegerOption((option) =>
        option.setName('minutes').setDescription('Length in minutes').setRequired(true).setMinValue(1).setMaxValue(40_320),
      )
      .addStringOption((option) => option.setName('reason').setDescription('Why').setMaxLength(500)),
  ),
  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ModerateMembers] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = interaction.options.getUser('user', true);
    const member = await resolveMember(interaction.guild, user.id);
    if (!member) return interaction.editReply('That user is not a member of this server.');

    const blocked = moderationBlockReason(interaction, member);
    if (blocked) return interaction.editReply(blocked);

    const minutes = interaction.options.getInteger('minutes', true);
    const reason = interaction.options.getString('reason') ?? 'No reason given';
    const outcome = await timeoutMember(interaction.guild, member, minutes, `${reason} (by ${interaction.user.tag})`);
    recordModerationEvent({
      source: 'moderation',
      action: 'timeout',
      username: member.user.tag,
      userId: member.id,
      guildId: interaction.guild.id,
      detail: `${formatMinutes(minutes)}: ${reason}`,
    });

    const settings = store.settings(interaction.guild.id);
    await sendAlert(
      interaction.guild,
      settings,
      new EmbedBuilder()
        .setColor(COLORS.warn)
        .setTitle('Member timed out')
        .addFields(
          { name: 'Member', value: `<@${member.id}>`, inline: true },
          { name: 'Length', value: formatMinutes(minutes), inline: true },
          { name: 'Moderator', value: `<@${interaction.user.id}>`, inline: true },
          { name: 'Reason', value: truncate(reason, 1_024), inline: false },
        )
        .setTimestamp(),
    );

    return interaction.editReply(`**${member.user.tag}**: ${outcome}.`);
  },
};

async function handleRemoval(interaction, kind) {
  if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ModerateMembers] }))) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const user = interaction.options.getUser('user', true);
  const member = await resolveMember(interaction.guild, user.id);
  const reason = interaction.options.getString('reason') ?? 'No reason given';

  if (member) {
    const blocked = moderationBlockReason(interaction, member);
    if (blocked) return interaction.editReply(blocked);
  }

  const settings = store.settings(interaction.guild.id);
  const fullReason = `${reason} (by ${interaction.user.tag})`;
  let outcome;
  if (kind === 'kick') {
    if (!member) return interaction.editReply('That user is not a member of this server.');
    outcome = await kickMember(interaction.guild, member, fullReason);
  } else {
    const deleteDays = interaction.options.getInteger('delete_days') ?? 0;
    outcome = await banMember(interaction.guild, user.id, fullReason, deleteDays);
  }

  recordModerationEvent({
    source: 'moderation',
    action: kind,
    username: user.tag,
    userId: user.id,
    guildId: interaction.guild.id,
    detail: reason,
  });

  await sendAlert(
    interaction.guild,
    settings,
    new EmbedBuilder()
      .setColor(COLORS.bad)
      .setTitle(kind === 'kick' ? 'Member kicked' : 'Member banned')
      .addFields(
        { name: 'Member', value: `${user.tag} (<@${user.id}>)`, inline: true },
        { name: 'Moderator', value: `<@${interaction.user.id}>`, inline: true },
        { name: 'Reason', value: truncate(reason, 1_024), inline: false },
      )
      .setTimestamp(),
  );

  return interaction.editReply(`**${user.tag}**: ${outcome}.`);
}

const kickCommand = {
  data: modOnly(
    new SlashCommandBuilder()
      .setName('kick')
      .setDescription('Kick a member from the server')
      .addUserOption((option) => option.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((option) => option.setName('reason').setDescription('Why').setMaxLength(500)),
  ),
  execute: (interaction) => handleRemoval(interaction, 'kick'),
};

const banCommand = {
  data: modOnly(
    new SlashCommandBuilder()
      .setName('ban')
      .setDescription('Ban a user from the server')
      .addUserOption((option) => option.setName('user').setDescription('User').setRequired(true))
      .addStringOption((option) => option.setName('reason').setDescription('Why').setMaxLength(500))
      .addIntegerOption((option) =>
        option
          .setName('delete_days')
          .setDescription('Delete this many days of their messages (0-7)')
          .setMinValue(0)
          .setMaxValue(7),
      ),
  ),
  execute: (interaction) => handleRemoval(interaction, 'ban'),
};

const purgeCommand = {
  data: new SlashCommandBuilder()
    .setName('purge')
    .setDescription('Delete recent messages in this channel')
    .addIntegerOption((option) =>
      option.setName('amount').setDescription('How many messages (1-100)').setRequired(true).setMinValue(1).setMaxValue(100),
    )
    .addUserOption((option) => option.setName('user').setDescription('Only delete messages from this user'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  async execute(interaction) {
    if (
      !(await ensurePermissions(interaction, {
        user: [PermissionFlagsBits.ManageMessages],
        bot: [PermissionFlagsBits.ManageMessages],
      }))
    ) {
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const amount = interaction.options.getInteger('amount', true);
    const user = interaction.options.getUser('user');
    const fetched = await interaction.channel.messages.fetch({ limit: 100 }).catch(() => null);
    if (!fetched) return interaction.editReply('I could not read this channel.');

    let messages = [...fetched.values()].filter((message) => !message.pinned);
    if (user) messages = messages.filter((message) => message.author.id === user.id);
    messages = messages.slice(0, amount);
    if (messages.length === 0) return interaction.editReply('No messages matched.');

    const deleted = await interaction.channel.bulkDelete(messages, true).catch(() => null);
    if (!deleted) return interaction.editReply('I could not delete these messages. Check my Manage Messages permission.');

    recordModerationEvent({
      source: 'moderation',
      action: 'purge',
      username: interaction.user.tag,
      userId: interaction.user.id,
      channelId: interaction.channelId,
      guildId: interaction.guildId,
      detail: `Deleted ${fmt(deleted.size)} message(s)`,
    });
    return interaction.editReply(`Deleted ${fmt(deleted.size)} message(s).`);
  },
};

const raidModeCommand = {
  data: modOnly(
    new SlashCommandBuilder()
      .setName('raidmode')
      .setDescription('Turn raid protection on or off, or check its state')
      .addStringOption((option) =>
        option
          .setName('state')
          .setDescription('What to do')
          .setRequired(true)
          .addChoices({ name: 'Turn on', value: 'on' }, { name: 'Turn off', value: 'off' }, { name: 'Show status', value: 'status' }),
      )
      .addIntegerOption((option) =>
        option.setName('minutes').setDescription('How long raid mode lasts (default 30)').setMinValue(1).setMaxValue(1_440),
      ),
  ),
  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ModerateMembers] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const state = interaction.options.getString('state', true);
    const settings = store.settings(interaction.guild.id);

    if (state === 'status') {
      const active = raidActive(interaction.guild.id);
      const left = Math.ceil(raidRemainingMs(interaction.guild.id) / 60_000);
      return interaction.editReply(active ? `Raid mode is **on** for about ${left} more minute(s).` : 'Raid mode is **off**.');
    }

    if (state === 'off') {
      setRaid(interaction.guild.id, 0);
      recordModerationEvent({
        source: 'moderation',
        action: 'raidmode',
        username: interaction.user.tag,
        userId: interaction.user.id,
        guildId: interaction.guild.id,
        detail: 'Raid mode turned off',
      });
      return interaction.editReply('Raid mode is now **off**.');
    }

    const minutes = interaction.options.getInteger('minutes') ?? 30;
    const until = setRaid(interaction.guild.id, minutes);
    recordModerationEvent({
      source: 'moderation',
      action: 'raidmode',
      username: interaction.user.tag,
      userId: interaction.user.id,
      guildId: interaction.guild.id,
      detail: `Raid mode on for ${formatMinutes(minutes)}`,
    });
    await sendAlert(
      interaction.guild,
      settings,
      new EmbedBuilder()
        .setColor(COLORS.bad)
        .setTitle('Raid mode enabled manually')
        .setDescription(
          `Enabled by <@${interaction.user.id}> for ${formatMinutes(minutes)}.\n` +
            `New accounts younger than ${settings.automod.raid.minAccountAgeDays} days get a 10 minute timeout.`,
        )
        .setTimestamp(),
    );
    return interaction.editReply(`Raid mode is **on** until <t:${Math.floor(until / 1_000)}:t>.`);
  },
};

export const moderationCommands = [
  warnCommand,
  warningsCommand,
  unwarnCommand,
  timeoutCommand,
  kickCommand,
  banCommand,
  purgeCommand,
  raidModeCommand,
];
