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
import type { ModeCommand, ModeState } from '../ModeState.js';
import { ModeSpecError } from '../ModeSpec.js';

export class CliModeSurface extends BaseModeSurface {
  readonly surfaceId = 'cli';

  constructor(
    switchService: ModeSwitchService,
    registry: ModeRegistry,
    bus: ModeEventBus,
  ) {
    super(switchService, registry, bus);
  }

  /** `/mode current` — the one-line mode indicator. */
  renderCurrent(sessionId: string): string {
    const state = this.getState(sessionId);
    const tier = state.effective?.tier ?? 'none';
    const pending = state.pendingSwitch ? ` (pending: ${state.pendingSwitch.target})` : '';
    return `/mode current: ${state.currentMode} [${tier}]${pending}`;
  }

  /** `/mode list` — catalog as numbered lines. */
  renderList(): string {
    const lines = this.listModes().map((view, index) => {
      const ui = view.ui ? ` ${view.ui.icon}` : '';
      return `${index + 1}. ${view.id} - ${view.name}${ui} (${view.status})`;
    });
    return [`/mode list:`, ...lines].join('\n');
  }

  /** Parses the §12.1 text commands into ModeCommands; unknown input throws. */
  parseCommand(sessionId: string, input: string, requestedBy = 'user:cli'): ModeCommand {
    const parts = input.trim().split(/\s+/);
    if (parts[0] !== '/mode' || parts.length < 2) {
      throw new ModeSpecError('INVALID_SPEC', `unrecognized command "${input}" — expected /mode <subcommand>`);
    }
    const sub = parts[1];
    if (sub === 'switch' && parts[2]) {
      return {
        type: 'switch',
        sessionId,
        targetModeId: parts[2],
        reason: parts.slice(3).join(' ') || undefined,
        expectedVersion: this.getState(sessionId).version,
        idempotencyKey: `cli:${input}:${this.getState(sessionId).version}`,
        requestedBy,
        auto: false,
        pinnedVersion: undefined,
      };
    }
    throw new ModeSpecError('INVALID_SPEC', `unsupported subcommand "${sub}"`);
  }
}
