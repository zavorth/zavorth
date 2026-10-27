/**
 * Canonical self-registration for instagram (plugin-first, rm -rf safe).
 * Importing this module registers the instagram channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { InstagramGateway } from '../../../../../domain/channels/infrastructure/plugins/instagram/InstagramGateway.js';
import { instagramDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { configBackedRepairPolicy } from '../../../application/plugins/channelRepairPolicy.js';
import { INSTAGRAM_LABEL, INSTAGRAM_SURFACE } from './surfaceDeclaration.js';

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "instagram",
    "manifestVersion": 1,
    "label": INSTAGRAM_LABEL,
    "capabilities": {
      "sendMessage": true,
      "editMessages": false,
      "reactToMessages": false,
      "interactiveApprovals": false,
      "mediaAttachments": true,
      "webhookIngress": false,
      "sessionManagement": false
    },
    "limits": {
      "maxMessageLength": 1000
    },
    "credentials": [
      {
        "name": "access token",
        "envRef": "INSTAGRAM_ACCESS_TOKEN",
        "required": true
      }
    ]
  },
  module: {
  descriptor: instagramDescriptor,
  createGateway: (options) => new InstagramGateway(options as never),
  createSurfaceGateway: (context) => new InstagramGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.instagramAccessToken || '').trim()),
  // The channel's doctor on call.
  repairPolicy: configBackedRepairPolicy({
    channelId: 'instagram',
    isConfigured: () => Boolean(String(config.instagramAccessToken || '').trim()),
    readyHint: 'Instagram access token detected. Ready to send messages.',
    setupHint: 'Instagram is not configured.',
  }),
  },
  surface: INSTAGRAM_SURFACE,
}));
