import type { RegisterSurfaceProfileInput } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import type { ChannelPluginSurfaceDeclaration } from './ChannelPluginContract.js';

/**
 * Maps a channel's declared surface onto the registry's registration input.
 *
 * There is exactly one mapping: plugin adoption and any declaration-only
 * bootstrap (the test harness) produce identical profiles, so a channel cannot
 * render differently depending on how it was loaded.
 */
export function toSurfaceProfileRegistration(
  channelId: string,
  label: string,
  declaration: ChannelPluginSurfaceDeclaration,
): RegisterSurfaceProfileInput {
  const hasOverrides = Boolean(
    declaration.affordances
    || declaration.limits
    || declaration.fallbackOrder
    || declaration.renderTarget
    || declaration.nativeMode
    || declaration.metadata,
  );

  return {
    id: channelId,
    label,
    ...(declaration.preset ? { preset: declaration.preset } : {}),
    ...(hasOverrides
      ? {
          overrides: {
            ...(declaration.affordances ? { affordances: declaration.affordances } : {}),
            ...(declaration.limits ? { limits: declaration.limits } : {}),
            ...(declaration.fallbackOrder
              ? { fallbackOrder: [...declaration.fallbackOrder] }
              : {}),
            ...(declaration.renderTarget ? { renderTarget: declaration.renderTarget } : {}),
            ...(declaration.nativeMode ? { nativeMode: declaration.nativeMode } : {}),
            ...(declaration.metadata ? { metadata: declaration.metadata } : {}),
          },
        }
      : {}),
  };
}
