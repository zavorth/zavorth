import type { UniversalReplyPortKind } from '../../../../runtime/agent/UniversalAgentRuntimeTypes.js';
import { findSurfaceProfileForChannel } from '../../../surface/application/surface-affordance/SurfaceProfileRegistry.js';

export type ChannelReplyCapabilities = {
  kind: UniversalReplyPortKind;
  /** Reply text cap in characters: the channel's declared limit, or the safe baseline. */
  maxTextLength: number;
};

/** Safe default for ports whose channel has no adopted surface profile. */
const BASELINE_MAX_TEXT_LENGTH = 4_000;

export type ChannelReplyCapabilitiesOverride = Partial<ChannelReplyCapabilities>;

/**
 * Reply-side capability lookup.
 *
 * There is no per-channel table here: the declared reply limit comes from the
 * channel's adopted surface profile (registration adopts plugin declarations),
 * and ports without an adopted profile get the safe baseline. Composition may
 * still override a port explicitly.
 */
export class ChannelCapabilityMatrix {
  private readonly overrides: Partial<Record<UniversalReplyPortKind, ChannelReplyCapabilitiesOverride>>;

  constructor(
    overrides: Partial<Record<UniversalReplyPortKind, ChannelReplyCapabilitiesOverride>> = {},
  ) {
    this.overrides = overrides;
  }

  public get(kind: UniversalReplyPortKind): ChannelReplyCapabilities {
    const surface = findSurfaceProfileForChannel(kind);
    const declared = surface?.limits?.maxTextLength;
    return {
      kind,
      maxTextLength: declared && declared > 0 ? declared : BASELINE_MAX_TEXT_LENGTH,
      ...(this.overrides[kind] || {}),
    };
  }
}
