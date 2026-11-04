/**
 * Desktop surface — the primary UI (§12.1): mode picker, current-mode
 * indicator, pending-switch indicator, inline approval.
 *
 * Thin projection over the shared contract; the picker renders ModeView[],
 * the indicator renders ModeState, approval buttons call decide().
 */
import { BaseModeSurface } from '../ModeSurfaceAdapter.js';
import type { ModeRegistry } from '../ModeRegistry.js';
import type { ModeSwitchService } from '../ModeSwitchService.js';
import type { ModeEventBus } from '../ModeEventBus.js';
import type { ModeState } from '../ModeState.js';
/** Widget-ready snapshot for the desktop HUD (§12.1 indicators). */
export interface DesktopModeHud {
    readonly label: string;
    readonly color: string;
    readonly icon: string;
    readonly tier: string;
    readonly pendingLabel: string | null;
}
export declare class DesktopModeSurface extends BaseModeSurface {
    readonly surfaceId = "desktop";
    constructor(switchService: ModeSwitchService, registry: ModeRegistry, bus: ModeEventBus);
    /** The HUD payload — all fields derived from the shared ModeState. */
    hud(sessionId: string): DesktopModeHud;
    /** Inline approval shortcut for the desktop dialog (§12.1). */
    approveInline(requestId: string, actor: string): Promise<ModeState>;
}
//# sourceMappingURL=desktop-mode-surface.d.ts.map