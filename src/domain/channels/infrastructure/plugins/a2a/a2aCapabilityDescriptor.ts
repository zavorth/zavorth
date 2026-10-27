/**
 * A2A capability descriptor — the honest surface profile the registry
 * adopts at registration. The A2A network is machine-to-machine: it
 * carries text tasks, streams state, and delivers completed artifacts.
 */

import type { SurfacePlatformDescriptor } from '../../../gateway/ChannelGatewayRegistry.js';
import type { SurfaceReadinessResult } from '../../../../../contracts/surface/SurfaceAffordanceContract.js';

export const a2aCapabilityDescriptor: SurfacePlatformDescriptor = {
  id: 'a2a',
  label: 'A2A',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 32768,
  supportsMedia: false,
  supportsInteractiveApprovals: false,
  transportType: 'jsonrpc-http',
  supportsMessageEditing: false,
  supportsDrafts: false,
  sensory: {
    modalities: ['streaming_text'],
  },
  boot: {
    progressStage: 'a2a-gateway',
  },
  probeReadiness: (env = process.env) => {
    const hasUrl = Boolean(String(env.A2A_ADVERTISED_URL ?? '').trim());
    const hasToken = Boolean(String(env.A2A_INBOUND_TOKEN ?? '').trim());
    const ready = hasUrl && hasToken;
    return {
      ready,
      status: ready ? 'pass' : 'warn',
      reason: ready
        ? 'A2A advertised URL and inbound token detected.'
        : hasUrl
          ? 'A2A advertised URL detected without the inbound token.'
          : 'A2A is not configured.',
      impact: ready
        ? 'Foreign A2A agents can submit governed tasks to this runtime.'
        : 'The agent cannot participate in the A2A peer network.',
      mode: ready ? 'live' : hasUrl ? 'degraded' : 'unavailable',
      fixCommand: 'zavorth channels a2a',
    } as SurfaceReadinessResult & { impact?: string };
  },
};
