/**
 * Canonical self-registration for teams (plugin-first, rm -rf safe).
 * Importing this module registers the teams channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { TeamsGateway } from '../../../../../domain/channels/infrastructure/plugins/teams/TeamsGateway.js';
import { teamsDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { configBackedRepairPolicy } from '../../../application/plugins/channelRepairPolicy.js';
import { TEAMS_LABEL, TEAMS_SURFACE } from './surfaceDeclaration.js';

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "teams",
    "manifestVersion": 1,
    "label": TEAMS_LABEL,
    "capabilities": {
      "sendMessage": true,
      "editMessages": true,
      "reactToMessages": false,
      "interactiveApprovals": true,
      "mediaAttachments": true,
      "webhookIngress": true,
      "sessionManagement": false
    },
    "limits": {
      "maxMessageLength": 4000
    },
    "credentials": [
      {
        "name": "app id",
        "envRef": "TEAMS_APP_ID",
        "required": false
      },
      {
        "name": "webhook",
        "envRef": "TEAMS_WEBHOOK_URL",
        "required": false
      }
    ]
  },
  module: {
  descriptor: teamsDescriptor,
  createGateway: (options) => new TeamsGateway(options as never),
  createSurfaceGateway: (context) => new TeamsGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.teamsWebhookUrl || '').trim()),
  // The channel's doctor on call.
  repairPolicy: configBackedRepairPolicy({
    channelId: 'teams',
    isConfigured: () => Boolean(String(config.teamsWebhookUrl || '').trim()),
    readyHint: 'Microsoft Teams webhook configured. Ready to send messages.',
    setupHint: 'Microsoft Teams is not configured.',
  }),
  },
  surface: TEAMS_SURFACE,
}));
