/**
 * Canonical self-registration for the x channel (plugin-first, rm -rf safe).
 * Importing this module registers the X channel gateway module. Deleting
 * this folder removes the channel from the next scan with zero compile-time
 * impact.
 */

import { XGateway, readXEnvironment, type XGatewayOptions } from './XGateway.js';
import { xCapabilityDescriptor } from './xCapabilityDescriptor.js';
import { xSetupGuidance } from './xSetupGuidance.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { X_LABEL, X_SURFACE } from './surfaceDeclaration.js';
import { getChannelSetupGuidanceRegistry } from '../../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

// The channel's own setup guidance — self-registered, no central table.
getChannelSetupGuidanceRegistry().register(xSetupGuidance as unknown as ChannelSetupGuidance);

const xPlugin = defineChannelPlugin({
  manifest: {
    id: 'x',
    manifestVersion: 1,
    label: X_LABEL,
    capabilities: {
      sendMessage: true,
      editMessages: false,
      reactToMessages: false,
      interactiveApprovals: false,
      mediaAttachments: false,
      webhookIngress: false,
      sessionManagement: false,
    },
    limits: {
      maxMessageLength: 280,
    },
    credentials: [
      {
        name: 'bearer token',
        envRef: 'X_BEARER_TOKEN',
        required: true,
      },
      {
        name: 'API key',
        envRef: 'X_API_KEY',
        required: false,
      },
      {
        name: 'API secret',
        envRef: 'X_API_SECRET',
        required: false,
      },
      {
        name: 'access token',
        envRef: 'X_ACCESS_TOKEN',
        required: false,
      },
      {
        name: 'access token secret',
        envRef: 'X_ACCESS_TOKEN_SECRET',
        required: false,
      },
    ],
  },
  module: {
    createGateway: (options) => new XGateway(options as XGatewayOptions),
    isConfigured: () => {
      try {
        return readXEnvironment() !== null;
      } catch {
        return false;
      }
    },
    descriptor: xCapabilityDescriptor,
    // The channel's doctor on call — born with the package.
    repairPolicy: {
      inspect: () => {
        const environment = readXEnvironment();
        if (!environment) {
          return {
            status: 'not_applicable' as const,
            summary: 'X is not configured in this runtime.',
            recommendedActions: [],
            nextStep: 'zavorth channels x',
          };
        }
        const canPost = Boolean(environment.apiKey && environment.apiSecret && environment.accessToken && environment.accessTokenSecret);
        return {
          status: canPost ? ('healthy' as const) : ('attention' as const),
          summary: canPost
            ? 'X mentions read and reply post are configured.'
            : 'X mentions read configured; replies need the OAuth 1.0a user context.',
          recommendedActions: canPost ? [] : ['Set X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN and X_ACCESS_TOKEN_SECRET to enable replies.'],
          nextStep: canPost ? null : 'zavorth channels x',
        };
      },
    },
  },
  surface: X_SURFACE,
});

export const X_CHANNEL_PLUGIN = xPlugin;
getChannelPluginRegistry().registerChannelPlugin(xPlugin);
