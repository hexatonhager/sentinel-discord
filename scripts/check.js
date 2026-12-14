import assert from 'node:assert/strict';
import { commandData } from '../src/commands/index.js';
import { DEFAULT_SETTINGS, mergeDefaults } from '../src/store.js';
import { checkMessage, resetHistory } from '../src/automod/rules.js';
import { health } from '../src/health.js';
import { protectionScore } from '../src/stats.js';

const commands = commandData();
assert.ok(commands.length >= 8, 'expected at least 8 commands');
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

console.log(`ok: ${commands.length} commands, automod rules and health checks pass`);
