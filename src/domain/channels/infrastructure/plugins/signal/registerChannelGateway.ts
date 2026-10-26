/**
 * Canonical self-registration for signal (plugin-first, rm -rf safe).
 * Importing this module registers the signal channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { SignalGateway } from '../../../../../domain/channels/infrastructure/plugins/signal/SignalGateway.js';
import { signalDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { SIGNAL_LABEL, SIGNAL_SURFACE } from './surfaceDeclaration.js';

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "signal",
    "manifestVersion": 1,
    "label": SIGNAL_LABEL,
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
    "credentials": [
      {
        "name": "account",
        "envRef": "SIGNAL_ACCOUNT_NUMBER",
        "required": true
      }
    ]
  },
  module: {
  descriptor: signalDescriptor,
  createGateway: (options) => new SignalGateway(options as never),
  createSurfaceGateway: (context) => new SignalGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.signalJsonRpcUrl || '').trim() || String(config.signalCliPath || '').trim()),
  },
  surface: SIGNAL_SURFACE,
}));
