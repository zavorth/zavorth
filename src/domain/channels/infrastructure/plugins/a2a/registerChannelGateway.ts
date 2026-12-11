/**
 * Canonical self-registration for the a2a channel (plugin-first, rm -rf safe).
 * Importing this module registers the A2A channel gateway module. Deleting
 * this folder removes the channel from the next scan with zero compile-time
 * impact.
 */

import { A2aGateway, type A2aGatewayOptions } from './A2aGateway.js';
import { a2aCapabilityDescriptor } from './a2aCapabilityDescriptor.js';
import { a2aSetupGuidance } from './a2aSetupGuidance.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { readA2aEnvironment } from './a2aEnvironmentConfig.js';
import { A2A_LABEL, A2A_SURFACE } from './surfaceDeclaration.js';
import { getChannelSetupGuidanceRegistry } from '../../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

// The channel's own setup guidance — self-registered, no central table.
getChannelSetupGuidanceRegistry().register(a2aSetupGuidance as unknown as ChannelSetupGuidance);

const a2aPlugin = defineChannelPlugin({
  manifest: {
    id: 'a2a',
    manifestVersion: 1,
    label: A2A_LABEL,
    capabilities: {
      sendMessage: true,
      editMessages: false,
      reactToMessages: false,
      interactiveApprovals: false,
      mediaAttachments: false,
      webhookIngress: true,
      sessionManagement: false,
    },
    limits: {
      maxMessageLength: 32768,
    },
    credentials: [
      {
        name: 'advertised URL',
        envRef: 'A2A_ADVERTISED_URL',
        required: true,
      },
      {
        name: 'inbound token',
        envRef: 'A2A_INBOUND_TOKEN',
        required: true,
      },
    ],
  },
  module: {
    createGateway: (options) => new A2aGateway(options as A2aGatewayOptions),
    isConfigured: () => {
      try {
        return readA2aEnvironment() !== null;
      } catch {
        return false;
      }
    },
    descriptor: a2aCapabilityDescriptor,
    // The channel's doctor on call — born with the package, like every
    // channel that declares one. The central harness consults the registry.
    repairPolicy: {
      inspect: () => {
        const configured = readA2aEnvironment() !== null;
        return {
          status: configured ? 'healthy' : 'not_applicable',
          summary: configured
            ? 'A2A peer endpoint is configured and registered.'
            : 'A2A is not configured in this runtime.',
          recommendedActions: configured
            ? []
            : ['Set A2A_ADVERTISED_URL and A2A_INBOUND_TOKEN to join the agent network.'],
          nextStep: configured ? null : 'zavorth channels a2a',
        };
      },
    },
  },
  surface: A2A_SURFACE,
});

getChannelPluginRegistry().registerChannelPlugin(a2aPlugin);
