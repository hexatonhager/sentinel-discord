import {
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { store } from '../store.js';
import { buildConfigEmbed } from '../stats.js';
import { COLORS } from '../theme.js';
import { fmt } from '../format.js';
import { ensurePermissions } from './helpers.js';

const CHANNEL_TARGETS = {
  'mod-log': { path: ['modLogChannelId'], label: 'Mod log channel' },
  alerts: { path: ['alertChannelId'], label: 'Alert channel' },
  'stat-members': { path: ['statChannels', 'members'], label: 'Member counter channel' },
  'stat-online': { path: ['statChannels', 'online'], label: 'Online counter channel' },
  'stat-health': { path: ['statChannels', 'health'], label: 'Health counter channel' },
};

const TOGGLES = {
  automod: { path: ['enabled'], label: 'Automod master switch' },
  spam: { path: ['automod', 'spam', 'enabled'], label: 'Spam detection' },
  duplicates: { path: ['automod', 'duplicates', 'enabled'], label: 'Duplicate detection' },
  mentions: { path: ['automod', 'mentions', 'enabled'], label: 'Mention limit' },
  invites: { path: ['automod', 'invites', 'enabled'], label: 'Invite filter' },
  links: { path: ['automod', 'links', 'enabled'], label: 'Link filter' },
  words: { path: ['automod', 'words', 'enabled'], label: 'Blocked words' },
  caps: { path: ['automod', 'caps', 'enabled'], label: 'Caps filter' },
  emojis: { path: ['automod', 'emojis', 'enabled'], label: 'Emoji limit' },
  raid: { path: ['automod', 'raid', 'enabled'], label: 'Raid protection' },
};

const LIMITS = {
  'spam-max': { path: ['automod', 'spam', 'maxMessages'], min: 2, max: 50, label: 'Spam: messages per window' },
  'spam-window': { path: ['automod', 'spam', 'windowSeconds'], min: 2, max: 60, label: 'Spam: window in seconds' },
  'duplicate-max': { path: ['automod', 'duplicates', 'maxDuplicates'], min: 2, max: 20, label: 'Duplicates: repeat count' },
  'mention-max': { path: ['automod', 'mentions', 'maxMentions'], min: 1, max: 50, label: 'Mentions: max per message' },
  'emoji-max': { path: ['automod', 'emojis', 'maxEmojis'], min: 2, max: 100, label: 'Emojis: max per message' },
  'caps-min-length': { path: ['automod', 'caps', 'minLength'], min: 5, max: 100, label: 'Caps: minimum message length' },
  'raid-joins': { path: ['automod', 'raid', 'joinsPerMinute'], min: 2, max: 100, label: 'Raid: joins per 60 seconds' },
  'raid-account-age': { path: ['automod', 'raid', 'minAccountAgeDays'], min: 0, max: 365, label: 'Raid: minimum account age in days' },
  'timeout-minutes': { path: ['automod', 'spam', 'timeoutMinutes'], min: 1, max: 1_440, label: 'Spam: timeout length in minutes' },
};

const ACTIONS = {
  spam: ['automod', 'spam'],
  duplicates: ['automod', 'duplicates'],
  mentions: ['automod', 'mentions'],
  invites: ['automod', 'invites'],
  links: ['automod', 'links'],
  words: ['automod', 'words'],
  caps: ['automod', 'caps'],
  emojis: ['automod', 'emojis'],
};

function getByPath(object, path) {
  return path.reduce((current, key) => current?.[key], object);
}

function setByPath(object, path, value) {
  let current = object;
  for (const key of path.slice(0, -1)) current = current[key];
  current[path.at(-1)] = value;
}

function ok(interaction, description) {
  return interaction.editReply({
    embeds: [new EmbedBuilder().setColor(COLORS.good).setDescription(description)],
  });
}

export const configCommand = {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('View and change Sentinel settings for this server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) => sub.setName('view').setDescription('Show the current settings'))
    .addSubcommand((sub) =>
      sub
        .setName('toggle')
        .setDescription('Turn an automod module on or off')
        .addStringOption((option) =>
          option
            .setName('module')
            .setDescription('Which module')
            .setRequired(true)
            .addChoices(...Object.entries(TOGGLES).map(([value, item]) => ({ name: item.label, value }))),
        )
        .addBooleanOption((option) => option.setName('enabled').setDescription('true = on, false = off').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('channel')
        .setDescription('Set the mod log, alert or stat counter channel')
        .addStringOption((option) =>
          option
            .setName('target')
            .setDescription('Which channel slot')
            .setRequired(true)
            .addChoices(...Object.entries(CHANNEL_TARGETS).map(([value, item]) => ({ name: item.label, value }))),
        )
        .addChannelOption((option) =>
          option
            .setName('channel')
            .setDescription('The channel to use')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('limit')
        .setDescription('Change a detection limit')
        .addStringOption((option) =>
          option
            .setName('name')
            .setDescription('Which limit')
            .setRequired(true)
            .addChoices(...Object.entries(LIMITS).map(([value, item]) => ({ name: item.label, value }))),
        )
        .addIntegerOption((option) => option.setName('value').setDescription('New value').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('action')
        .setDescription('Choose what happens when a rule matches')
        .addStringOption((option) =>
          option
            .setName('rule')
            .setDescription('Which rule')
            .setRequired(true)
            .addChoices(...Object.keys(ACTIONS).map((value) => ({ name: value, value }))),
        )
        .addStringOption((option) =>
          option
            .setName('action')
            .setDescription('What to do')
            .setRequired(true)
            .addChoices(
              { name: 'Delete only', value: 'delete' },
              { name: 'Warn the member', value: 'warn' },
              { name: 'Timeout the member', value: 'timeout' },
              { name: 'Kick the member', value: 'kick' },
              { name: 'Ban the member', value: 'ban' },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('words')
        .setDescription('Manage the blocked word list')
        .addStringOption((option) =>
          option
            .setName('action')
            .setDescription('add, remove or list')
            .setRequired(true)
            .addChoices({ name: 'Add a word', value: 'add' }, { name: 'Remove a word', value: 'remove' }, { name: 'List words', value: 'list' }),
        )
        .addStringOption((option) => option.setName('word').setDescription('The word').setMaxLength(32)),
    )
    .addSubcommand((sub) => sub.setName('reset').setDescription('Reset all settings for this server')),

  async execute(interaction) {
    if (!(await ensurePermissions(interaction, { user: [PermissionFlagsBits.ManageGuild] }))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();

    if (group === 'words') {
      const action = interaction.options.getString('action', true);
      const word = interaction.options.getString('word');
      const list = settings.automod.words.list;

      if (action === 'list') {
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.info)
              .setTitle('Blocked words')
              .setDescription(
                list.length > 0 ? list.map((item) => `\`${item}\``).join(' ') : 'The list is empty.',
              )
              .setFooter({ text: `${list.length} word(s) · changes apply at once` }),
          ],
        });
      }

      if (!word || word.trim().length < 2) return ok(interaction, 'Give a word with at least 2 characters.');
      const normalized = word.trim().toLowerCase();

      if (action === 'add') {
        if (list.includes(normalized)) return ok(interaction, `\`${normalized}\` is already blocked.`);
        if (list.length >= 200) return ok(interaction, 'The list is full (200 words). Remove one first.');
        list.push(normalized);
        store.save();
        return ok(interaction, `Added \`${normalized}\`. The list now has ${fmt(list.length)} word(s).`);
      }

      const index = list.indexOf(normalized);
      if (index === -1) return ok(interaction, `\`${normalized}\` is not on the list.`);
      list.splice(index, 1);
      store.save();
      return ok(interaction, `Removed \`${normalized}\`. The list now has ${fmt(list.length)} word(s).`);
    }

    if (sub === 'view') {
      return interaction.editReply({ embeds: [buildConfigEmbed(guild, settings)] });
    }

    if (sub === 'toggle') {
      const module = interaction.options.getString('module', true);
      const enabled = interaction.options.getBoolean('enabled', true);
      const target = TOGGLES[module];
      setByPath(settings, target.path, enabled);
      store.save();
      return ok(interaction, `${target.label}: **${enabled ? 'on' : 'off'}**.`);
    }

    if (sub === 'channel') {
      const targetKey = interaction.options.getString('target', true);
      const channel = interaction.options.getChannel('channel', true);
      const target = CHANNEL_TARGETS[targetKey];
      setByPath(settings, target.path, channel.id);
      store.save();
      return ok(interaction, `${target.label}: <#${channel.id}>.`);
    }

    if (sub === 'limit') {
      const name = interaction.options.getString('name', true);
      const value = interaction.options.getInteger('value', true);
      const limit = LIMITS[name];
      if (value < limit.min || value > limit.max) {
        return ok(interaction, `\`${limit.label}\` must be between ${limit.min} and ${limit.max}.`);
      }
      setByPath(settings, limit.path, value);
      store.save();
      return ok(interaction, `${limit.label}: **${fmt(value)}**.`);
    }

    if (sub === 'action') {
      const rule = interaction.options.getString('rule', true);
      const action = interaction.options.getString('action', true);
      const target = ACTIONS[rule];
      if (!target) return ok(interaction, 'Unknown rule.');
      setByPath(settings, [...target, 'action'], action);
      store.save();
      const note = action === 'timeout' ? ` Timeout length: ${settings.automod.spam.timeoutMinutes} minutes.` : '';
      return ok(interaction, `Rule **${rule}** now uses **${action}**.${note}`);
    }

    if (sub === 'reset') {
      store.reset(guild.id);
      return ok(interaction, 'All settings for this server are back to the defaults. Warnings were kept.');
    }

    return ok(interaction, 'Unknown subcommand.');
  },
};
