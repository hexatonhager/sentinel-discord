import { Events, MessageFlags } from 'discord.js';
import { log } from '../logger.js';
import { health } from '../health.js';
import { farewellMember, welcomeMember } from './greetings.js';
import { answerMessage } from './autoresponder.js';
import { handleRoleMenuSelect } from './rolemenu.js';
import { handlePollButton } from './polls.js';
import { setupTempVoice, sweepTempRooms } from './tempvoice.js';
import { setupMusic } from './music.js';

const logger = log.child('features');

export function setupFeatures(client) {
  client.on(Events.GuildMemberAdd, (member) => {
    welcomeMember(member).catch((error) => {
      health.recordError();
      logger.warn(`Welcome handler failed: ${error.stack ?? error.message}`);
    });
  });

  client.on(Events.GuildMemberRemove, (member) => {
    farewellMember(member).catch((error) => {
      health.recordError();
      logger.warn(`Leave handler failed: ${error.stack ?? error.message}`);
    });
  });

  client.on(Events.MessageCreate, (message) => {
    answerMessage(message).catch((error) => {
      health.recordError();
      logger.warn(`Auto responder failed: ${error.stack ?? error.message}`);
    });
  });

  client.on(Events.InteractionCreate, (interaction) => {
    if (interaction.isButton() && interaction.customId.startsWith('poll:')) {
      health.record('commands');
      handlePollButton(interaction).catch(async (error) => {
        health.recordError();
        logger.error(`Poll button failed: ${error.stack ?? error.message}`);
        const payload = { content: 'That poll button failed. The error was logged.', flags: MessageFlags.Ephemeral };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      });
      return;
    }
    if (!interaction.isStringSelectMenu() || !interaction.customId.startsWith('rolemenu:')) return;
    health.record('commands');
    handleRoleMenuSelect(interaction).catch(async (error) => {
      health.recordError();
      logger.error(`Role menu failed: ${error.stack ?? error.message}`);
      const payload = { content: 'That role menu failed. The error was logged.', flags: MessageFlags.Ephemeral };
      if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
      else await interaction.reply(payload).catch(() => {});
    });
  });

  setupTempVoice(client);
  setupMusic(client);

  client.once(Events.ClientReady, () => {
    sweepTempRooms(client).catch((error) => logger.warn(`Temp room sweep failed: ${error.message}`));
  });
}
