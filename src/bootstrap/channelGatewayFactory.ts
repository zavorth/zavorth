/**
 * Channel gateway factory (surface composition sub-module).
 *
 * Builds the full channel-gateway map for the surface runtime so the surface
 * composition root stays within the composition-root import ceiling. Each
 * gateway is a channel transport owned by its wiring module.
 */

import { DiscordBridgeGateway } from '../domain/channels/infrastructure/transports/discord/index.js';
import { WhatsAppChannelGateway } from './whatsappChannelWiring.js';
import { InstagramGateway } from '../gateways/channels/instagram/index.js';
import { SlackChannelGateway } from './slackChannelWiring.js';
import { DiscordChannelGateway } from './discordChannelWiring.js';
import { SignalGateway } from '../gateways/channels/signal/index.js';
import { IMessageGateway } from '../gateways/channels/imessage/index.js';
import { TeamsGateway } from '../gateways/channels/teams/index.js';
import { EmailGateway } from '../gateways/channels/email/index.js';
import type { CoreOrchestrator } from '../core/CoreOrchestrator.js';
import type { BotGateway } from '../domain/channels/infrastructure/transports/telegram/BotGateway.js';
import type { BootstrapFoundation } from './bootstrapTypes.js';
import type { SurfaceGatewayMap } from './bootstrapTypes.js';

export function buildSurfaceGateways(
  coreOrchestrator: CoreOrchestrator,
  foundation: BootstrapFoundation,
  botGateway: BotGateway,
  discordBotToken?: string | null,
): SurfaceGatewayMap {
  return {
    telegram: botGateway,
    discord: discordBotToken
      ? new DiscordChannelGateway(coreOrchestrator)
      : new DiscordBridgeGateway({
          broker: coreOrchestrator,
          agentGateway: foundation.agentGateway,
          logRepo: foundation.logRepo,
        }),
    whatsapp: new WhatsAppChannelGateway(coreOrchestrator),
    instagram: new InstagramGateway(coreOrchestrator),
    slack: new SlackChannelGateway(coreOrchestrator),
    signal: new SignalGateway(coreOrchestrator),
    imessage: new IMessageGateway(coreOrchestrator),
    teams: new TeamsGateway(coreOrchestrator),
    email: new EmailGateway(coreOrchestrator),
  };
}
