/**
 * Telegram surface — the §14.5 cleanup target.
 *
 * `/modes` lists the shared catalog; `/mode <id>` builds a ModeCommand and
 * calls ModeSwitchService; approval flows through the central pending state.
 * Telegram keeps NO own mode list, NO own permission, NO own audit, NO own
 * state and NO own switch logic — this class exists to prove it.
 */
import { BaseModeSurface } from '../ModeSurfaceAdapter.js';
import { ModeSpecError } from '../ModeSpec.js';
export class TelegramModeSurface extends BaseModeSurface {
    surfaceId = 'telegram';
    constructor(switchService, registry, bus) {
        super(switchService, registry, bus);
    }
    /** `/modes` — renders the shared catalog (§14.5). */
    renderModes() {
        const lines = this.listModes().map((view) => `- ${view.id}: ${view.description}`);
        return ['/modes', ...lines].join('\n');
    }
    /** `/mode <id> [reason]` — becomes a ModeCommand, nothing more (§14.5). */
    parseModeCommand(sessionId, input, requestedBy = 'user:telegram') {
        const parts = input.trim().split(/\s+/);
        if (parts[0] !== '/mode' || !parts[1]) {
            throw new ModeSpecError('INVALID_SPEC', `unrecognized command "${input}" — expected /mode <id> [reason]`);
        }
        const state = this.getState(sessionId);
        return {
            type: 'switch',
            sessionId,
            targetModeId: parts[1],
            reason: parts.slice(2).join(' ') || undefined,
            expectedVersion: state.version,
            idempotencyKey: `telegram:${input}:${state.version}`,
            requestedBy,
            auto: false,
            pinnedVersion: undefined,
        };
    }
}
//# sourceMappingURL=telegram-mode-surface.js.map