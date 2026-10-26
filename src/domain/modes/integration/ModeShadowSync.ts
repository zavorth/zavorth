/**
 * ModeShadowSync — the dual-write between the mode system and the global tier.
 *
 * Whenever the mode system commits an effective tier, the same tier is
 * written into the global tier state (the sink the ExecutionGateway's guard
 * enforces), so gateway, executors and terminal tools all keep enforcing
 * exactly what the composer computed. After each write the sync verifies the
 * sink — a mismatch is logged as a divergence, never swallowed.
 */
import type { ModeEventBus } from '../../../../packages/code/shared/src/modes/ModeEventBus.js';
import type { SecurityTier } from '../../../../packages/code/shared/src/modes/SecurityTier.js';
import { ModeDivergenceLog } from './ModeDivergenceLog.js';

export interface TierSink {
  /** The tier the global tier state currently enforces. */
  getTier(): SecurityTier;
  /** Mirror a tier into the global tier state. */
  setTier(tier: SecurityTier, actor: string): void;
}

export class ModeShadowSync {
  constructor(
    private readonly bus: ModeEventBus,
    private readonly globalTier: TierSink,
    private readonly divergence: ModeDivergenceLog,
  ) {}

  /**
   * Subscribe to committed effective tiers and dual-write them into the
   * global tier state. Returns the unsubscribe handle.
   */
  attach(): () => void {
    return this.bus.subscribe('mode.effective_changed', (event) => {
      const composedTier = event.payload.effective.tier;
      const before = this.globalTier.getTier();
      if (before === composedTier) return;
      try {
        this.globalTier.setTier(composedTier, `mode-shadow:${event.sessionId || 'catalog'}`);
      } catch (error) {
        this.divergence.add({
          sessionId: event.sessionId,
          at: new Date().toISOString(),
          globalTier: before,
          composedTier,
          source: 'dual-write-verify',
          detail: `dual-write threw: ${error instanceof Error ? error.message : String(error)}`,
        });
        return;
      }
      const after = this.globalTier.getTier();
      if (after !== composedTier) {
        this.divergence.add({
          sessionId: event.sessionId,
          at: new Date().toISOString(),
          globalTier: after,
          composedTier,
          source: 'dual-write-verify',
          detail: 'global tier state did not observe the dual-written tier',
        });
      }
    });
  }
}
