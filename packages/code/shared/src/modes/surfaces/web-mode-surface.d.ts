/**
 * Web console surface — same contract, same ModeState, no logic of its own
 * (§12.1). Rendering is JSON projections the web client can serialize.
 */
import { BaseModeSurface } from '../ModeSurfaceAdapter.js';
import type { ModeRegistry } from '../ModeRegistry.js';
import type { ModeSwitchService } from '../ModeSwitchService.js';
import type { ModeEventBus } from '../ModeEventBus.js';
export declare class WebModeSurface extends BaseModeSurface {
    readonly surfaceId = "web";
    constructor(switchService: ModeSwitchService, registry: ModeRegistry, bus: ModeEventBus);
    /** REST-shaped state payload (§16.1 preview) — a projection, never a copy. */
    statePayload(sessionId: string): Record<string, unknown>;
}
//# sourceMappingURL=web-mode-surface.d.ts.map