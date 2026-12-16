import { EmbedBuilder, GatewayIntentBits } from 'discord.js';
import { config } from './config.js';
import { health } from './health.js';
import { store } from './store.js';
import { log } from './logger.js';
import { COLORS, healthBar, scoreColor, statusEmoji } from './theme.js';
import { fmt, formatUptime, truncate } from './format.js';
import { raidActive, raidRemainingMs } from './automod/index.js';

const logger = log.child('stats');

export function collectGuildMetrics(guild, client) {
  const presenceAvailable = client.options.intents.has(GatewayIntentBits.GuildPresences);
  const members = guild.members.cache;
  let bots = 0;
  let online = 0;
  for (const member of members.values()) {
    if (member.user.bot) bots += 1;
    if (presenceAvailable && member.presence && member.presence.status !== 'offline') online += 1;
  }
  const total = guild.memberCount || members.size;
  return {
    total,
    bots,
    humans: Math.max(0, total - bots),
    online,
    presenceAvailable,
    cachedMembers: members.size,
    boosts: guild.premiumSubscriptionCount ?? 0,
    boostTier: guild.premiumTier ?? 0,
    channels: guild.channels.cache.size,
    roles: guild.roles.cache.size,
    emojis: guild.emojis.cache.size,
    createdAt: guild.createdAt,
  };
}

export function protectionScore(settings) {
  const automod = settings.automod;
  const checks = [
    settings.enabled,
    automod.spam.enabled,
    automod.duplicates.enabled,
    automod.mentions.enabled,
    automod.invites.enabled,
    automod.caps.enabled,
    automod.emojis.enabled,
    automod.words.enabled && automod.words.list.length > 0,
    automod.raid.enabled,
    Boolean(settings.modLogChannelId),
    settings.warnEscalation.length > 0,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function buildStatsEmbed(guild, client) {
  const settings = store.settings(guild.id);
  const snapshot = health.snapshot();
  const { score, status, issues } = health.score({ ping: client.ws.ping });
  const metrics = collectGuildMetrics(guild, client);
  const protection = protectionScore(settings);
  const counters = snapshot.counters;

  const raid = raidActive(guild.id)
    ? `Active, ${Math.ceil(raidRemainingMs(guild.id) / 60_000)} min left`
    : 'Not active';

  return new EmbedBuilder()
    .setColor(scoreColor(score))
    .setTitle(`Sentinel health — ${guild.name}`)
    .setThumbnail(guild.iconURL({ size: 128 }))
    .addFields(
      {
        name: 'Bot status',
        value: `${statusEmoji(status)} **${status}**\n\`${healthBar(score)}\` ${score}/100`,
        inline: false,
      },
      { name: 'Gateway ping', value: `${client.ws.ping} ms`, inline: true },
      { name: 'CPU', value: `${snapshot.cpuPercent}%`, inline: true },
      { name: 'Memory (RSS)', value: `${Math.round(snapshot.memory.rss / 1_048_576)} MB`, inline: true },
      { name: 'Uptime', value: formatUptime(snapshot.uptimeSeconds), inline: true },
      { name: 'Messages / min', value: fmt(snapshot.messagesPerMinute), inline: true },
      { name: 'Errors (5 min)', value: fmt(snapshot.recentErrors), inline: true },
      {
        name: 'Members',
        value: `${fmt(metrics.total)} total\n${fmt(metrics.humans)} human · ${fmt(metrics.bots)} bot`,
        inline: true,
      },
      {
        name: 'Online (cached)',
        value: metrics.presenceAvailable ? fmt(metrics.online) : 'Presence intent off',
        inline: true,
      },
      { name: 'Boosts', value: `${fmt(metrics.boosts)} (tier ${metrics.boostTier})`, inline: true },
      { name: 'Channels / roles', value: `${fmt(metrics.channels)} / ${fmt(metrics.roles)}`, inline: true },
      {
        name: 'Automod protection',
        value: `\`${healthBar(protection)}\` ${protection}/100`,
        inline: true,
      },
      { name: 'Raid mode', value: raid, inline: true },
      {
        name: 'Automod actions',
        value: [
          `${fmt(counters.violations)} flags`,
          `${fmt(counters.deleted)} deletes`,
          `${fmt(counters.timeouts)} timeouts`,
          `${fmt(counters.warns)} warns`,
        ].join('\n'),
        inline: true,
      },
      {
        name: 'Issues',
        value: issues.length > 0 ? truncate(issues.map((issue) => `• ${issue}`).join('\n'), 1_024) : 'None',
        inline: false,
      },
    )
    .setFooter({ text: `Sentinel v${config.version} · guild ${guild.id}` })
    .setTimestamp();
}

async function renameChannel(guild, channelId, name) {
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel) return;
  const next = name.slice(0, 100);
  if (channel.name === next) return;
  await channel.setName(next).catch((error) => logger.debug(`Could not rename ${channel.id}: ${error.message}`));
}

export async function updateStatChannels(client) {
  for (const guild of client.guilds.cache.values()) {
    const settings = store.settings(guild.id);
    const targets = settings.statChannels;
    if (!targets.members && !targets.online && !targets.health) continue;

    const metrics = collectGuildMetrics(guild, client);
    const { score } = health.score({ ping: client.ws.ping });

    await renameChannel(guild, targets.members, `👥 Members: ${fmt(metrics.total)}`);
    await renameChannel(
      guild,
      targets.online,
      `🟢 Online: ${metrics.presenceAvailable ? fmt(metrics.online) : 'n/a'}`,
    );
    await renameChannel(guild, targets.health, `📊 Health: ${score}`);
  }
}

let timer = null;

export function startStatChannels(client) {
  if (timer) clearInterval(timer);
  const run = () =>
    updateStatChannels(client).catch((error) => logger.warn(`Stat channel update failed: ${error.message}`));
  timer = setInterval(run, config.statsIntervalSeconds * 1_000);
  timer.unref();
  run();
  logger.info(`Stat channels refresh every ${config.statsIntervalSeconds} seconds.`);
}

export function stopStatChannels() {
  if (timer) clearInterval(timer);
  timer = null;
}

export function buildConfigEmbed(guild, settings) {
  const automod = settings.automod;
  const on = (value) => (value ? '✅' : '❌');

  return new EmbedBuilder()
    .setColor(COLORS.info)
    .setTitle(`Sentinel settings — ${guild.name}`)
    .addFields(
      {
        name: 'Automod',
        value: [
          `${on(settings.enabled)} Master switch`,
          `${on(automod.spam.enabled)} Spam · ${on(automod.duplicates.enabled)} Duplicates · ${on(automod.mentions.enabled)} Mentions`,
          `${on(automod.invites.enabled)} Invites · ${on(automod.links.enabled)} Links · ${on(automod.words.enabled)} Words`,
          `${on(automod.caps.enabled)} Caps · ${on(automod.emojis.enabled)} Emojis · ${on(automod.raid.enabled)} Raid`,
        ].join('\n'),
        inline: false,
      },
      {
        name: 'Limits',
        value: [
          `Spam: ${automod.spam.maxMessages} msgs / ${automod.spam.windowSeconds}s`,
          `Duplicates: ${automod.duplicates.maxDuplicates} in ${automod.duplicates.windowSeconds}s`,
          `Mentions: ${automod.mentions.maxMentions}`,
          `Raid: ${automod.raid.joinsPerMinute} joins / 60s`,
          `Timeout: ${automod.spam.timeoutMinutes} min`,
        ].join('\n'),
        inline: true,
      },
      {
        name: 'Channels',
        value: [
          `Mod log: ${settings.modLogChannelId ? `<#${settings.modLogChannelId}>` : '—'}`,
          `Alerts: ${settings.alertChannelId ? `<#${settings.alertChannelId}>` : '—'}`,
          `Stats: ${settings.statChannels.members ? `<#${settings.statChannels.members}>` : '—'} · ${settings.statChannels.online ? `<#${settings.statChannels.online}>` : '—'} · ${settings.statChannels.health ? `<#${settings.statChannels.health}>` : '—'}`,
        ].join('\n'),
        inline: true,
      },
      {
        name: 'Community tools',
        value: [
          `Welcome: ${settings.welcome.channelId ? `<#${settings.welcome.channelId}>` : '—'} · Leave: ${settings.welcome.leaveChannelId ? `<#${settings.welcome.leaveChannelId}>` : '—'}`,
          `Join roles: ${fmt(settings.autoRoles.length)} · Role menus: ${fmt(settings.roleMenus.length)}`,
          `Auto replies: ${fmt(settings.autoResponses.length)}`,
          `Temp voice: ${settings.tempVoice.channelId ? `<#${settings.tempVoice.channelId}>` : '—'}`,
        ].join('\n'),
        inline: false,
      },
      {
        name: 'Warning escalation',
        value:
          settings.warnEscalation
            .map((step) => `${step.warns} warns → ${step.action}${step.minutes ? ` (${step.minutes} min)` : ''}`)
            .join('\n') || '—',
        inline: false,
      },
      {
        name: 'Blocked words',
        value:
          automod.words.list.length > 0
            ? truncate(automod.words.list.map((word) => `\`${word}\``).join(' '), 1_024)
            : 'None yet. Add words with /config words add.',
        inline: false,
      },
    )
    .setFooter({ text: `Guild ${guild.id}` })
    .setTimestamp();
}
