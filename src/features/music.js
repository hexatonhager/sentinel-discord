import { execFile } from 'node:child_process';
import {
  AudioPlayerStatus,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
} from '@discordjs/voice';
import { EmbedBuilder, Events, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { COLORS } from '../theme.js';
import { health } from '../health.js';
import { log } from '../logger.js';
import { truncate } from '../format.js';
import { formatDuration, isDirectAudioUrl } from './util.js';

const logger = log.child('music');
const states = new Map();

function userError(message) {
  const error = new Error(message);
  error.userMessage = message;
  return error;
}

function runYtDlp(args) {
  return new Promise((resolve, reject) => {
    execFile(
      'yt-dlp',
      ['--no-playlist', '--no-warnings', ...args],
      { timeout: 45_000, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          error.stderr = stderr;
          reject(error);
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

function friendlyYtError(error) {
  const text = `${error?.stderr ?? ''}\n${error?.message ?? ''}`;
  if (/Sign in to confirm|not a bot|youtube\.com|youtu\.be/i.test(text)) {
    return 'YouTube blocks this server. Type a song name to search SoundCloud, or paste a SoundCloud link or direct audio link.';
  }
  if (/No results|Unsupported URL|Unable to extract|404/i.test(text)) {
    return 'I could not find that song. Try another name, or paste a SoundCloud link or direct audio link.';
  }
  return 'I could not load that song. Try another name or direct audio link.';
}

function isUrl(text) {
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function resolveTrack(query, requesterId) {
  const text = String(query ?? '').trim();
  if (!text) throw userError('Write a song name or link.');

  if (isDirectAudioUrl(text)) {
    let name = 'Audio link';
    try {
      const url = new URL(text);
      name = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || url.hostname);
    } catch {
      /* Keep the fallback name. */
    }
    return {
      title: truncate(name, 100),
      duration: null,
      uploader: '',
      webpageUrl: text,
      streamUrl: text,
      direct: true,
      requesterId,
    };
  }

  const target = isUrl(text) ? text : `scsearch1:${text}`;
  let stdout;
  try {
    ({ stdout } = await runYtDlp(['--skip-download', '--dump-single-json', '-f', 'bestaudio', target]));
  } catch (error) {
    throw userError(friendlyYtError(error));
  }

  let data;
  try {
    data = JSON.parse(stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) ?? '');
  } catch {
    throw userError('I could not read that result. Try another name or link.');
  }
  const entry = data.entries?.find((item) => item && (item.webpage_url || item.url)) ?? data;
  const webpageUrl =
    entry.webpage_url ?? entry.original_url ?? (typeof entry.url === 'string' && entry.url.startsWith('http') ? entry.url : null);
  if (!webpageUrl) throw userError('No playable result found. Try another name or link.');

  return {
    title: truncate(entry.title || 'Unknown title', 100),
    duration: Number.isFinite(entry.duration) ? entry.duration : null,
    uploader: entry.uploader || entry.channel || '',
    webpageUrl,
    streamUrl: null,
    direct: false,
    requesterId,
  };
}

async function getStreamUrl(track) {
  if (track.direct) return track.streamUrl;
  if (track.streamUrl) return track.streamUrl;
  const { stdout } = await runYtDlp(['--skip-download', '-f', 'bestaudio/best', '--get-url', track.webpageUrl]);
  const urls = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (urls.length === 0) throw new Error('No audio link found.');
  track.streamUrl = urls[0];
  return urls[0];
}

function cleanupState(guildId) {
  const state = states.get(guildId);
  if (!state) return;
  states.delete(guildId);
  try {
    state.player.stop(true);
  } catch {
    /* already stopped */
  }
  try {
    state.connection.destroy();
  } catch {
    /* already destroyed */
  }
}

async function announce(state, text) {
  if (!state.textChannelId) return;
  const channel =
    state.client.channels.cache.get(state.textChannelId) ??
    (await state.client.channels.fetch(state.textChannelId).catch(() => null));
  if (!channel || !channel.isTextBased()) return;
  await channel.send({ content: truncate(text, 1_900), allowedMentions: { parse: [] } }).catch(() => {});
}

async function playNext(guildId) {
  const state = states.get(guildId);
  if (!state) return;

  if (state.queue.length === 0) {
    const hadTrack = Boolean(state.current);
    state.current = null;
    cleanupState(guildId);
    if (hadTrack) await announce(state, 'Queue finished. Leaving the voice channel.');
    return;
  }

  const track = state.queue.shift();
  state.current = track;
  try {
    const streamUrl = await getStreamUrl(track);
    if (states.get(guildId) !== state) return;
    const resource = createAudioResource(streamUrl, { inputType: StreamType.Arbitrary, inlineVolume: true });
    resource.volume?.setVolume(state.volume);
    state.resource = resource;
    state.player.play(resource);
    const duration = track.duration ? ` (${formatDuration(track.duration)})` : '';
    const uploader = track.uploader ? ` — ${truncate(track.uploader, 50)}` : '';
    const requester = track.requesterId ? ` · <@${track.requesterId}>` : '';
    await announce(state, `Now playing: **${truncate(track.title, 150)}**${duration}${uploader}${requester}`);
  } catch (error) {
    logger.warn(`Could not play ${track.title}: ${error.message}`);
    if (states.get(guildId) !== state) return;
    state.current = null;
    await announce(state, `Could not play **${truncate(track.title, 100)}**. ${friendlyYtError(error)}`);
    await playNext(guildId);
  }
}

async function ensureState(interaction) {
  const guild = interaction.guild;
  const voice = interaction.member.voice?.channel;
  if (!voice) throw userError('Join a voice channel first.');
  const me = guild.members.me;
  const perms = voice.permissionsFor(me);
  if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
    throw userError(`I need View Channel, Connect and Speak in ${voice}.`);
  }

  let state = states.get(guild.id);
  if (state && state.connection.joinConfig.channelId !== voice.id) {
    if (state.current || state.queue.length > 0) {
      throw userError(
        `I am already playing in <#${state.connection.joinConfig.channelId}>. Join that channel or use /music leave first.`,
      );
    }
    cleanupState(guild.id);
    state = null;
  }
  if (state) {
    state.textChannelId = interaction.channelId;
    return state;
  }

  const connection = joinVoiceChannel({
    channelId: voice.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true,
  });
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
  state = {
    guildId: guild.id,
    guild,
    client: interaction.client,
    connection,
    player,
    queue: [],
    current: null,
    resource: null,
    volume: 0.6,
    textChannelId: interaction.channelId,
  };
  states.set(guild.id, state);
  connection.subscribe(player);
  player.on(AudioPlayerStatus.Idle, () => {
    playNext(guild.id).catch((error) => {
      health.recordError();
      logger.warn(`Music next failed: ${error.message}`);
    });
  });
  player.on('error', (error) => {
    health.recordError();
    logger.warn(`Music player error: ${error.message}`);
    playNext(guild.id).catch(() => {});
  });
  connection.on(VoiceConnectionStatus.Disconnected, () => cleanupState(guild.id));
  connection.on(VoiceConnectionStatus.Destroyed, () => cleanupState(guild.id));

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch {
    cleanupState(guild.id);
    throw userError('I could not join that voice channel.');
  }
  return state;
}

export async function executeMusic(interaction) {
  const sub = interaction.options.getSubcommand();
  const guild = interaction.guild;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    if (sub === 'play') {
      const query = interaction.options.getString('query', true).trim();
      const voice = interaction.member.voice?.channel;
      if (!voice) throw userError('Join a voice channel first.');
      const hadState = states.has(guild.id);
      const state = await ensureState(interaction);
      let track;
      try {
        track = await resolveTrack(query, interaction.user.id);
      } catch (error) {
        const current = states.get(guild.id);
        if (!hadState && current && !current.current && current.queue.length === 0) cleanupState(guild.id);
        throw error;
      }
      const starting = !state.current && state.queue.length === 0;
      state.queue.push(track);
      if (starting) {
        void playNext(guild.id);
        return interaction.editReply(`Playing **${truncate(track.title, 150)}**...`);
      }
      return interaction.editReply(
        `Added **${truncate(track.title, 150)}** to the queue (position ${state.queue.length}).`,
      );
    }

    const state = states.get(guild.id);
    if (sub === 'pause') {
      if (!state?.current) throw userError('Nothing is playing.');
      const paused = state.player.pause();
      return interaction.editReply(paused ? `Paused **${truncate(state.current.title, 100)}**.` : 'Nothing is playing.');
    }
    if (sub === 'resume') {
      if (!state?.current) throw userError('Nothing is playing.');
      const resumed = state.player.unpause();
      return interaction.editReply(resumed ? 'Resumed the music.' : 'The music is not paused.');
    }
    if (sub === 'skip') {
      if (!state?.current) throw userError('Nothing is playing.');
      const title = state.current.title;
      state.player.stop(true);
      return interaction.editReply(`Skipped **${truncate(title, 100)}**.`);
    }
    if (sub === 'queue') {
      if (!state?.current) return interaction.editReply('The music queue is empty.');
      const lines = [
        `**Now playing:** ${truncate(state.current.title, 150)}${
          state.current.duration ? ` (${formatDuration(state.current.duration)})` : ''
        }`,
        ...state.queue.slice(0, 10).map((track, index) => `**${index + 1}.** ${truncate(track.title, 150)}`),
      ];
      if (state.queue.length > 10) lines.push(`...and ${state.queue.length - 10} more.`);
      return interaction.editReply({
        embeds: [new EmbedBuilder().setColor(COLORS.info).setTitle('Music queue').setDescription(lines.join('\n'))],
      });
    }
    if (sub === 'volume') {
      if (!state) throw userError('I am not playing music.');
      const level = interaction.options.getInteger('level', true);
      state.volume = level / 100;
      state.resource?.volume?.setVolume(state.volume);
      return interaction.editReply(`Volume set to **${level}%**.`);
    }
    if (sub === 'stop') {
      if (!state) return interaction.editReply('Nothing is playing.');
      cleanupState(guild.id);
      return interaction.editReply('Stopped the music and left the voice channel.');
    }
    if (sub === 'leave') {
      if (!state) return interaction.editReply('I am not in a voice channel.');
      cleanupState(guild.id);
      return interaction.editReply('Left the voice channel.');
    }
  } catch (error) {
    if (!error.userMessage) {
      health.recordError();
      logger.warn(`Music command failed: ${error.stack ?? error.message}`);
    }
    await interaction.editReply(error.userMessage ?? friendlyYtError(error)).catch(() => {});
  }
}

export function setupMusic(client) {
  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    if (oldState.id === client.user.id) return;
    const guild = oldState.guild ?? newState.guild;
    const state = states.get(guild.id);
    if (!state) return;
    const botChannelId = state.connection.joinConfig.channelId;
    if (oldState.channelId !== botChannelId && newState.channelId !== botChannelId) return;
    const channel = guild.channels.cache.get(botChannelId);
    if (!channel || channel.members.filter((member) => !member.user.bot).size > 0) return;
    const timer = setTimeout(() => {
      const current = states.get(guild.id);
      if (!current) return;
      const voiceChannel = guild.channels.cache.get(current.connection.joinConfig.channelId);
      if (voiceChannel && voiceChannel.members.filter((member) => !member.user.bot).size === 0) {
        cleanupState(guild.id);
      }
    }, 1_500);
    timer.unref?.();
  });
}
