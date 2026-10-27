/**
 * X capability descriptor — the honest surface profile. Mentions polling
 * (read via bearer token) and public replies (post via OAuth 1.0a).
 */

import type { SurfacePlatformDescriptor } from '../../gateway/ChannelGatewayRegistry.js';
import type { SurfaceReadinessResult } from '../../../../../contracts/surface/SurfaceAffordanceContract.js';

export const xCapabilityDescriptor: SurfacePlatformDescriptor = {
  id: 'x',
  label: 'X',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 280,
  supportsMedia: false,
  supportsInteractiveApprovals: false,
  transportType: 'native-api',
  supportsMessageEditing: false,
  supportsDrafts: false,
  sensory: {
    modalities: ['streaming_text'],
  },
  boot: {
    progressStage: 'x-gateway',
  },
  probeReadiness: (env = process.env) => {
    const hasBearer = Boolean(String(env.X_BEARER_TOKEN ?? '').trim());
    const canPost = Boolean(
      String(env.X_API_KEY ?? '').trim()
      && String(env.X_API_SECRET ?? '').trim()
      && String(env.X_ACCESS_TOKEN ?? '').trim()
      && String(env.X_ACCESS_TOKEN_SECRET ?? '').trim(),
    );
    const ready = hasBearer;
    return {
      ready,
      status: ready ? (canPost ? 'pass' : 'warn') : 'warn',
      reason: hasBearer
        ? canPost
          ? 'X mentions read and reply post are configured.'
          : 'X mentions read configured; replies need the OAuth 1.0a user context.'
        : 'X is not configured.',
      impact: ready
        ? 'The agent can listen for public mentions and reply.'
        : 'The agent has no public face on X.',
      mode: hasBearer ? (canPost ? 'live' : 'degraded') : 'unavailable',
      fixCommand: 'zavorth channels x',
    } as SurfaceReadinessResult & { impact?: string };
  },
};
