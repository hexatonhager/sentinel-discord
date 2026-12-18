import { store } from '../store.js';
import { log } from '../logger.js';
import { normalizeTrigger } from './util.js';

const logger = log.child('autoresponder');

export async function answerMessage(message) {
  if (!message.inGuild() || message.author.bot || !message.content) return;
  const settings = store.settings(message.guild.id);
  if (settings.autoResponses.length === 0) return;

  const key = normalizeTrigger(message.content);
  if (!key) return;
  const match = settings.autoResponses.find((item) => normalizeTrigger(item.trigger) === key);
  if (!match) return;

  await message
    .reply({ content: match.response, allowedMentions: { parse: [] } })
    .catch((error) => logger.debug(`Could not answer auto responder: ${error.message}`));
}
