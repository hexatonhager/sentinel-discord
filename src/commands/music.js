import { SlashCommandBuilder } from 'discord.js';
import { executeMusic } from '../features/music.js';

export const musicCommand = {
  data: new SlashCommandBuilder()
    .setName('music')
    .setDescription('Play music in your voice channel')
    .addSubcommand((sub) =>
      sub
        .setName('play')
        .setDescription('Play a song or add it to the queue')
        .addStringOption((option) =>
          option
            .setName('query')
            .setDescription('Song name, SoundCloud link or direct audio link')
            .setRequired(true)
            .setMaxLength(300),
        ),
    )
    .addSubcommand((sub) => sub.setName('pause').setDescription('Pause the music'))
    .addSubcommand((sub) => sub.setName('resume').setDescription('Resume the music'))
    .addSubcommand((sub) => sub.setName('skip').setDescription('Skip to the next song'))
    .addSubcommand((sub) => sub.setName('queue').setDescription('Show what is playing and what is next'))
    .addSubcommand((sub) =>
      sub
        .setName('volume')
        .setDescription('Change the music volume')
        .addIntegerOption((option) =>
          option.setName('level').setDescription('Volume from 1 to 100').setRequired(true).setMinValue(1).setMaxValue(100),
        ),
    )
    .addSubcommand((sub) => sub.setName('stop').setDescription('Stop the music and clear the queue'))
    .addSubcommand((sub) => sub.setName('leave').setDescription('Leave the voice channel')),

  async execute(interaction) {
    await executeMusic(interaction);
  },
};
