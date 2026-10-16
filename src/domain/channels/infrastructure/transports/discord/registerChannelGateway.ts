/**
 * Canonical self-registration for discord (plugin-first, rm -rf safe).
 * Importing this module registers the discord channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../config/index.js';
import { DiscordGateway } from './DiscordGateway.js';
import { DiscordChannelGateway } from './wiring/DiscordChannelGateway.js';
import { DiscordBridgeGateway } from './index.js';
import { discordDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'discord',
  descriptor: discordDescriptor,
  createGateway: (options) => new DiscordGateway(options as never),
  // Discord surface policy: native token boots the canonical channel facade,
  // tokenless boots fall back to the bridge gateway. The policy is owned by
  // the channel module, never by the bootstrap.
  createSurfaceGateway: (context) => {
    const ctx = context as { coreOrchestrator: unknown; foundation: { agentGateway: unknown; logRepo: unknown } };
    return config.discordBotToken
      ? new DiscordChannelGateway(ctx.coreOrchestrator as never)
      : new DiscordBridgeGateway({
          broker: ctx.coreOrchestrator,
          agentGateway: ctx.foundation.agentGateway,
          logRepo: ctx.foundation.logRepo,
        } as never);
  },
  isConfigured: () => Boolean(String(config.discordWebhookUrl || '').trim()),
});
