import { REST, Routes } from 'discord.js';
import { assertConfig, config } from '../src/config.js';
import { commandData } from '../src/commands/index.js';
import { log } from '../src/logger.js';

assertConfig();

const body = commandData();
const rest = new REST({ version: '10' }).setToken(config.token);

if (process.argv.includes('--clear')) {
  if (config.devGuildId) {
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.devGuildId), { body: [] });
    log.info(`Cleared commands in guild ${config.devGuildId}.`);
  } else {
    await rest.put(Routes.applicationCommands(config.clientId), { body: [] });
    log.info('Cleared global commands.');
  }
} else if (config.devGuildId) {
  await rest.put(Routes.applicationGuildCommands(config.clientId, config.devGuildId), { body });
  log.info(`Registered ${body.length} commands in guild ${config.devGuildId} (instant).`);
} else {
  await rest.put(Routes.applicationCommands(config.clientId), { body });
  log.info(`Registered ${body.length} global commands. Discord can take up to one hour to show them.`);
}

log.info(`Commands: ${body.map((command) => `/${command.name}`).join(', ')}`);
