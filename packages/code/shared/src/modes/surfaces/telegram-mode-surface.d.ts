/**
 * Telegram surface — the §14.5 cleanup target.
 *
 * `/modes` lists the shared catalog; `/mode <id>` builds a ModeCommand and
 * calls ModeSwitchService; approval flows through the central pending state.
 * Telegram keeps NO own mode list, NO own permission, NO own audit, NO own
 * state and NO own switch logic — this class exists to prove it.
 */
import { BaseModeSurface } from '../ModeSurfaceAdapter.js';
import type { ModeRegistry } from '../ModeRegistry.js';
import type { ModeSwitchService } from '../ModeSwitchService.js';
import type { ModeEventBus } from '../ModeEventBus.js';
import type { ModeCommand } from '../ModeState.js';
export declare class TelegramModeSurface extends BaseModeSurface {
    readonly surfaceId = "telegram";
    constructor(switchService: ModeSwitchService, registry: ModeRegistry, bus: ModeEventBus);
    /** `/modes` — renders the shared catalog (§14.5). */
    renderModes(): string;
    /** `/mode <id> [reason]` — becomes a ModeCommand, nothing more (§14.5). */
    parseModeCommand(sessionId: string, input: string, requestedBy?: string): ModeCommand;
}
//# sourceMappingURL=telegram-mode-surface.d.ts.map