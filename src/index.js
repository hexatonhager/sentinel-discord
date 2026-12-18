import { ActivityType, Client, Events, MessageFlags } from 'discord.js';
import { assertConfig, config } from './config.js';
import { buildIntents } from './intents.js';
import { log } from './logger.js';
import { store } from './store.js';
import { health } from './health.js';
import { setupAutomod } from './automod/index.js';
import { setupFeatures } from './features/index.js';
import { commandMap } from './commands/index.js';
import { startHealthServer } from './http.js';
import { startStatChannels, stopStatChannels } from './stats.js';
import { startWebServer } from './web/server.js';

assertConfig();
await store.load();

health.start();

const client = new Client({
  intents: buildIntents(),
  allowedMentions: { parse: ['users'], repliedUser: false },
});

let healthServer = null;
let webServer = null;

client.once(Events.ClientReady, (readyClient) => {
  log.info(`Logged in as ${readyClient.user.tag} (${readyClient.user.id}).`);
  log.info(`Serving ${readyClient.guilds.cache.size} guild(s) and ${readyClient.users.cache.size} cached user(s).`);
  readyClient.user.setPresence({
    activities: [{ name: 'server health', type: ActivityType.Watching }],
    status: 'online',
  });
  startStatChannels(readyClient);
  healthServer = startHealthServer(readyClient);
  webServer = startWebServer(readyClient);
});

client.on(Events.GuildCreate, (guild) => {
  log.info(`Added to guild ${guild.name} (${guild.id}).`);
  store.settings(guild.id);
  store.save();
});

client.on(Events.GuildDelete, (guild) => {
  log.info(`Removed from guild ${guild.name ?? guild.id}.`);
});

client.on(Events.InteractionCreate, (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const command = commandMap.get(interaction.commandName);
  if (!command) return;
  health.record('commands');

  command.execute(interaction).catch(async (error) => {
    health.recordError(error?.message ?? String(error));
    log.error(`/${interaction.commandName} failed: ${error.stack ?? error.message}`);
    const payload = { content: 'That command failed. The error was logged.', flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  });
});

setupAutomod(client);
setupFeatures(client);

process.on('unhandledRejection', (reason) => {
  health.recordError(reason?.message ?? String(reason));
  log.error(`Unhandled rejection: ${reason?.stack ?? reason}`);
});

process.on('uncaughtException', (error) => {
  health.recordError(error?.message ?? String(error));
  log.error(`Uncaught exception: ${error.stack ?? error.message}`);
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info(`${signal} received. Shutting down.`);
  stopStatChannels();
  health.stop();
  healthServer?.close();
  webServer?.close();
  await store.flush();
  await client.destroy().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

try {
  await client.login(config.token);
} catch (error) {
  health.recordError(error.message);
  log.error(`Login failed: ${error.message}`);
  if (String(error.message).toLowerCase().includes('disallowed intents')) {
    log.error('Enable "SERVER MEMBERS INTENT" and "MESSAGE CONTENT INTENT" in the Discord Developer Portal.');
  }
  process.exit(1);
}
