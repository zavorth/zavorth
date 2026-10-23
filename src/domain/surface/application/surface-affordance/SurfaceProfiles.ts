/**
 * Named builtin surface profiles for callers/tests.
 * Backed by SurfaceProfileRegistry — do not fork capability truth here.
 *
 * Channel profiles are NOT snapshotted here: a channel plugin declares its
 * surface and the registry adopts it at registration. Snapshotting a channel
 * at import time would couple module loading to plugin boot order and throw
 * for any process that imports the surface layer before its channels.
 */

import type { SurfaceProfile } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import {
  isSurfaceAffordanceEnabled,
  listSurfaceProfiles,
  resolveSurfaceProfileForChannel,
  snapshotBuiltinProfile,
} from './SurfaceProfileRegistry.js';

export const WEB_SURFACE_PROFILE: SurfaceProfile = snapshotBuiltinProfile('web');
export const CLI_SURFACE_PROFILE: SurfaceProfile = snapshotBuiltinProfile('cli');
export const PLAIN_SURFACE_PROFILE: SurfaceProfile = snapshotBuiltinProfile('plain');
export const RICH_SELECT_SURFACE_PROFILE: SurfaceProfile = snapshotBuiltinProfile('rich-select');

export function listBuiltinSurfaceProfiles(): SurfaceProfile[] {
  return listSurfaceProfiles();
}

export { resolveSurfaceProfileForChannel, isSurfaceAffordanceEnabled };
