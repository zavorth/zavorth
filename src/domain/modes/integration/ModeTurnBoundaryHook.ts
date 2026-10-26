/**
 * ModeTurnBoundaryHook — the runtime seam where turns end (PLAN §12.5).
 *
 * The execution runtime calls afterTurnCompletion(sessionId) once a turn
 * finishes; the hook commits any staged switch BEFORE the next model request.
 * Failures are recorded and surfaced — the hook never throws into the host's
 * execution path, and a failed commit leaves the session exactly where it
 * was (fail-closed), with the reason visible in the report.
 */
import type { ModeSwitchService } from '../../../../packages/code/shared/src/modes/ModeSwitchService.js';
import type { SecurityTier } from '../../../../packages/code/shared/src/modes/SecurityTier.js';
import type { ModeDivergenceLog } from './ModeDivergenceLog.js';

export interface TurnBoundaryOutcome {
  readonly sessionId: string;
  readonly committed: boolean;
  readonly currentMode: string | null;
  readonly tier: SecurityTier | null;
  readonly error?: string;
}

export class ModeTurnBoundaryHook {
  constructor(
    private readonly switchService: ModeSwitchService,
    private readonly divergence: ModeDivergenceLog | undefined = undefined,
  ) {}

  async afterTurnCompletion(sessionId: string | null | undefined): Promise<TurnBoundaryOutcome> {
    if (!sessionId) {
      return { sessionId: '', committed: false, currentMode: null, tier: null };
    }
    try {
      const state = this.switchService.applyPendingAtTurnBoundary(sessionId);
      return {
        sessionId,
        committed: state.pendingSwitch === null,
        currentMode: state.currentMode,
        tier: state.effective?.tier ?? null,
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.divergence?.add({
        sessionId,
        at: new Date().toISOString(),
        globalTier: null,
        composedTier: null,
        source: 'turn-boundary',
        detail: `turn-boundary commit failed: ${detail}`,
      });
      // Fail closed: the pending switch stays pending (or expires by TTL); the
      // session keeps its current mode. The error is reported, never thrown
      // into the host's execution path.
      const state = this.switchService.getState(sessionId);
      return {
        sessionId,
        committed: false,
        currentMode: state.currentMode,
        tier: state.effective?.tier ?? null,
        error: detail,
      };
    }
  }
}
