/**
 * Web console surface — same contract, same ModeState, no logic of its own
 * (§12.1). Rendering is JSON projections the web client can serialize.
 */
import { BaseModeSurface } from '../ModeSurfaceAdapter.js';
import type { ModeRegistry } from '../ModeRegistry.js';
import type { ModeSwitchService } from '../ModeSwitchService.js';
import type { ModeEventBus } from '../ModeEventBus.js';
import type { ModeState } from '../ModeState.js';

export class WebModeSurface extends BaseModeSurface {
  readonly surfaceId = 'web';

  constructor(
    switchService: ModeSwitchService,
    registry: ModeRegistry,
    bus: ModeEventBus,
  ) {
    super(switchService, registry, bus);
  }

  /** REST-shaped state payload (§16.1 preview) — a projection, never a copy. */
  statePayload(sessionId: string): Record<string, unknown> {
    const state: ModeState = this.getState(sessionId);
    return {
      sessionId: state.sessionId,
      currentMode: state.currentMode,
      effectiveTier: state.effective?.tier ?? null,
      effectiveCapabilities: state.effective?.capabilities ?? [],
      pendingSwitch: state.pendingSwitch
        ? {
            requestId: state.pendingSwitch.requestId,
            target: state.pendingSwitch.target,
            approvalRequired: state.pendingSwitch.approvalRequired,
            approved: state.pendingSwitch.approved,
          }
        : null,
      version: state.version,
    };
  }
}
