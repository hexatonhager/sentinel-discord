/**
 * Post-install check. It logs in with the same token and intents as the bot,
 * then asks Discord for the bot permissions in each server. Every failure
 * prints a fix in plain words. No secret is printed.
 *
 *   npm run verify
 */
import { Client, Events, PermissionFlagsBits, REST, Routes } from 'discord.js';
import { assertConfig, config } from '../src/config.js';
import { buildIntents } from '../src/intents.js';
import { commandData } from '../src/commands/index.js';

const REQUIRED_PERMISSIONS = [
  ['View Channels', PermissionFlagsBits.ViewChannel],
  ['Send Messages', PermissionFlagsBits.SendMessages],
  ['Embed Links', PermissionFlagsBits.EmbedLinks],
  ['Manage Messages', PermissionFlagsBits.ManageMessages],
  ['Read Message History', PermissionFlagsBits.ReadMessageHistory],
  ['Kick Members', PermissionFlagsBits.KickMembers],
  ['Ban Members', PermissionFlagsBits.BanMembers],
  ['Moderate Members', PermissionFlagsBits.ModerateMembers],
  ['Manage Channels', PermissionFlagsBits.ManageChannels],
  ['Manage Roles', PermissionFlagsBits.ManageRoles],
  ['Move Members', PermissionFlagsBits.MoveMembers],
  ['Connect', PermissionFlagsBits.Connect],
  ['Speak', PermissionFlagsBits.Speak],
];

const INVITE_URL = `https://discord.com/api/oauth2/authorize?client_id=${config.clientId}&permissions=1099800079382&scope=bot%20applications.commands`;

let failed = false;

function ok(text) {
  console.log(`OK    ${text}`);
}

function warn(text) {
  console.log(`WARN  ${text}`);
}

function fail(text) {
  console.error(`FAIL  ${text}`);
  failed = true;
  process.exitCode = 1;
}

function step(text) {
  console.log(`\n==> ${text}`);
}

function explainLoginError(error) {
  const message = String(error?.message ?? error);
  const lower = message.toLowerCase();
  fail(`Login failed: ${message}`);
  if (lower.includes('token') || lower.includes('401')) {
    console.error('      The bot token is wrong or it was reset.');
    console.error('      Open the Discord Developer Portal -> your app -> Bot -> Reset Token.');
    console.error('      Put the new value in DISCORD_TOKEN in .env, then restart the bot.');
  } else if (lower.includes('disallowed intent')) {
    console.error('      The token works, but Discord blocked the required intents.');
    console.error('      Open the Discord Developer Portal -> your app -> Bot -> Privileged Gateway Intents.');
    console.error('      Turn on SERVER MEMBERS INTENT and MESSAGE CONTENT INTENT, then restart the bot.');
  } else if (lower.includes('enotfound') || lower.includes('econnrefused') || lower.includes('etimedout')) {
    console.error('      The server cannot reach discord.com. Check its DNS and network.');
  } else {
    console.error('      Check the token, the intents and the network, then run this check again.');
  }
}

async function checkCommands() {
  try {
    const rest = new REST({ version: '10' }).setToken(config.token);
    const route = config.devGuildId
      ? Routes.applicationGuildCommands(config.clientId, config.devGuildId)
      : Routes.applicationCommands(config.clientId);
    const commands = await rest.get(route);
    const expected = commandData().length;
    if (commands.length >= expected) {
      ok(`${commands.length} slash commands are registered${config.devGuildId ? ` in server ${config.devGuildId}` : ' globally'}.`);
    } else {
      warn(`Only ${commands.length} of ${expected} slash commands are registered.`);
      console.log('      Run: node scripts/register-commands.js');
    }
  } catch (error) {
    warn(`Could not read the slash commands: ${error.message}`);
    console.log('      Run: node scripts/register-commands.js');
  }
}

async function main() {
  console.log('Sentinel install check');
  console.log('======================');

  try {
    assertConfig();
  } catch (error) {
    console.error(`FAIL  ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const client = new Client({ intents: buildIntents() });
  const timeout = setTimeout(() => {
    console.error('FAIL  Discord did not answer in 30 seconds. Check the server network, then try again.');
    process.exit(1);
  }, 30_000);

  client.on(Events.Error, (error) => warn(`Gateway error: ${error.message}`));

  step('Token and intents');
  try {
    await client.login(config.token);
  } catch (error) {
    clearTimeout(timeout);
    explainLoginError(error);
    return;
  }
  clearTimeout(timeout);

  ok(`Logged in as ${client.user.tag} (${client.user.id}).`);
  ok('The token works. Discord accepted the Server Members and Message Content intents.');

  await checkCommands();

  step('Servers');
  const guilds = [...client.guilds.cache.values()].sort((a, b) => a.name.localeCompare(b.name));

  if (guilds.length === 0) {
    warn('The bot is not in a server yet, so there are no permissions to check.');
    console.log('      Add it with this link, then run the check again:');
    console.log(`      ${INVITE_URL}`);
  }

  for (const guild of guilds) {
    console.log(`\n${guild.name} (${guild.id})`);
    try {
      const me = guild.members.me ?? (await guild.members.fetch(client.user.id));
      const missing = REQUIRED_PERMISSIONS.filter(([, bit]) => !me.permissions.has(bit));

      if (missing.length === 0) {
        ok('All required permissions are present.');
      } else {
        fail(`Missing permissions: ${missing.map(([name]) => name).join(', ')}.`);
        console.log('      Server Settings -> Roles -> Sentinel -> turn on these permissions.');
      }

      if (me.roles.highest.position === 0) {
        warn('The Sentinel role is at the bottom of the role list.');
        console.log('      Move the Sentinel role above the roles it must moderate.');
      }
    } catch (error) {
      fail(`Could not read this server: ${error.message}`);
      console.log('      Check that the bot was invited with the bot scope, then try again.');
    }
  }

  await client.destroy();

  if (failed) {
    console.error('\nThe check found problems. Fix the FAIL lines above, then run: npm run verify');
    process.exitCode = 1;
    return;
  }

  console.log('\nAll checks passed. The bot can log in and has the permissions it needs.');
}

await main();
