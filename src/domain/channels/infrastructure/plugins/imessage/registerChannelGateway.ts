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
  },
  surface: IMESSAGE_SURFACE,
}));
