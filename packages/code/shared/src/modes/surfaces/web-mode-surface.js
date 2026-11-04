/**
 * Web console surface — same contract, same ModeState, no logic of its own
 * (§12.1). Rendering is JSON projections the web client can serialize.
 */
import { BaseModeSurface } from '../ModeSurfaceAdapter.js';
export class WebModeSurface extends BaseModeSurface {
    surfaceId = 'web';
    constructor(switchService, registry, bus) {
        super(switchService, registry, bus);
    }
    /** REST-shaped state payload (§16.1 preview) — a projection, never a copy. */
    statePayload(sessionId) {
        const state = this.getState(sessionId);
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
//# sourceMappingURL=web-mode-surface.js.map