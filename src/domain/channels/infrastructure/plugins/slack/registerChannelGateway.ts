/**
 * Canonical self-registration for slack (plugin-first, rm -rf safe).
 * Importing this module registers the slack channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { SlackGateway } from './SlackGateway.js';
import { SlackChannelGateway } from './wiring/slackChannelWiring.js';
import { slackDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { configBackedRepairPolicy } from '../../../application/plugins/channelRepairPolicy.js';
import { SLACK_LABEL, SLACK_SURFACE } from './surfaceDeclaration.js';

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "slack",
    "manifestVersion": 1,
    "label": SLACK_LABEL,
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
      "maxMessageLength": 4000
    },
    "credentials": [
      {
        "name": "bot token",
        "envRef": "SLACK_BOT_TOKEN",
        "required": false
      },
      {
        "name": "webhook",
        "envRef": "SLACK_WEBHOOK_URL",
        "required": false
      }
    ]
  },
  module: {
  descriptor: slackDescriptor,
  createGateway: (options) => new SlackGateway(options as never),
  createSurfaceGateway: (context) => new SlackChannelGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.slackWebhookUrl || '').trim()),
  // The channel's doctor on call.
  repairPolicy: configBackedRepairPolicy({
    channelId: 'slack',
    isConfigured: () => Boolean(String(config.slackWebhookUrl || '').trim()),
    readyHint: 'Slack webhook configured. Ready to send messages.',
    setupHint: 'Slack is not configured.',
  }),
  },
  surface: SLACK_SURFACE,
}));
