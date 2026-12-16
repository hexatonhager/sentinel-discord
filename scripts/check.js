import assert from 'node:assert/strict';
import { commandData } from '../src/commands/index.js';
import { DEFAULT_SETTINGS, mergeDefaults } from '../src/store.js';
import { checkMessage, resetHistory } from '../src/automod/rules.js';
import { health } from '../src/health.js';
import { protectionScore } from '../src/stats.js';
import { ACTIONS, CHANNEL_TARGETS, LIMITS, TOGGLES, getByPath } from '../src/settings-schema.js';
import { applySettingsForm } from '../src/web/forms.js';
import { escapeHtml } from '../src/web/pages.js';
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
const fakeGuild = {
  id: 'guild-1',
  ownerId: 'owner-1',
  members: { me: { id: 'bot-1', roles: { highest: { position: 5 } } } },
};
assert.equal(canAssignRole(fakeGuild, { id: 'role-1', managed: false, position: 4 }), true);
assert.equal(canAssignRole(fakeGuild, { id: 'role-2', managed: false, position: 5 }), false);
assert.equal(canAssignRole(fakeGuild, { id: 'guild-1', managed: false, position: 0 }), false);
assert.equal(canAssignRole(fakeGuild, { id: 'role-3', managed: true, position: 1 }), false);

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

console.log(`ok: ${commands.length} commands, automod rules, settings form, community tools and health checks pass`);
