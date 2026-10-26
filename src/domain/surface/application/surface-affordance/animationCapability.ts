/**
 * Animation capability resolution — the single place where "can this surface
 * animate?" is answered.
 *
 * The answer comes from the central surface profile registry (declared
 * affordances, live evidence, mod-registered profiles), never from a channel
 * name list. A channel that is unknown, unregistered, or mid-adoption gets a
 * fail-closed answer: no animation, with the reason recorded.
 */

import { resolveSurfaceProfileForChannel } from './SurfaceProfileRegistry.js';
import { supportsAnimatedEntrance } from './SurfaceCapabilityPredicates.js';

export type SurfaceAnimationCapability = {
  readonly animatedEntrance: boolean;
  /** Where the answer came from: a registered profile, or the fail-closed default. */
  readonly source: 'profile' | 'unknown';
  readonly profileId: string | null;
};

export function resolveSurfaceAnimationCapability(
  channel?: string | null,
): SurfaceAnimationCapability {
  const normalized = String(channel ?? '').trim();
  const profile = normalized ? resolveSurfaceProfileForChannel(normalized) : null;
  if (!profile) {
    return { animatedEntrance: false, source: 'unknown', profileId: null };
  }
  return {
    animatedEntrance: supportsAnimatedEntrance(profile),
    source: 'profile',
    profileId: profile.id,
  };
}
