import { statsCommand } from './stats.js';
import { configCommand } from './config.js';
import { moderationCommands } from './moderation.js';
import { buildCommand } from './build.js';
import { welcomeCommand } from './welcome.js';
import { autoroleCommand } from './autorole.js';
import { autoresponderCommand } from './autoresponder.js';
import { rolemenuCommand } from './rolemenu.js';
import { tempvoiceCommand } from './tempvoice.js';
import { faceliftCommand } from './facelift.js';
import { memberCommands } from './member.js';
import { musicCommand } from './music.js';

export const commandList = [
  statsCommand,
  configCommand,
  ...moderationCommands,
  buildCommand,
  welcomeCommand,
  autoroleCommand,
  autoresponderCommand,
  rolemenuCommand,
  tempvoiceCommand,
  faceliftCommand,
  ...memberCommands,
  musicCommand,
];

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
