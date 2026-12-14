import { statsCommand } from './stats.js';
import { configCommand } from './config.js';
import { moderationCommands } from './moderation.js';

export const commandList = [statsCommand, configCommand, ...moderationCommands];

const seen = new Set();
for (const command of commandList) {
  const name = command.data.name;
  if (seen.has(name)) throw new Error(`Duplicate command name: ${name}`);
  seen.add(name);
}

export const commandMap = new Map(commandList.map((command) => [command.data.name, command]));

export function commandData() {
  return commandList.map((command) => command.data.toJSON());
}
