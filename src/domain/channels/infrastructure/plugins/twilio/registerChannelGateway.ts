/**
 * Canonical self-registration for the twilio channel (plugin-first, rm -rf safe).
 * Importing this module registers the Twilio channel gateway module. Deleting
 * this folder removes the channel from the next scan with zero compile-time
 * impact.
 */

import { TwilioGateway, type TwilioGatewayOptions } from './TwilioGateway.js';
import { twilioCapabilityDescriptor } from './twilioCapabilityDescriptor.js';
import { twilioSetupGuidance } from './twilioSetupGuidance.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { configBackedRepairPolicy } from '../../../application/plugins/channelRepairPolicy.js';
import { readTwilioEnvironment } from './twilioEnvironmentConfig.js';
import { TWILIO_LABEL, TWILIO_SURFACE } from './surfaceDeclaration.js';
import { getChannelSetupGuidanceRegistry } from '../../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';

// The channel's own setup guidance — self-registered, no central table.
getChannelSetupGuidanceRegistry().register(twilioSetupGuidance);

const twilioPlugin = defineChannelPlugin({
  manifest: {
    id: 'twilio',
    manifestVersion: 1,
    label: TWILIO_LABEL,
    summary: 'The telephone channel: inbound phone calls bridge into the duplex voice engine as governed sessions.',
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
      maxMessageLength: 4096,
    },
    credentials: [
      {
        name: 'account SID',
        envRef: 'TWILIO_ACCOUNT_SID',
        required: true,
      },
      {
        name: 'auth token',
        envRef: 'TWILIO_AUTH_TOKEN',
        required: true,
      },
      {
        name: 'phone number',
        envRef: 'TWILIO_PHONE_NUMBER',
        required: true,
      },
    ],
  },
  module: {
    createGateway: (options) => new TwilioGateway(options as TwilioGatewayOptions),
    isConfigured: () => {
      try {
        return readTwilioEnvironment() !== null;
      } catch {
        return false;
      }
    },
    descriptor: twilioCapabilityDescriptor,
    // The channel's doctor on call — born with the package: the honest
    // three-state diagnosis over the Twilio environment, no fabrication.
    repairPolicy: configBackedRepairPolicy({
      channelId: 'twilio',
      isConfigured: () => readTwilioEnvironment() !== null,
      readyHint: 'Twilio voice webhook and media stream are configured; inbound calls are governed sessions.',
      setupHint: 'Twilio is not configured in this runtime.',
    }),
  },
  surface: TWILIO_SURFACE,
});

getChannelPluginRegistry().registerChannelPlugin(twilioPlugin);
