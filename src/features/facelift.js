import { randomUUID } from 'node:crypto';
import {
  ActionRowBuilder,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { store } from '../store.js';
import { COLORS } from '../theme.js';
import { log } from '../logger.js';

const logger = log.child('facelift');
const FOOTER = 'Sentinel setup';

export const FACELIFT_PLAN = {
  roles: [
    { name: 'Member', color: 0x5865f2 },
    { name: 'Updates', color: 0xfee75c },
    { name: 'Events', color: 0xeb459e },
    { name: 'Playtests', color: 0x57f287 },
    { name: 'Game Nights', color: 0xe67e22 },
  ],
  categories: [
    {
      key: 'info',
      name: '📢 INFORMATION',
      channels: [
        {
          key: 'welcome',
          name: 'welcome',
          type: 'text',
          readOnly: true,
          topic: 'Welcome! Read #rules and pick your roles in #roles.',
        },
        {
          key: 'announcements',
          name: 'announcements',
          type: 'announcement',
          readOnly: true,
          topic: 'News about the server and the games.',
        },
        { key: 'rules', name: 'rules', type: 'text', readOnly: true, topic: 'Server rules. Be kind and keep it clean.' },
        { key: 'commands', name: 'commands', type: 'text', readOnly: true, topic: 'Commands every member can use.' },
        { key: 'roles', name: 'roles', type: 'text', readOnly: true, topic: 'Pick your roles from the menu.' },
      ],
    },
    {
      key: 'community',
      name: '💬 COMMUNITY',
      channels: [
        { key: 'introductions', name: 'introductions', type: 'text', topic: 'Say hello and tell us about yourself.' },
        { key: 'general', name: 'general', type: 'text', topic: 'Talk about anything with the community.' },
        { key: 'media', name: 'media', type: 'text', topic: 'Share screenshots, clips and art.' },
        { key: 'suggestions', name: 'suggestions', type: 'text', topic: 'Share ideas for the server and the games.' },
      ],
    },
    {
      key: 'gaming',
      name: '🎮 GAMING',
      channels: [
        { key: 'game-chat', name: 'game-chat', type: 'text', topic: 'Talk about Arms Race, Fix and Flank and other games.' },
        { key: 'looking-for-game', name: 'looking-for-game', type: 'text', topic: 'Find people to play with.' },
        { key: 'bug-reports', name: 'bug-reports', type: 'text', topic: 'Report bugs with steps and screenshots.' },
      ],
    },
    {
      key: 'project',
      name: '🛠️ PROJECT',
      channels: [
        { key: 'project-updates', name: 'project-updates', type: 'text', topic: 'Updates about Combined Command.' },
        { key: 'explanations', name: 'explanations', type: 'text', topic: 'How the games work.' },
        { key: 'hexs-dev-den', name: 'hexs-dev-den', type: 'text', topic: 'Development talk.' },
        { key: 'sentinel-test', name: 'sentinel-test', type: 'text', topic: 'Test channel created by Sentinel. Safe to delete.' },
      ],
    },
    {
      key: 'voice',
      name: '🔊 VOICE',
      channels: [
        { key: 'general-voice', name: 'General', type: 'voice' },
        { key: 'gaming-voice', name: 'Gaming Voice', type: 'voice' },
        { key: 'join-to-create', name: 'Join to Create', type: 'voice' },
      ],
    },
    {
      key: 'music',
      name: '🎵 MUSIC',
      channels: [
        {
          key: 'music',
          name: 'music',
          type: 'text',
          readOnly: true,
          topic: 'Music commands. Use /music play in any voice channel.',
        },
        { key: 'music-lounge', name: 'Music Lounge', type: 'voice' },
      ],
    },
    {
      key: 'staff',
      name: '🛡️ STAFF',
      private: true,
      channels: [
        { key: 'admin-commands', name: 'admin-commands', type: 'text', topic: 'Admin and moderator command list.' },
        { key: 'staff-chat', name: 'staff-chat', type: 'text', topic: 'Private talk for the staff team.' },
        { key: 'mod-log', name: 'mod-log', type: 'text', topic: 'Sentinel moderation log.' },
        { key: 'alerts', name: 'alerts', type: 'text', topic: 'Sentinel raid and moderation alerts.' },
      ],
    },
  ],
};

const PICK_ROLE_NAMES = ['Updates', 'Events', 'Playtests', 'Game Nights'];

function resolveChannelType(kind, guild) {
  if (kind === 'voice') return ChannelType.GuildVoice;
  if (kind === 'announcement' && guild.features?.includes('COMMUNITY')) return ChannelType.GuildAnnouncement;
  return ChannelType.GuildText;
}

function findChannel(guild, name, kind) {
  const wanted = name.toLowerCase();
  for (const channel of guild.channels.cache.values()) {
    if (channel.name.toLowerCase() !== wanted) continue;
    if (kind === 'voice') {
      if (channel.type === ChannelType.GuildVoice) return channel;
    } else if (
      channel.type === ChannelType.GuildText ||
      channel.type === ChannelType.GuildAnnouncement ||
      channel.type === ChannelType.GuildForum
    ) {
      return channel;
    }
  }
  return null;
}

function findCategory(guild, name) {
  const wanted = name.toLowerCase();
  return (
    [...guild.channels.cache.values()].find(
      (channel) => channel.type === ChannelType.GuildCategory && channel.name.toLowerCase() === wanted,
    ) ?? null
  );
}

function findRole(guild, name) {
  const wanted = name.toLowerCase();
  return [...guild.roles.cache.values()].find((role) => role.name.toLowerCase() === wanted) ?? null;
}

function staffRoleIds(guild) {
  const names = new Set([
    'owner',
    'admin',
    'administrator',
    'community manager',
    'community moderator',
    'moderator',
    'staff',
    'developer',
  ]);
  return [...guild.roles.cache.values()]
    .filter(
      (role) =>
        role.id !== guild.id &&
        !role.managed &&
        (names.has(role.name.toLowerCase()) ||
          role.permissions.has(PermissionFlagsBits.ManageGuild) ||
          role.permissions.has(PermissionFlagsBits.ModerateMembers)),
    )
    .map((role) => role.id);
}

async function makePrivate(category, guild, botId, staffRoles) {
  await category.permissionOverwrites
    .edit(guild.roles.everyone.id, { ViewChannel: false })
    .catch((error) => logger.warn(`Could not hide ${category.name}: ${error.message}`));
  await category.permissionOverwrites
    .edit(botId, {
      ViewChannel: true,
      SendMessages: true,
      EmbedLinks: true,
      ReadMessageHistory: true,
      ManageChannels: true,
      ManageMessages: true,
    })
    .catch((error) => logger.warn(`Could not allow the bot in ${category.name}: ${error.message}`));
  for (const roleId of staffRoles) {
    await category.permissionOverwrites
      .edit(roleId, { ViewChannel: true, SendMessages: true, EmbedLinks: true, ReadMessageHistory: true })
      .catch(() => {});
  }
}

async function makeReadOnly(channel, guild, botId, staffRoles) {
  await channel.permissionOverwrites
    .edit(guild.roles.everyone.id, {
      ViewChannel: true,
      SendMessages: false,
      CreatePublicThreads: false,
      CreatePrivateThreads: false,
    })
    .catch((error) => logger.warn(`Could not make #${channel.name} read-only: ${error.message}`));
  await channel.permissionOverwrites
    .edit(botId, {
      ViewChannel: true,
      SendMessages: true,
      EmbedLinks: true,
      ReadMessageHistory: true,
      ManageMessages: true,
    })
    .catch((error) => logger.warn(`Could not allow the bot in #${channel.name}: ${error.message}`));
  for (const roleId of staffRoles) {
    await channel.permissionOverwrites
      .edit(roleId, { ViewChannel: true, SendMessages: true, EmbedLinks: true, ReadMessageHistory: true })
      .catch(() => {});
  }
}

async function postEmbed(channel, title, description) {
  const embed = new EmbedBuilder()
    .setColor(COLORS.info)
    .setTitle(title)
    .setDescription(description)
    .setFooter({ text: FOOTER });
  try {
    const messages = await channel.messages.fetch({ limit: 50 });
    const existing = messages.find(
      (message) =>
        message.author?.id === channel.client.user.id &&
        message.embeds?.[0]?.footer?.text === FOOTER &&
        message.embeds?.[0]?.title === title,
    );
    if (existing) {
      if (existing.embeds?.[0]?.description === description) return 'skipped';
      await existing.edit({ embeds: [embed] });
      return 'updated';
    }
  } catch {
    /* If history is hidden, post the message and let Discord return a clear error. */
  }
  await channel.send({ embeds: [embed] });
  return 'posted';
}

async function ensureRoleMenu(guild, channel, roles, settings) {
  const existing = settings.roleMenus.find((menu) => menu.channelId === channel.id);
  if (existing) {
    const message = await channel.messages.fetch(existing.messageId).catch(() => null);
    if (message) return 'skipped';
    settings.roleMenus = settings.roleMenus.filter((menu) => menu !== existing);
  }

  const title = 'Pick your roles';
  const description = 'Choose the roles you want from the menu below. You can change them at any time.';
  const menuId = randomUUID();
  const select = new StringSelectMenuBuilder()
    .setCustomId(`rolemenu:${guild.id}:${menuId}`)
    .setPlaceholder('Select your roles')
    .setMinValues(0)
    .setMaxValues(roles.length)
    .addOptions(
      roles.map((role) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(role.name.slice(0, 100))
          .setValue(role.id)
          .setDescription('Add or remove this role'),
      ),
    );

  const message = await channel.send({
    embeds: [
      new EmbedBuilder().setColor(COLORS.info).setTitle(title).setDescription(description).setFooter({ text: FOOTER }),
    ],
    components: [new ActionRowBuilder().addComponents(select)],
  });
  settings.roleMenus.push({
    id: menuId,
    messageId: message.id,
    channelId: channel.id,
    title,
    roleIds: roles.map((role) => role.id),
  });
  return 'posted';
}

export function previewFacelift(guild) {
  const rolesMissing = FACELIFT_PLAN.roles.filter((role) => !findRole(guild, role.name)).map((role) => role.name);
  const categoriesMissing = FACELIFT_PLAN.categories
    .filter((category) => !findCategory(guild, category.name))
    .map((category) => category.name);
  const channelsMissing = [];
  const moves = [];
  let existing = 0;
  for (const category of FACELIFT_PLAN.categories) {
    const current = findCategory(guild, category.name);
    for (const channel of category.channels) {
      const found = findChannel(guild, channel.name, channel.type);
      if (!found) channelsMissing.push(channel.name);
      else if (!current || found.parentId !== current.id) moves.push(found.name);
      else existing += 1;
    }
  }
  return {
    rolesMissing,
    categoriesMissing,
    channelsMissing,
    moves,
    existing,
    rolesExisting: FACELIFT_PLAN.roles.length - rolesMissing.length,
  };
}

export async function applyFacelift(guild, { actor = 'Sentinel' } = {}) {
  await guild.roles.fetch();
  await guild.channels.fetch();
  const botId = guild.client.user.id;
  const settings = store.settings(guild.id);
  const summary = {
    rolesCreated: [],
    rolesSkipped: [],
    categoriesCreated: [],
    categoriesSkipped: [],
    channelsCreated: [],
    channelsMoved: [],
    channelsSkipped: [],
    categoriesRemoved: [],
    posts: [],
    postsSkipped: 0,
    settingsChanged: [],
    menu: 'skipped',
  };

  const roleByName = new Map();
  for (const rolePlan of FACELIFT_PLAN.roles) {
    let role = findRole(guild, rolePlan.name);
    if (!role) {
      role = await guild.roles.create({
        name: rolePlan.name,
        color: rolePlan.color,
        hoist: false,
        mentionable: false,
        reason: `Facelift by ${actor}`,
      });
      summary.rolesCreated.push(role.name);
    } else {
      summary.rolesSkipped.push(role.name);
    }
    roleByName.set(rolePlan.name, role);
  }

  const staffRoles = staffRoleIds(guild);
  for (const categoryPlan of FACELIFT_PLAN.categories) {
    let category = findCategory(guild, categoryPlan.name);
    if (!category) {
      category = await guild.channels.create({
        name: categoryPlan.name,
        type: ChannelType.GuildCategory,
        reason: `Facelift by ${actor}`,
      });
      summary.categoriesCreated.push(category.name);
    } else {
      summary.categoriesSkipped.push(category.name);
    }
    if (categoryPlan.private) await makePrivate(category, guild, botId, staffRoles);

    for (const plan of categoryPlan.channels) {
      let channel = findChannel(guild, plan.name, plan.type);
      if (!channel) {
        const desiredType = resolveChannelType(plan.type, guild);
        const options = {
          name: plan.name,
          type: desiredType,
          parent: category.id,
          reason: `Facelift by ${actor}`,
        };
        if (plan.topic && desiredType !== ChannelType.GuildVoice) options.topic = plan.topic;
        try {
          channel = await guild.channels.create(options);
        } catch (error) {
          if (desiredType !== ChannelType.GuildAnnouncement) throw error;
          delete options.topic;
          options.type = ChannelType.GuildText;
          options.topic = plan.topic;
          channel = await guild.channels.create(options);
        }
        summary.channelsCreated.push(channel.name);
      } else {
        if (channel.parentId !== category.id) {
          await channel.setParent(category.id, { lockPermissions: false });
          summary.channelsMoved.push(channel.name);
        } else {
          summary.channelsSkipped.push(channel.name);
        }
        if (plan.topic && channel.type !== ChannelType.GuildVoice && !channel.topic) {
          await channel.setTopic(plan.topic).catch(() => {});
        }
      }
      if (plan.readOnly) await makeReadOnly(channel, guild, botId, staffRoles);
    }
  }

  for (const category of [...guild.channels.cache.values()]) {
    if (category.type !== ChannelType.GuildCategory) continue;
    if (!['text channels', 'voice channels'].includes(category.name.trim().toLowerCase())) continue;
    if ([...guild.channels.cache.values()].some((channel) => channel.parentId === category.id)) continue;
    await category.delete(`Facelift by ${actor}: empty default category`).catch(() => {});
    summary.categoriesRemoved.push(category.name);
  }

  const channel = (name, kind) => findChannel(guild, name, kind);
  const welcome = channel('welcome', 'text');
  const rules = channel('rules', 'text');
  const commandsChannel = channel('commands', 'text');
  const rolesChannel = channel('roles', 'text');
  const adminCommandsChannel = channel('admin-commands', 'text');
  const introductions = channel('introductions', 'text');
  const bugs = channel('bug-reports', 'text');
  const suggestions = channel('suggestions', 'text');
  const musicChannel = channel('music', 'text');

  if (welcome) {
    const rulesMention = rules ? `<#${rules.id}>` : '#rules';
    const rolesMention = rolesChannel ? `<#${rolesChannel.id}>` : '#roles';
    const introsMention = introductions ? `<#${introductions.id}>` : '#introductions';
    const description =
      `Welcome to **${guild.name}**!\n\n` +
      `This is the home of **Combined Command** players and friends.\n\n` +
      `• Read ${rulesMention} before you post.\n` +
      `• Pick your roles in ${rolesMention}.\n` +
      `• Say hello in ${introsMention}.\n` +
      `• Play the games at https://combined-command.com/games/`;
    const result = await postEmbed(welcome, `Welcome to ${guild.name}`, description);
    if (result === 'posted') summary.posts.push('Welcome message in #welcome');
    else summary.postsSkipped += 1;
  }

  if (rules) {
    const description = [
      '**1. Be kind.** No harassment, hate speech or personal attacks.',
      '**2. Keep it clean.** No NSFW, illegal content or shock links.',
      '**3. No spam.** No repeated messages, mass mentions or unsolicited ads.',
      '**4. Use the right channel.** Keep game talk, bug reports and ideas in their channels.',
      '**5. Play fair.** No cheats, exploits or leaked private information.',
      '**6. Follow staff.** If a moderator asks you to stop, stop.',
    ].join('\n\n');
    const result = await postEmbed(rules, 'Server rules', description);
    if (result === 'posted') summary.posts.push('Rules in #rules');
    else summary.postsSkipped += 1;
  }

  if (commandsChannel) {
    const rolesMention = rolesChannel ? `<#${rolesChannel.id}>` : '#roles';
    const musicMention = musicChannel ? `<#${musicChannel.id}>` : '#music';
    const suggestionsMention = suggestions ? `<#${suggestions.id}>` : '#suggestions';
    const description = [
      '**Member slash commands — everyone can use**',
      '• `/help` — Show this list.',
      '• `/ping` — Check the bot speed.',
      '• `/stats` — Show live health and activity stats for this server. Add `public:true` to show it to everyone.',
      '• `/serverinfo` — Show details about this server.',
      '• `/userinfo [user]` — Show details about a member.',
      '• `/avatar [user]` — Show a profile picture.',
      '• `/poll` — Make a poll with buttons for up to five choices.',
      '• `/remindme` — Get a reminder later (for example `10m` or `2h`).',
      '• `/suggest` — Post an idea in ' + suggestionsMention + '.',
      '• `/roll` — Roll dice like `1d20` or `2d6`.',
      '• `/coinflip` — Flip a coin.',
      '• `/eightball` — Ask the magic 8-ball a question.',
      '• `/music play` — Play a song in your voice channel. Type a song name to search SoundCloud, or paste a SoundCloud link or direct audio link. Also `pause`, `resume`, `skip`, `queue`, `volume`, `stop` and `leave`. See ' +
        musicMention +
        '.',
      '',
      '**Other member tools**',
      `• Role picker — Use the menu in ${rolesMention} to add or remove roles.`,
      '• Automatic replies — Some messages get an automatic answer.',
      '',
      'Admin and moderator commands are listed in the staff area.',
    ].join('\n');
    const result = await postEmbed(commandsChannel, 'Member commands', description);
    if (result === 'posted' || result === 'updated') {
      summary.posts.push(result === 'updated' ? 'Updated command list in #commands' : 'Command list in #commands');
    } else summary.postsSkipped += 1;
  }

  if (adminCommandsChannel) {
    const commandsMention = commandsChannel ? `<#${commandsChannel.id}>` : '#commands';
    const description = [
      '**Admin commands — need Manage Server**',
      '• `/build channel` — Create a text, voice, category, announcement or forum channel.',
      '• `/build role` — Create a role with a color, hoist and mentionable options.',
      '• `/config view` — Show the current Sentinel settings.',
      '• `/config toggle` — Turn an automod module on or off.',
      '• `/config channel` — Set a log, alert, stat, welcome or leave channel.',
      '• `/config limit` — Change a detection limit.',
      '• `/config action` — Pick the punishment for a rule.',
      '• `/config words` — Add, remove or list blocked words.',
      '• `/config reset` — Put all settings back to defaults.',
      '• `/welcome set`, `/welcome leave`, `/welcome off`, `/welcome view` — Welcome and leave messages.',
      '• `/autorole add`, `/autorole remove`, `/autorole list` — Roles new members get on join.',
      '• `/autoresponder add`, `/autoresponder remove`, `/autoresponder list` — Automatic replies.',
      '• `/rolemenu create`, `/rolemenu delete`, `/rolemenu list` — Self-assign role menus.',
      '• `/tempvoice set`, `/tempvoice off`, `/tempvoice view` — Temporary voice rooms.',
      '• `/facelift` — Preview or run the full server setup.',
      '',
      '**Moderator commands — need Moderate Members**',
      '• `/warn` — Warn a member and add a warning.',
      '• `/warnings` — Show a member\'s warnings.',
      '• `/unwarn` — Remove one warning or all warnings.',
      '• `/timeout` — Put a member in time out.',
      '• `/kick` — Kick a member.',
      '• `/ban` — Ban a member.',
      '• `/purge` — Delete up to 100 messages (also needs Manage Messages).',
      '• `/raidmode` — Turn raid mode on, off or check status.',
      '',
      `Member commands are listed in ${commandsMention}.`,
    ].join('\n');
    const result = await postEmbed(adminCommandsChannel, 'Admin and moderator commands', description);
    if (result === 'posted') summary.posts.push('Admin command list in #admin-commands');
    else summary.postsSkipped += 1;
  }

  if (introductions) {
    const description =
      'Tell us a little about yourself:\n\n' +
      '• Your name or nickname\n' +
      '• The games you play\n' +
      '• What you want to see in this server';
    const result = await postEmbed(introductions, 'Introduce yourself', description);
    if (result === 'posted') summary.posts.push('Prompt in #introductions');
    else summary.postsSkipped += 1;
  }

  if (bugs) {
    const description =
      'Found a bug? Post it here with:\n\n' +
      '• What happened\n' +
      '• Steps to repeat it\n' +
      '• Device and browser\n' +
      '• A screenshot if you can\n\n' +
      'You can also send feedback at https://combined-command.com/contact/';
    const result = await postEmbed(bugs, 'How to report a bug', description);
    if (result === 'posted') summary.posts.push('Guide in #bug-reports');
    else summary.postsSkipped += 1;
  }

  if (suggestions) {
    const description =
      'Have an idea for the server or the games?\n\n' +
      '• The idea\n' +
      '• Why it helps\n' +
      '• An example if you have one\n\n' +
      'Keep one idea per post.';
    const result = await postEmbed(suggestions, 'Share an idea', description);
    if (result === 'posted') summary.posts.push('Prompt in #suggestions');
    else summary.postsSkipped += 1;
  }

  if (musicChannel) {
    const description = [
      'Join a voice channel, then use these commands:',
      '',
      '• `/music play <song or link>` — Play a song or add it to the queue. Type a song name to search SoundCloud, or paste a SoundCloud link or a direct audio link.',
      '• `/music pause` — Pause the current song.',
      '• `/music resume` — Resume the paused song.',
      '• `/music skip` — Skip to the next song.',
      '• `/music queue` — Show what is playing and what is next.',
      '• `/music volume <1-100>` — Change the volume.',
      '• `/music stop` — Stop the music and clear the queue.',
      '• `/music leave` — Leave the voice channel.',
      '',
      '**Music Lounge** is the voice room for listening together. The bot leaves by itself when everyone leaves the room.',
    ].join('\n');
    const result = await postEmbed(musicChannel, 'Music commands', description);
    if (result === 'posted' || result === 'updated') {
      summary.posts.push(result === 'updated' ? 'Updated music guide in #music' : 'Music guide in #music');
    } else summary.postsSkipped += 1;
  }

  if (rolesChannel) {
    const pickRoles = PICK_ROLE_NAMES.map((name) => roleByName.get(name)).filter(Boolean);
    if (pickRoles.length > 0) {
      const result = await ensureRoleMenu(guild, rolesChannel, pickRoles, settings);
      summary.menu = result;
      if (result === 'posted') summary.posts.push('Role menu in #roles');
    }
  }

  if (welcome) {
    if (settings.welcome.channelId !== welcome.id) {
      settings.welcome.channelId = welcome.id;
      summary.settingsChanged.push('Welcome channel');
    }
    if (settings.welcome.leaveChannelId !== welcome.id) {
      settings.welcome.leaveChannelId = welcome.id;
      summary.settingsChanged.push('Leave channel');
    }
  }
  const memberRole = roleByName.get('Member');
  if (memberRole && !settings.autoRoles.includes(memberRole.id)) {
    settings.autoRoles.push(memberRole.id);
    summary.settingsChanged.push('Join role: Member');
  }
  if (suggestions && settings.suggestionsChannelId !== suggestions.id) {
    settings.suggestionsChannelId = suggestions.id;
    summary.settingsChanged.push('Suggestions channel');
  }
  const modLog = channel('mod-log', 'text');
  const alerts = channel('alerts', 'text');
  if (modLog && settings.modLogChannelId !== modLog.id) {
    settings.modLogChannelId = modLog.id;
    summary.settingsChanged.push('Mod log channel');
  }
  if (alerts && settings.alertChannelId !== alerts.id) {
    settings.alertChannelId = alerts.id;
    summary.settingsChanged.push('Alert channel');
  }
  const joinToCreate = channel('Join to Create', 'voice');
  if (joinToCreate && settings.tempVoice.channelId !== joinToCreate.id) {
    settings.tempVoice.channelId = joinToCreate.id;
    summary.settingsChanged.push('Temporary voice trigger');
  }

  settings.facelift.appliedAt = new Date().toISOString();
  store.save();
  return summary;
}
