/**
 * Desktop surface — the primary UI (§12.1): mode picker, current-mode
 * indicator, pending-switch indicator, inline approval.
 *
 * Thin projection over the shared contract; the picker renders ModeView[],
 * the indicator renders ModeState, approval buttons call decide().
 */
import { BaseModeSurface } from '../ModeSurfaceAdapter.js';
export class DesktopModeSurface extends BaseModeSurface {
    surfaceId = 'desktop';
    constructor(switchService, registry, bus) {
        super(switchService, registry, bus);
    }
    /** The HUD payload — all fields derived from the shared ModeState. */
    hud(sessionId) {
        const state = this.getState(sessionId);
        const spec = this.listModes().find((view) => view.id === state.currentMode);
        const pending = state.pendingSwitch
            ? `${state.pendingSwitch.approved ? 'approved' : 'awaiting approval'}: ${state.pendingSwitch.target}`
            : null;
        return {
            label: spec?.name ?? state.currentMode ?? 'none',
            color: spec?.ui?.color ?? '#9CA3AF',
            icon: spec?.ui?.icon ?? 'circle',
            tier: state.effective?.tier ?? 'none',
            pendingLabel: pending,
        };
    }
    /** Inline approval shortcut for the desktop dialog (§12.1). */
    async approveInline(requestId, actor) {
        const result = await this.approve(requestId, { approved: true, actor });
        return result.state;
    }
}
//# sourceMappingURL=desktop-mode-surface.js.map