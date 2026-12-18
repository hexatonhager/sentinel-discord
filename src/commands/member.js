import { randomInt } from 'node:crypto';
import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { store } from '../store.js';
import { COLORS } from '../theme.js';
import { fmt, truncate } from '../format.js';
import { parseDice, parseDuration } from '../features/util.js';
import { createPoll, pollComponents, pollEmbed } from '../features/polls.js';

const EIGHT_BALL_ANSWERS = [
  'Yes.',
  'No.',
  'Ask again later.',
  'It is certain.',
  'Very doubtful.',
  'Without a doubt.',
  'Most likely.',
  'Better not tell you now.',
  'Outlook good.',
  'My sources say no.',
];

const MEMBER_COMMAND_LINES = [
  '`/help` — Show this list.',
  '`/ping` — Check the bot speed.',
  '`/serverinfo` — Show server details.',
  '`/userinfo [user]` — Show member details.',
  '`/avatar [user]` — Show a profile picture.',
  '`/poll` — Make a poll with buttons.',
  '`/remindme` — Get a reminder.',
  '`/suggest` — Post an idea in the suggestions channel.',
  '`/roll` — Roll dice like `1d20` or `2d6`.',
  '`/coinflip` — Flip a coin.',
  '`/eightball` — Ask the magic 8-ball.',
  '`/music play` — Play a song in your voice channel. Also `pause`, `resume`, `skip`, `queue`, `volume`, `stop`, `leave`.',
];

const helpCommand = {
  data: new SlashCommandBuilder().setName('help').setDescription('Show the commands every member can use'),
  async execute(interaction) {
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.info)
          .setTitle('Member commands')
          .setDescription(MEMBER_COMMAND_LINES.join('\n'))
          .setFooter({ text: 'Join a voice channel before using /music play.' }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};

const pingCommand = {
  data: new SlashCommandBuilder().setName('ping').setDescription('Check the bot speed'),
  async execute(interaction) {
    const roundTrip = Date.now() - interaction.createdTimestamp;
    return interaction.reply({
      content: `Pong! Round trip: **${roundTrip} ms** · Discord ping: **${Math.round(interaction.client.ws.ping)} ms**`,
      flags: MessageFlags.Ephemeral,
    });
  },
};

const serverInfoCommand = {
  data: new SlashCommandBuilder().setName('serverinfo').setDescription('Show details about this server'),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const guild = interaction.guild;
    const owner = await guild.fetchOwner().catch(() => null);
    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.info)
          .setTitle(guild.name)
          .setThumbnail(guild.iconURL({ size: 256 }) ?? null)
          .addFields(
            { name: 'Owner', value: owner ? `${owner.user.tag}` : `<@${guild.ownerId}>`, inline: true },
            { name: 'Members', value: fmt(guild.memberCount), inline: true },
            { name: 'Created', value: `<t:${Math.floor(guild.createdTimestamp / 1_000)}:D>`, inline: true },
            { name: 'Channels', value: fmt(guild.channels.cache.size), inline: true },
            { name: 'Roles', value: fmt(guild.roles.cache.size), inline: true },
            { name: 'Boosts', value: `${fmt(guild.premiumSubscriptionCount ?? 0)} (tier ${guild.premiumTier ?? 0})`, inline: true },
          )
          .setFooter({ text: `Server ID ${guild.id}` }),
      ],
    });
  },
};

const userInfoCommand = {
  data: new SlashCommandBuilder()
    .setName('userinfo')
    .setDescription('Show details about a member')
    .addUserOption((option) => option.setName('user').setDescription('Member to look at (default: you)')),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const target = interaction.options.getUser('user') ?? interaction.user;
    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    const fields = [
      { name: 'Username', value: target.username, inline: true },
      { name: 'Display name', value: member?.displayName ?? target.displayName, inline: true },
      { name: 'User ID', value: target.id, inline: true },
      { name: 'Account created', value: `<t:${Math.floor(target.createdTimestamp / 1_000)}:R>`, inline: true },
    ];
    if (member) {
      fields.push(
        {
          name: 'Joined server',
          value: member.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1_000)}:R>` : 'Unknown',
          inline: true,
        },
        {
          name: 'Top role',
          value: member.roles.highest.id === interaction.guild.id ? 'None' : `${member.roles.highest}`,
          inline: true,
        },
        { name: 'Roles', value: String(Math.max(0, member.roles.cache.size - 1)), inline: true },
      );
    }
    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.info)
          .setTitle(`Member info — ${target.tag}`)
          .setThumbnail(target.displayAvatarURL({ size: 256 }))
          .addFields(fields),
      ],
    });
  },
};

const avatarCommand = {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('Show a profile picture')
    .addUserOption((option) => option.setName('user').setDescription('Member to look at (default: you)')),
  async execute(interaction) {
    const target = interaction.options.getUser('user') ?? interaction.user;
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.info)
          .setTitle(`${target.tag}'s avatar`)
          .setImage(target.displayAvatarURL({ size: 1_024 }))
          .setDescription(`[Open full size](${target.displayAvatarURL({ size: 1_024 })})`),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};

const pollCommand = {
  data: new SlashCommandBuilder()
    .setName('poll')
    .setDescription('Make a poll with buttons')
    .addStringOption((option) =>
      option.setName('question').setDescription('What do you want to ask?').setRequired(true).setMaxLength(200),
    )
    .addStringOption((option) =>
      option.setName('option1').setDescription('First choice').setRequired(true).setMaxLength(80),
    )
    .addStringOption((option) =>
      option.setName('option2').setDescription('Second choice').setRequired(true).setMaxLength(80),
    )
    .addStringOption((option) => option.setName('option3').setDescription('More choices').setMaxLength(80))
    .addStringOption((option) => option.setName('option4').setDescription('More choices').setMaxLength(80))
    .addStringOption((option) => option.setName('option5').setDescription('More choices').setMaxLength(80)),
  async execute(interaction) {
    const question = interaction.options.getString('question', true).trim();
    const labels = [];
    for (let index = 1; index <= 5; index += 1) {
      const value = interaction.options.getString(`option${index}`);
      if (value && value.trim()) labels.push(value.trim());
    }
    const poll = createPoll(question, labels);
    return interaction.reply({ embeds: [pollEmbed(poll)], components: [pollComponents(poll)] });
  },
};

const remindCommand = {
  data: new SlashCommandBuilder()
    .setName('remindme')
    .setDescription('Get a reminder later')
    .addStringOption((option) =>
      option.setName('time').setDescription('Like 10m, 2h or 1d (maximum 7 days)').setRequired(true).setMaxLength(20),
    )
    .addStringOption((option) =>
      option.setName('reason').setDescription('What to remind you about').setRequired(true).setMaxLength(200),
    ),
  async execute(interaction) {
    const raw = interaction.options.getString('time', true);
    const ms = parseDuration(raw);
    if (!ms || ms > 7 * 86_400_000) {
      return interaction.reply({
        content: 'Use a time like `10m`, `2h` or `1d`. The maximum is 7 days.',
        flags: MessageFlags.Ephemeral,
      });
    }
    const reason = interaction.options.getString('reason', true).trim();
    const when = Math.floor((Date.now() + ms) / 1_000);
    const userId = interaction.user.id;
    const channelId = interaction.channelId;
    const client = interaction.client;
    const timer = setTimeout(async () => {
      const channel =
        client.channels.cache.get(channelId) ?? (await client.channels.fetch(channelId).catch(() => null));
      if (channel?.isTextBased()) {
        await channel
          .send({
            content: `<@${userId}> Reminder: **${truncate(reason, 1_000)}**`,
            allowedMentions: { users: [userId] },
          })
          .catch(() => {});
      }
    }, ms);
    timer.unref?.();
    return interaction.reply({
      content: `I will remind you <t:${when}:R> about: **${truncate(reason, 200)}**`,
      flags: MessageFlags.Ephemeral,
    });
  },
};

const suggestCommand = {
  data: new SlashCommandBuilder()
    .setName('suggest')
    .setDescription('Post an idea in the suggestions channel')
    .addStringOption((option) =>
      option.setName('idea').setDescription('Your idea').setRequired(true).setMinLength(5).setMaxLength(500),
    ),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    let channel = settings.suggestionsChannelId
      ? guild.channels.cache.get(settings.suggestionsChannelId) ??
        (await guild.channels.fetch(settings.suggestionsChannelId).catch(() => null))
      : null;
    if (!channel) {
      channel = guild.channels.cache.find(
        (item) => item.name.toLowerCase() === 'suggestions' && item.isTextBased(),
      ) ?? null;
    }
    if (!channel || !channel.isTextBased()) {
      return interaction.editReply('I could not find a suggestions channel. Ask an admin to make one first.');
    }
    const idea = interaction.options.getString('idea', true).trim();
    const message = await channel
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.info)
            .setTitle('New suggestion')
            .setDescription(truncate(idea, 4_000))
            .setAuthor({
              name: interaction.user.tag,
              iconURL: interaction.user.displayAvatarURL({ size: 128 }),
            })
            .setFooter({ text: 'Vote with 👍 or 👎' }),
        ],
      })
      .catch(() => null);
    if (!message) return interaction.editReply(`I could not post in ${channel}. Check my permissions there.`);
    await message.react('👍').catch(() => {});
    await message.react('👎').catch(() => {});
    return interaction.editReply(`Suggestion posted in <#${channel.id}>: ${message.url}`);
  },
};

const rollCommand = {
  data: new SlashCommandBuilder()
    .setName('roll')
    .setDescription('Roll dice')
    .addStringOption((option) =>
      option.setName('dice').setDescription('Like 1d20 or 2d6 (default: 1d20)').setMaxLength(12),
    ),
  async execute(interaction) {
    const parsed = parseDice(interaction.options.getString('dice') ?? '1d20');
    if (!parsed) {
      return interaction.reply({
        content: 'Use dice like `1d20` or `2d6`. Use 1 to 10 dice with 2 to 100 sides.',
        flags: MessageFlags.Ephemeral,
      });
    }
    const rolls = Array.from({ length: parsed.count }, () => randomInt(1, parsed.sides + 1));
    const total = rolls.reduce((sum, value) => sum + value, 0);
    const detail = parsed.count === 1 ? '' : ` (${rolls.join(', ')})`;
    return interaction.reply(`🎲 **${parsed.count}d${parsed.sides}**: **${total}**${detail}`);
  },
};

const coinflipCommand = {
  data: new SlashCommandBuilder().setName('coinflip').setDescription('Flip a coin'),
  async execute(interaction) {
    const result = randomInt(0, 2) === 0 ? 'Heads' : 'Tails';
    return interaction.reply(`🪙 The coin landed on **${result}**.`);
  },
};

const eightballCommand = {
  data: new SlashCommandBuilder()
    .setName('eightball')
    .setDescription('Ask the magic 8-ball a question')
    .addStringOption((option) =>
      option.setName('question').setDescription('Your question').setRequired(true).setMaxLength(200),
    ),
  async execute(interaction) {
    const question = interaction.options.getString('question', true).trim();
    const answer = EIGHT_BALL_ANSWERS[randomInt(0, EIGHT_BALL_ANSWERS.length)];
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.info)
          .setTitle('🎱 Magic 8-ball')
          .addFields({ name: 'Question', value: truncate(question, 1_024) }, { name: 'Answer', value: answer }),
      ],
    });
  },
};

export const memberCommands = [
  helpCommand,
  pingCommand,
  serverInfoCommand,
  userInfoCommand,
  avatarCommand,
  pollCommand,
  remindCommand,
  suggestCommand,
  rollCommand,
  coinflipCommand,
  eightballCommand,
];
