import { GatewayIntentBits } from 'discord.js';
import { config } from './config.js';

/**
 * The gateway intents the bot cannot work without. The Presence intent is
 * optional because Discord requires you to enable it in the portal first.
 */
export function buildIntents() {
  const intents = [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
  ];
  if (config.presence) intents.push(GatewayIntentBits.GuildPresences);
  return intents;
}
