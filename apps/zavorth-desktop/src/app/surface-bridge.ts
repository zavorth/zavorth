import type {
  CompanionBridgeApi,
  IntroRevealBridgeApi,
  IslandBridgeApi,
  PetOverlayBridgeApi,
  QuickEntryBridgeApi,
  VoiceBridgeApi,
  WakeIndicatorBridgeApi,
} from '../core/contracts/global.js';

export interface SurfaceDesktopWindowApi {
  readonly skipIntro?: boolean;
  readonly island?: IslandBridgeApi;
  readonly quickEntry?: QuickEntryBridgeApi;
  readonly companion?: CompanionBridgeApi;
  readonly petOverlay?: PetOverlayBridgeApi;
  readonly introReveal?: IntroRevealBridgeApi;
  readonly wakeIndicator?: WakeIndicatorBridgeApi;
  readonly voice?: VoiceBridgeApi;
  readonly requestMicrophoneAccess?: () => Promise<boolean>;
}

export function getSurfaceDesktopApi(): SurfaceDesktopWindowApi | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return (window as unknown as { readonly zavorthDesktop?: SurfaceDesktopWindowApi }).zavorthDesktop;
}
