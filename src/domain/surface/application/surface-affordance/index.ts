export {
  getSurfacePresetDefinition,
  listSurfacePresetIds,
  resolveAffordances,
  isAffordanceStateEnabled,
  type SurfacePresetDefinition,
} from './SurfaceAffordancePresets.js';

export {
  registerSurfaceProfile,
  getSurfaceProfile,
  listSurfaceProfiles,
  resolveSurfaceProfileForChannel,
  findSurfaceProfileForChannel,
  resetSurfaceProfileRegistryForTests,
  isAffordanceEnabled,
  getAffordanceLimits,
  normalizeChannelId,
  snapshotBuiltinProfile,
  isSurfaceAffordanceEnabled,
} from './SurfaceProfileRegistry.js';

/**
 * Removed channel snapshots: `TELEGRAM_SURFACE_PROFILE`,
 * `DISCORD_SURFACE_PROFILE`, `SLACK_SURFACE_PROFILE` and
 * `SIGNAL_SURFACE_PROFILE`.
 *
 * @deprecated Channel profiles are no longer import-time snapshots. Every
 * channel plugin declares its own surface and registration adopts it; resolve
 * a channel profile at use time with `resolveSurfaceProfileForChannel(id)`.
 */
export {
  WEB_SURFACE_PROFILE,
  CLI_SURFACE_PROFILE,
  PLAIN_SURFACE_PROFILE,
  RICH_SELECT_SURFACE_PROFILE,
  listBuiltinSurfaceProfiles,
} from './SurfaceProfiles.js';

export { surfaceProfileToLegacySupport } from './channelCapabilityBridge.js';

export {
  resolveSurfaceExperiencePresentation,
  type SurfaceExperiencePresentation,
} from './SurfaceExperiencePresentationCatalog.js';

export type {
  SurfaceAffordanceId,
  SurfaceAffordanceLimit,
  SurfaceAffordanceState,
  SurfaceAffordanceMap,
  SurfaceProfilePresetId,
  SurfaceChannelId,
  SurfaceProfile,
  RegisterSurfaceProfileInput,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';

export {
  SURFACE_AFFORDANCE_CONTRACT_VERSION,
  SURFACE_AFFORDANCE_IDS,
  SURFACE_CHANNEL_IDS,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';

export {
  SurfaceAffordancePortRegistry,
  isChannelReactionSupported,
  type SurfaceReactionPort,
  type ApplyReactionInput,
  type ApplyReactionResult,
  type SurfaceReactionMode,
} from './SurfaceReactionPort.js';

