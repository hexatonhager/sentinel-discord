import { ChannelType, Events, PermissionFlagsBits } from 'discord.js';
import { store } from '../store.js';
import { log } from '../logger.js';
import { health } from '../health.js';
import { renderTemplate } from './util.js';

const logger = log.child('tempvoice');

export function tempRoomName(template, member) {
  const name = renderTemplate(template || "{user}'s room", {
    user: member.user.username,
    username: member.user.username,
    displayname: member.displayName,
  }).trim();
  return (name || 'Temporary room').slice(0, 100);
}

async function cleanupRoom(guild, channelId) {
  if (!store.tempRoom(channelId)) return;
  const channel = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
  if (!channel) {
    store.removeTempRoom(channelId);
    return;
  }
  if (channel.type !== ChannelType.GuildVoice) return;
  if (channel.members.size > 0) return;
  await channel.delete('Temporary voice room is empty').catch((error) => {
    logger.debug(`Could not delete temporary room ${channel.name}: ${error.message}`);
  });
  store.removeTempRoom(channelId);
}

async function onVoiceStateUpdate(oldState, newState) {
  const member = newState.member ?? oldState.member;
  const guild = newState.guild ?? oldState.guild;
  if (!member || member.user.bot || !guild) return;

  const settings = store.settings(guild.id);
  const triggerId = settings.tempVoice.channelId;

  if (newState.channelId && triggerId && newState.channelId === triggerId) {
    const existing = store.tempRoomForOwner(guild.id, member.id);
    if (existing) {
      const ownRoom = guild.channels.cache.get(existing.channelId) ?? (await guild.channels.fetch(existing.channelId).catch(() => null));
      if (ownRoom && ownRoom.type === ChannelType.GuildVoice) {
        await member.voice.setChannel(ownRoom, 'Returning to own temporary room').catch((error) => {
          logger.warn(`Could not move ${member.user.tag} back: ${error.message}`);
        });
        return;
      }
      store.removeTempRoom(existing.channelId);
    }

    const me = guild.members.me;
    const trigger = newState.channel;
    if (!me || !guild.members.me.permissions.has([PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers])) {
      logger.warn(`Temporary voice needs Manage Channels and Move Members in ${guild.name}.`);
      return;
    }

    try {
      const channel = await guild.channels.create({
        name: tempRoomName(settings.tempVoice.nameTemplate, member),
        type: ChannelType.GuildVoice,
        parent: trigger.parentId,
        reason: `Temporary voice room for ${member.user.tag}`,
      });
      store.addTempRoom(channel.id, guild.id, member.id);
      await member.voice.setChannel(channel, 'Joined the temporary room trigger').catch(async (error) => {
        logger.warn(`Could not move ${member.user.tag}: ${error.message}`);
        const fresh = guild.channels.cache.get(channel.id) ?? null;
        if (fresh && fresh.members.size === 0) {
          await fresh.delete('Could not move member').catch(() => {});
          store.removeTempRoom(channel.id);
        }
      });
    } catch (error) {
      health.recordError();
      logger.warn(`Could not create a temporary room in ${guild.name}: ${error.message}`);
    }
    return;
  }

  if (oldState.channelId && newState.channelId !== oldState.channelId) {
    const room = store.tempRoom(oldState.channelId);
    if (!room || room.guildId !== guild.id) return;
    const timer = setTimeout(() => {
      cleanupRoom(guild, oldState.channelId).catch((error) => {
        logger.debug(`Temporary room cleanup failed: ${error.message}`);
      });
    }, 750);
    timer.unref?.();
  }
}

export async function sweepTempRooms(client) {
  for (const [channelId, room] of Object.entries(store.tempRooms())) {
    const guild = client.guilds.cache.get(room.guildId);
    if (!guild) {
      store.removeTempRoom(channelId);
      continue;
    }
    const channel = guild.channels.cache.get(channelId);
    if (!channel || channel.type !== ChannelType.GuildVoice) {
      store.removeTempRoom(channelId);
      continue;
    }
    if (channel.members.size === 0) await cleanupRoom(guild, channelId);
  }
}

export function setupTempVoice(client) {
  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    onVoiceStateUpdate(oldState, newState).catch((error) => {
      health.recordError();
      logger.warn(`Voice state handler failed: ${error.stack ?? error.message}`);
    });
  });

  client.on(Events.ChannelDelete, (channel) => {
    if (store.tempRoom(channel.id)) store.removeTempRoom(channel.id);
  });
}
