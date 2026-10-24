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

export class DesktopModeSurface extends BaseModeSurface {
  readonly surfaceId = 'desktop';

  constructor(
    switchService: ModeSwitchService,
    registry: ModeRegistry,
    bus: ModeEventBus,
  ) {
    super(switchService, registry, bus);
  }

  /** The HUD payload — all fields derived from the shared ModeState. */
  hud(sessionId: string): DesktopModeHud {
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
  async approveInline(requestId: string, actor: string): Promise<ModeState> {
    const result = await this.approve(requestId, { approved: true, actor });
    return result.state;
  }
}
