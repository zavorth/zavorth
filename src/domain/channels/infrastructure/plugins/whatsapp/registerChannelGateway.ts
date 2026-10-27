/**
 * Canonical self-registration for whatsapp (plugin-first, rm -rf safe).
 * Importing this module registers the whatsapp channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { WhatsAppGateway } from './WhatsAppGateway.js';
import { WhatsAppChannelGateway } from './wiring/whatsappChannelWiring.js';
import { whatsappDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { configBackedRepairPolicy } from '../../../application/plugins/channelRepairPolicy.js';
import { WHATSAPP_LABEL, WHATSAPP_SURFACE } from './surfaceDeclaration.js';

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "whatsapp",
    "manifestVersion": 1,
    "label": WHATSAPP_LABEL,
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
      "maxMessageLength": 4096
    },
    "credentials": []
  },
  module: {
  descriptor: whatsappDescriptor,
  createGateway: (options) => new WhatsAppGateway(options as never),
  createSurfaceGateway: (context) => new WhatsAppChannelGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.whatsappBridgeUrl || '').trim() || String(config.whatsappWebhookUrl || '').trim()),
  // The channel's doctor on call.
  repairPolicy: configBackedRepairPolicy({
    channelId: 'whatsapp',
    isConfigured: () => Boolean(String(config.whatsappBridgeUrl || '').trim() || String(config.whatsappWebhookUrl || '').trim()),
    readyHint: 'WhatsApp delivery (bridge or Cloud API) is configured.',
    setupHint: 'WhatsApp is not configured.',
  }),
  },
  surface: WHATSAPP_SURFACE,
}));
