/**
 * SurfaceDispatchDefaultsService — channel-agnostic dispatch identity defaults.
 *
 * Reads the dispatch identity vocabulary (linkedBy / verificationMethod)
 * declared by each channel in its surface profile metadata. Central
 * orchestrators consult this broker instead of naming channels; a new channel
 * declares its own defaults in its profile and works with zero changes here.
 */

import { resolveSurfaceProfileForChannel } from '../domain/surface/application/surface-affordance/SurfaceProfileRegistry.js';

type DispatchIdentityDefaults = {
  linkedBy: string;
  verificationMethod: string;
};

function readDispatchDefaults(platform: string): Partial<DispatchIdentityDefaults> | null {
  const profile = resolveSurfaceProfileForChannel(String(platform || '').trim().toLowerCase());
  const metadata = profile.metadata as
    | { dispatchLinkedBy?: string; dispatchVerificationMethod?: string }
    | undefined;
  if (!metadata) return null;
  return {
    linkedBy: metadata.dispatchLinkedBy,
    verificationMethod: metadata.dispatchVerificationMethod,
  };
}

/** Declared dispatch linkedBy for a channel, or the generic template fallback. */
export function surfaceDispatchLinkedBy(platform: string): string {
  const declared = readDispatchDefaults(platform)?.linkedBy;
  if (declared) return declared;
  return `${platform}-runtime`;
}

/** Declared dispatch verificationMethod for a channel, or the generic fallback. */
export function surfaceDispatchVerificationMethod(platform: string): string {
  const declared = readDispatchDefaults(platform)?.verificationMethod;
  if (declared) return declared;
  return 'runtime-trust';
}
