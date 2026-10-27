/**
 * Canonical self-registration for imessage (plugin-first, rm -rf safe).
 * Importing this module registers the imessage channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { IMessageGateway } from '../../../../../domain/channels/infrastructure/plugins/imessage/IMessageGateway.js';
import { imessageDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { configBackedRepairPolicy } from '../../../application/plugins/channelRepairPolicy.js';
import { IMESSAGE_LABEL, IMESSAGE_SURFACE } from './surfaceDeclaration.js';

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "imessage",
    "manifestVersion": 1,
    "label": IMESSAGE_LABEL,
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
      "maxMessageLength": 4000
    },
    "credentials": []
  },
  module: {
  descriptor: imessageDescriptor,
  createGateway: (options) => new IMessageGateway(options as never),
  createSurfaceGateway: (context) => new IMessageGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.imessageBridgeUrl || '').trim() || String(config.imessageBridgeScript || '').trim()),
  // The channel's doctor on call.
  repairPolicy: configBackedRepairPolicy({
    channelId: 'imessage',
    isConfigured: () => Boolean(String(config.imessageBridgeUrl || '').trim() || String(config.imessageBridgeScript || '').trim()),
    readyHint: 'The iMessage Mac bridge is configured.',
    setupHint: 'iMessage is not configured (needs the Mac bridge).',
  }),
  },
  surface: IMESSAGE_SURFACE,
}));
