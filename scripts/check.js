import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { commandData } from '../src/commands/index.js';
import { DEFAULT_SETTINGS, mergeDefaults } from '../src/store.js';
import { checkMessage, resetHistory } from '../src/automod/rules.js';
import { health } from '../src/health.js';
import { protectionScore } from '../src/stats.js';
import { ACTIONS, CHANNEL_TARGETS, LIMITS, TOGGLES, getByPath } from '../src/settings-schema.js';
import { applySettingsForm } from '../src/web/forms.js';
import { escapeHtml } from '../src/web/pages.js';
import { adminApiReady, createAdminApi, tokenMatches, validateSendPayload } from '../src/web/admin-api.js';
import { clearModerationEvents, recentModerationEvents, recordModerationEvent } from '../src/moderation-log.js';
import {
  canAssignRole,
  formatDuration,
  isDirectAudioUrl,
  normalizeTrigger,
  parseColor,
  parseDice,
  parseDuration,
  renderTemplate,
} from '../src/features/util.js';
import { FACELIFT_PLAN } from '../src/features/facelift.js';

const commands = commandData();
assert.ok(commands.length >= 29, 'expected at least 29 commands');
for (const name of [
  'build',
  'welcome',
  'autorole',
  'autoresponder',
  'rolemenu',
  'tempvoice',
  'facelift',
  'help',
  'ping',
  'serverinfo',
  'userinfo',
  'avatar',
  'poll',
  'remindme',
  'suggest',
  'roll',
  'coinflip',
  'eightball',
  'music',
]) {
  assert.ok(commands.some((command) => command.name === name), `missing command ${name}`);
}
for (const command of commands) {
  assert.equal(typeof command.name, 'string');
  assert.equal(typeof command.description, 'string');
}

function fakeMessage(content, userId = 'user-1') {
  return {
    content,
    guild: { id: 'guild-1' },
    channelId: 'channel-1',
    author: { id: userId, bot: false },
    mentions: { users: { size: 0 }, roles: { size: 0 }, everyone: false },
  };
}

// Blocked word matching must handle leetspeak and refuse short substrings.
resetHistory();
const wordSettings = mergeDefaults(DEFAULT_SETTINGS, { automod: { words: { enabled: true, list: ['badterm'] } } });
assert.equal(checkMessage(fakeMessage('this b4dterm is not ok'), wordSettings)?.rule, 'words');
assert.equal(checkMessage(fakeMessage('a badterm here'), wordSettings)?.rule, 'words');
assert.equal(checkMessage(fakeMessage('unrelated clean message'), wordSettings), null);

// Invite links are caught.
resetHistory();
assert.equal(checkMessage(fakeMessage('join discord.gg/abcd', 'user-2'), DEFAULT_SETTINGS)?.rule, 'invites');

// Seven unique messages inside the window count as spam.
resetHistory();
let spam = null;
for (let i = 0; i < 8; i += 1) {
  spam = checkMessage(fakeMessage(`message number ${i}`, 'user-3'), DEFAULT_SETTINGS) ?? spam;
}
assert.equal(spam?.rule, 'spam');

// Repeated text is caught as duplicates.
resetHistory();
let duplicate = null;
for (let i = 0; i < 4; i += 1) {
  duplicate = checkMessage(fakeMessage('same text again', 'user-4'), DEFAULT_SETTINGS) ?? duplicate;
}
assert.equal(duplicate?.rule, 'duplicates');

// Health score stays in range.
const { score, status } = health.score({ ping: 42 });
assert.ok(score >= 0 && score <= 100, 'score must be 0-100');
assert.ok(['Healthy', 'Degraded', 'Unstable', 'Critical'].includes(status));

// Protection score reacts to missing settings.
assert.equal(protectionScore(mergeDefaults(DEFAULT_SETTINGS, {})), 82);
const hardened = mergeDefaults(DEFAULT_SETTINGS, {
  modLogChannelId: '123',
  automod: { words: { list: ['example'] } },
});
assert.equal(protectionScore(hardened), 100);

// Every editable path must exist in the default settings.
for (const [key, item] of Object.entries(TOGGLES)) {
  assert.notEqual(getByPath(DEFAULT_SETTINGS, item.path), undefined, `toggle ${key} path`);
}
for (const [key, item] of Object.entries(LIMITS)) {
  assert.equal(typeof getByPath(DEFAULT_SETTINGS, item.path), 'number', `limit ${key} path`);
}
for (const [rule, path] of Object.entries(ACTIONS)) {
  assert.equal(typeof getByPath(DEFAULT_SETTINGS, [...path, 'action']), 'string', `action ${rule} path`);
}
for (const [key, item] of Object.entries(CHANNEL_TARGETS)) {
  assert.equal(getByPath(DEFAULT_SETTINGS, item.path), null, `channel ${key} path`);
}

// The web form clamps numbers, checks actions and cleans the word list.
const form = new URLSearchParams();
form.set('toggle_spam', 'on');
form.set('limit_spam-max', '999');
form.set('action_caps', 'kick');
form.set('channel_alerts', '123456789012345678');
form.set('words', 'BadWord, other\nbadword');
form.set('allowlist', 'example.com\nnot a host\nwww.test.com');
const edited = mergeDefaults(DEFAULT_SETTINGS, {});
const notes = applySettingsForm(edited, form);
assert.equal(edited.automod.spam.enabled, true);
assert.equal(edited.automod.spam.maxMessages, 50);
assert.equal(edited.automod.caps.action, 'kick');
assert.equal(edited.alertChannelId, '123456789012345678');
assert.deepEqual(edited.automod.words.list, ['badword', 'other']);
assert.deepEqual(edited.automod.links.allowlist, ['example.com', 'test.com']);
assert.ok(notes.length > 0, 'clamping must be reported');
assert.equal(escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');

// ---- admin JSON API (used by the Command Room server) ----------------------
const apiToken = 'test-admin-token-123456';
assert.equal(adminApiReady(apiToken), true);
assert.equal(adminApiReady('short'), false);
assert.equal(tokenMatches(apiToken, apiToken), true);
assert.equal(tokenMatches('wrong', apiToken), false);
assert.equal(tokenMatches('', apiToken), false);

const sentMessages = [];
const fakeChannel = {
  id: '123456789012345678',
  name: 'announcements',
  guildId: '111111111111111111',
  isTextBased: () => true,
  send: async (payload) => {
    sentMessages.push(payload);
    return { id: '900000000000000001' };
  },
};
const fakeVoice = {
  id: '123456789012345679',
  name: 'voice',
  guildId: '111111111111111111',
  isTextBased: () => false,
};
const fakeGuild = {
  id: '111111111111111111',
  name: 'Test Server',
  memberCount: 7,
  channels: { cache: new Map([[fakeChannel.id, fakeChannel], [fakeVoice.id, fakeVoice]]) },
};
const fakeClient = {
  user: { id: 'bot' },
  ws: { ping: 42 },
  guilds: { cache: new Map([[fakeGuild.id, fakeGuild]]) },
  channels: { cache: new Map([[fakeChannel.id, fakeChannel], [fakeVoice.id, fakeVoice]]) },
};

const api = createAdminApi(fakeClient, { token: apiToken, version: 'test' });
const apiServer = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  api(request, response, url.pathname, url).catch(() => {
    response.writeHead(500);
    response.end();
  });
});
await new Promise((resolve) => apiServer.listen(0, '127.0.0.1', resolve));
const apiBase = `http://127.0.0.1:${apiServer.address().port}`;
const apiHeaders = { 'x-sentinel-key': apiToken };

async function postSend(body, headers = apiHeaders) {
  return fetch(`${apiBase}/api/admin/send`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

try {
  // Status: auth is required, token or bearer works.
  assert.equal((await fetch(`${apiBase}/api/admin/status`)).status, 401);
  assert.equal(
    (await fetch(`${apiBase}/api/admin/status`, { headers: { authorization: 'Bearer wrong' } })).status,
    401,
  );
  const statusResponse = await fetch(`${apiBase}/api/admin/status`, {
    headers: { authorization: `Bearer ${apiToken}` },
  });
  assert.equal(statusResponse.status, 200);
  const statusBody = await statusResponse.json();
  assert.equal(statusBody.online, true);
  assert.equal(statusBody.pingMs, 42);
  assert.equal(statusBody.members, 7);
  assert.equal(statusBody.service, 'sentinel');
  assert.equal(statusBody.version, 'test');
  assert.equal(statusBody.lastError, null);

  // Channels: only text channels, with guild names.
  const channelsResponse = await fetch(`${apiBase}/api/admin/channels`, { headers: apiHeaders });
  assert.equal(channelsResponse.status, 200);
  const channelsBody = await channelsResponse.json();
  assert.deepEqual(channelsBody.channels, [
    { id: fakeChannel.id, name: 'announcements', guildId: fakeGuild.id, guildName: 'Test Server' },
  ]);

  // Send needs a valid channel and text, and never pings anyone.
  assert.equal((await postSend({ text: 'hello' })).status, 400);
  assert.equal((await postSend({ channel_id: fakeChannel.id })).status, 400);
  assert.equal((await postSend({ channel_id: fakeChannel.id, text: '   ' })).status, 400);
  assert.equal((await postSend({ channel_id: 'abc', text: 'hello' })).status, 400);
  assert.equal((await postSend({ channel_id: fakeChannel.id, text: 'x'.repeat(2001) })).status, 400);
  assert.equal((await postSend({ channel_id: '999999999999999999', text: 'hello' })).status, 404);
  assert.equal((await postSend({ channel_id: fakeVoice.id, text: 'hello' })).status, 400);
  assert.equal((await postSend({ channel_id: fakeChannel.id, text: 'hi' }, { 'x-sentinel-key': 'wrong' })).status, 401);
  assert.equal(sentMessages.length, 0);
  const sendResponse = await postSend({ channel_id: fakeChannel.id, text: '  Server restart at 20:00 UTC  ' });
  assert.equal(sendResponse.status, 200);
  const sendBody = await sendResponse.json();
  assert.equal(sendBody.ok, true);
  assert.equal(sendBody.message_id, '900000000000000001');
  assert.equal(sentMessages.length, 1);
  assert.deepEqual(sentMessages[0], {
    content: 'Server restart at 20:00 UTC',
    allowedMentions: { parse: [] },
  });
  const wrongType = await fetch(`${apiBase}/api/admin/send`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'text/plain' },
    body: 'x',
  });
  assert.equal(wrongType.status, 415);

  // Moderation log: newest first, only clean fields, limit works.
  clearModerationEvents();
  recordModerationEvent({
    source: 'automod',
    action: 'delete',
    rule: 'invites',
    username: 'spammer#1',
    userId: '5',
    channelId: '6',
    guildId: '7',
    detail: 'Message removed',
    secret: 'never copy this',
  });
  recordModerationEvent({
    source: 'moderation',
    action: 'warn',
    username: 'buffy#2',
    userId: '8',
    guildId: '7',
    detail: 'Warning 1: off topic',
  });
  recordModerationEvent({
    source: 'automod',
    action: 'timeout',
    rule: 'spam',
    username: 'spammer#3',
    userId: '9',
    guildId: '7',
    detail: 'Timed out for 10 minutes',
  });
  const moderationResponse = await fetch(`${apiBase}/api/admin/moderation?limit=2`, {
    headers: apiHeaders,
  });
  assert.equal(moderationResponse.status, 200);
  const moderationBody = await moderationResponse.json();
  assert.equal(moderationBody.events.length, 2);
  assert.equal(moderationBody.events[0].action, 'timeout');
  assert.equal(moderationBody.events[1].action, 'warn');
  assert.equal(moderationBody.events[0].rule, 'spam');
  assert.equal('secret' in moderationBody.events[1], false);
  assert.equal((await fetch(`${apiBase}/api/admin/moderation?limit=abc`, { headers: apiHeaders })).status, 400);
  assert.equal((await fetch(`${apiBase}/api/admin/nope`, { headers: apiHeaders })).status, 404);

  // Health keeps the last error message for the status screen.
  health.recordError('Discord API timeout (test)');
  const afterError = await (await fetch(`${apiBase}/api/admin/status`, { headers: apiHeaders })).json();
  assert.equal(afterError.lastError.message, 'Discord API timeout (test)');
  assert.ok(afterError.lastError.at);
  assert.ok(afterError.recentErrors >= 1);

  // API is off when no admin token is configured.
  const offApi = createAdminApi(fakeClient, { token: '' });
  let offStatus = 0;
  await offApi(
    { method: 'GET', headers: {} },
    {
      writeHead(status) {
        offStatus = status;
      },
      end() {},
    },
    '/api/admin/status',
    new URL('http://localhost/api/admin/status'),
  );
  assert.equal(offStatus, 503);
  assert.throws(() => validateSendPayload({ channel_id: fakeChannel.id, text: '' }), /cannot be empty/);
  assert.equal(recentModerationEvents(1).length, 1);
} finally {
  await new Promise((resolve) => apiServer.close(resolve));
}

// Welcome/leave settings and the web panel channel fields cover the new options.
assert.equal(DEFAULT_SETTINGS.welcome.channelId, null);
assert.equal(DEFAULT_SETTINGS.welcome.leaveChannelId, null);
const welcomeForm = new URLSearchParams();
welcomeForm.set('channel_welcome', '123456789012345678');
welcomeForm.set('channel_leave', '223456789012345678');
applySettingsForm(edited, welcomeForm);
assert.equal(edited.welcome.channelId, '123456789012345678');
assert.equal(edited.welcome.leaveChannelId, '223456789012345678');

// Community helpers.
assert.equal(
  renderTemplate('Hi {user} on {server} ({count}) {unknown}', { user: '<@1>', server: 'Test', count: 5 }),
  'Hi <@1> on Test (5) {unknown}',
);
assert.equal(parseColor('#5865F2'), 0x5865f2);
assert.equal(parseColor('red'), 0xed4245);
assert.equal(parseColor('none'), null);
assert.equal(parseColor('not-a-color'), undefined);
assert.equal(normalizeTrigger('  Hello   THERE '), 'hello there');
const roleTestGuild = {
  id: 'guild-1',
  ownerId: 'owner-1',
  members: { me: { id: 'bot-1', roles: { highest: { position: 5 } } } },
};
assert.equal(canAssignRole(roleTestGuild, { id: 'role-1', managed: false, position: 4 }), true);
assert.equal(canAssignRole(roleTestGuild, { id: 'role-2', managed: false, position: 5 }), false);
assert.equal(canAssignRole(roleTestGuild, { id: 'guild-1', managed: false, position: 0 }), false);
assert.equal(canAssignRole(roleTestGuild, { id: 'role-3', managed: true, position: 1 }), false);

// The facelift includes the public member command list and the private admin command list.
const faceliftChannelNames = FACELIFT_PLAN.categories.flatMap((category) => category.channels.map((channel) => channel.name));
assert.ok(faceliftChannelNames.includes('commands'));
assert.ok(faceliftChannelNames.includes('admin-commands'));
const staffCategory = FACELIFT_PLAN.categories.find((category) => category.key === 'staff');
assert.equal(staffCategory.private, true);
assert.ok(staffCategory.channels.some((channel) => channel.name === 'admin-commands'));
const musicCategory = FACELIFT_PLAN.categories.find((category) => category.key === 'music');
assert.ok(musicCategory.channels.some((channel) => channel.name === 'music'));
assert.ok(musicCategory.channels.some((channel) => channel.name === 'Music Lounge' && channel.type === 'voice'));
assert.equal(DEFAULT_SETTINGS.suggestionsChannelId, null);

// Member and music helpers.
assert.equal(parseDuration('10m'), 600_000);
assert.equal(parseDuration('2h'), 7_200_000);
assert.equal(parseDuration('0m'), null);
assert.equal(parseDuration('soon'), null);
assert.equal(formatDuration(65), '1:05');
assert.equal(formatDuration(3_661), '1:01:01');
assert.deepEqual(parseDice('2d6'), { count: 2, sides: 6 });
assert.deepEqual(parseDice(''), { count: 1, sides: 20 });
assert.equal(parseDice('0d6'), null);
assert.equal(parseDice('11d6'), null);
assert.equal(isDirectAudioUrl('https://example.com/song.mp3?token=1'), true);
assert.equal(isDirectAudioUrl('https://soundcloud.com/artist/song'), false);
assert.equal(isDirectAudioUrl('not a link'), false);

console.log(
  `ok: ${commands.length} commands, automod rules, settings form, community tools, health checks and admin API pass`,
);
