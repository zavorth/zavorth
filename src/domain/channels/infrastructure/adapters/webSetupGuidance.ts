/**
 * Web setup guidance declaration.
 *
 * The web channel owns its operator action hint copy. It has no setup
 * env vars: the web surface is always present in the control plane.
 * Central services consult this declaration through the setup guidance
 * registry and never name the channel.
 */

import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const webSetupGuidance: ChannelSetupGuidance = {
  channelId: 'web',
  envVars: [],
  actionHint: {
    '*': {
      ready: 'Open the remote app or use /sessionspawn web to open a derived session.',
    },
  },
};
