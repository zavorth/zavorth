/**
 * Twilio capability descriptor — the honest surface profile. A telephone:
 * inbound calls through a signed webhook and a wss media stream into the
 * duplex voice engine; replies are spoken on the live call.
 */

import type { SurfacePlatformDescriptor } from '../../gateway/ChannelGatewayRegistry.js';
import type { SurfaceReadinessResult } from '../../../../../contracts/surface/SurfaceAffordanceContract.js';

export const twilioCapabilityDescriptor: SurfacePlatformDescriptor = {
  id: 'twilio',
  label: 'Twilio',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 4096,
  supportsMedia: false,
  supportsInteractiveApprovals: false,
  transportType: 'webhook',
  supportsMessageEditing: false,
  supportsDrafts: false,
  sensory: {
    modalities: ['voice_duplex'],
  },
  boot: {
    progressStage: 'twilio-gateway',
  },
  probeReadiness: (env = process.env) => {
    const configured = Boolean(
      String(env.TWILIO_ACCOUNT_SID ?? '').trim()
        && String(env.TWILIO_AUTH_TOKEN ?? '').trim()
        && String(env.TWILIO_PHONE_NUMBER ?? '').trim(),
    );
    return {
      ready: configured,
      status: configured ? 'pass' : 'warn',
      reason: configured
        ? 'Twilio voice webhook and media stream are configured.'
        : 'Twilio is not configured in this runtime.',
      impact: configured
        ? 'Inbound phone calls bridge into governed duplex voice sessions.'
        : 'The agent cannot take phone calls.',
      mode: configured ? 'live' : 'unavailable',
      fixCommand: 'zavorth channels twilio',
    } as SurfaceReadinessResult & { impact?: string };
  },
};
