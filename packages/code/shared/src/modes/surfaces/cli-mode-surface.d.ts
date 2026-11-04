/**
 * CLI/TUI surface — text commands over the shared contract (§12.1).
 *
 * Thin projection: parsing "/mode ..." input into ModeCommands and rendering
 * ModeState as text. No mode lists, permissions, or transitions of its own.
 */
import { BaseModeSurface } from '../ModeSurfaceAdapter.js';
import type { ModeRegistry } from '../ModeRegistry.js';
import type { ModeSwitchService } from '../ModeSwitchService.js';
import type { ModeEventBus } from '../ModeEventBus.js';
import type { ModeCommand } from '../ModeState.js';
export declare class CliModeSurface extends BaseModeSurface {
    readonly surfaceId = "cli";
    constructor(switchService: ModeSwitchService, registry: ModeRegistry, bus: ModeEventBus);
    /** `/mode current` — the one-line mode indicator. */
    renderCurrent(sessionId: string): string;
    /** `/mode list` — catalog as numbered lines. */
    renderList(): string;
    /** Parses the §12.1 text commands into ModeCommands; unknown input throws. */
    parseCommand(sessionId: string, input: string, requestedBy?: string): ModeCommand;
}
//# sourceMappingURL=cli-mode-surface.d.ts.map