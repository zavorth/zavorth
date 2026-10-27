/**
 * Canonical self-registration for discord (plugin-first, rm -rf safe).
 * Importing this module registers the discord channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { DiscordGateway } from './DiscordGateway.js';
import { DiscordGatewayRepairFlowService } from './DiscordGatewayRepairFlowService.js';
import { DiscordChannelGateway } from './wiring/discordChannelWiring.js';
import { DiscordBridgeGateway } from './DiscordBridgeGateway.js';
;
import { discordDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { DISCORD_LABEL, DISCORD_SURFACE } from './surfaceDeclaration.js';

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "discord",
    "manifestVersion": 1,
    "label": DISCORD_LABEL,
    "capabilities": {
      "sendMessage": true,
      "editMessages": true,
      "reactToMessages": true,
      "interactiveApprovals": true,
      "mediaAttachments": true,
      "webhookIngress": true,
      "sessionManagement": true
    },
    "limits": {
      "maxMessageLength": 2000
    },
    "credentials": [
      {
        "name": "bot token",
        "envRef": "DISCORD_BOT_TOKEN",
        "required": false
      },
      {
        "name": "webhook",
        "envRef": "DISCORD_WEBHOOK_URL",
        "required": false
      }
    ]
  },
  module: {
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
  // The channel's doctor on call: the repair flow is a plugin-owned policy
  // the central harness consults through the registry — no external file
  // imports this package's internals to diagnose Discord anymore.
  repairPolicy: {
    inspect: (snapshot?: unknown) =>
      new DiscordGatewayRepairFlowService({
        capabilityLifecycleStateFile: config.capabilityLifecycleStateFile,
      }).inspect(snapshot as never),
  },
  },
  surface: DISCORD_SURFACE,
}));
