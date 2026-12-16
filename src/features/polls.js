import { randomUUID } from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { COLORS } from '../theme.js';
import { truncate } from '../format.js';

const polls = new Map();

export function createPoll(question, labels) {
  const id = randomUUID().replace(/-/g, '').slice(0, 16);
  const poll = {
    id,
    question,
    options: labels.map((label) => ({ label, votes: new Set() })),
  };
  polls.set(id, poll);
  return poll;
}

export function getPoll(id) {
  return polls.get(id) ?? null;
}

export function votePoll(poll, userId, index) {
  const option = poll.options[index];
  if (!option) return null;
  if (option.votes.has(userId)) {
    option.votes.delete(userId);
    return 'removed';
  }
  for (const item of poll.options) item.votes.delete(userId);
  option.votes.add(userId);
  return 'added';
}

export function pollEmbed(poll) {
  const total = poll.options.reduce((sum, option) => sum + option.votes.size, 0);
  const lines = poll.options.map(
    (option, index) => `**${index + 1}.** ${option.label} — **${option.votes.size}** vote${option.votes.size === 1 ? '' : 's'}`,
  );
  return new EmbedBuilder()
    .setColor(COLORS.info)
    .setTitle(truncate(poll.question, 256))
    .setDescription(lines.join('\n'))
    .setFooter({
      text: `${total} vote${total === 1 ? '' : 's'} · Click a button to vote or remove your vote.`,
    });
}

export function pollComponents(poll) {
  const row = new ActionRowBuilder();
  poll.options.forEach((option, index) => {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`poll:${poll.id}:${index}`)
        .setLabel(truncate(option.label, 80))
        .setStyle(ButtonStyle.Primary),
    );
  });
  return row;
}

export async function handlePollButton(interaction) {
  const [prefix, pollId, rawIndex] = interaction.customId.split(':');
  if (prefix !== 'poll') return false;
  const poll = getPoll(pollId);
  if (!poll) {
    await interaction.reply({ content: 'This poll is no longer active.', flags: MessageFlags.Ephemeral });
    return true;
  }
  const index = Number.parseInt(rawIndex, 10);
  const result = votePoll(poll, interaction.user.id, index);
  if (!result) {
    await interaction.reply({ content: 'That poll option is gone.', flags: MessageFlags.Ephemeral });
    return true;
  }
  await interaction.update({ embeds: [pollEmbed(poll)] });
  return true;
}
