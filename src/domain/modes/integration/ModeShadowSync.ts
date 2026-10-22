/**
 * ModeShadowSync — rollout steps 1–2 machinery (MIGRATION-MAP §2).
 *
 * Dual-write: whenever the modern system commits an effective tier, the same
 * tier is written into the legacy ModeManager so every existing ModeGuard
 * check keeps enforcing exactly what the composer computed. After each
 * write the sync verifies the sink — a mismatch is logged as a divergence,
 * never swallowed. Shadow compare: the legacy tier can be compared against a
 * modern session without writing, for step-1 observation.
 */
import type { ModeEventBus } from '../ModeEventBus.js';
import type { SecurityTier } from '../SecurityTier.js';
import { ModeDivergenceLog } from './ModeDivergenceLog.js';

export interface LegacyModeSink {
  /** The tier the legacy ModeManager currently enforces. */
  getTier(): SecurityTier;
  /** Mirror a tier into the legacy ModeManager (compat during migration). */
  setTier(tier: SecurityTier, actor: string): void;
}

export class ModeShadowSync {
  constructor(
    private readonly bus: ModeEventBus,
    private readonly legacy: LegacyModeSink,
    private readonly divergence: ModeDivergenceLog,
  ) {}

  /**
   * Subscribe to committed effective tiers and dual-write them into the
   * legacy sink. Returns the unsubscribe handle.
   */
  attach(): () => void {
    return this.bus.subscribe('mode.effective_changed', (event) => {
      const modernTier = event.payload.effective.tier;
      const before = this.legacy.getTier();
      if (before === modernTier) return;
      try {
        this.legacy.setTier(modernTier, `mode-shadow:${event.sessionId || 'catalog'}`);
      } catch (error) {
        this.divergence.add({
          sessionId: event.sessionId,
          at: new Date().toISOString(),
          legacyTier: before,
          modernTier,
          source: 'dual-write-verify',
          detail: `dual-write threw: ${error instanceof Error ? error.message : String(error)}`,
        });
        return;
      }
      const after = this.legacy.getTier();
      if (after !== modernTier) {
        this.divergence.add({
          sessionId: event.sessionId,
          at: new Date().toISOString(),
          legacyTier: after,
          modernTier,
          source: 'dual-write-verify',
          detail: 'legacy sink did not observe the dual-written tier',
        });
      }
    });
  }

  /**
   * Step-1 shadow compare: read-only, never writes. Any gap between what the
   * legacy system enforces and what the composer computed is recorded.
   */
  compare(sessionId: string, modernTier: SecurityTier, expectedDetail = ''): void {
    const legacyTier = this.legacy.getTier();
    if (legacyTier !== modernTier) {
      this.divergence.add({
        sessionId,
        at: new Date().toISOString(),
        legacyTier,
        modernTier,
        source: 'shadow-compare',
        detail: expectedDetail,
      });
    }
  }
}
