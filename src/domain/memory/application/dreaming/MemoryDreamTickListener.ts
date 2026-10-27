import type { SchedulerTickListener } from '../../../execution/application/services/scheduler/SchedulerContracts.js';
import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import type { ZavorthMemoryLearningLoopService } from '../ZavorthMemoryLearningLoopService.js';
import { MemoryDreamService, type DreamConsolidator } from './MemoryDreamService.js';
import { MEMORY_DREAM_POLICY } from './dreamPolicy.js';

type TickRuntime = {
  memoryLoop: ZavorthMemoryLearningLoopService;
  now?: () => Date;
  consolidator?: DreamConsolidator;
  sweepIntervalHours?: number;
};

/**
 * Scheduler-tick host for the memory dream: a lightweight cadence check on
 * every tick, a full promotion sweep only when the interval elapses. The
 * last-sweep timestamp is durable state in the memory loop itself. A dream
 * failure never breaks the scheduler tick: it logs and returns.
 */
export function createMemoryDreamTickListener(runtime: TickRuntime): SchedulerTickListener {
  const intervalHours = runtime.sweepIntervalHours ?? MEMORY_DREAM_POLICY.sweepIntervalHours;
  const intervalMs = intervalHours * 60 * 60 * 1000;

  return async (tickNow: Date): Promise<void> => {
    try {
      const state = await runtime.memoryLoop.listEntries('persistent', { sinceIso: null, limit: 2000 });
      const last = state.find((entry) => entry.key === MEMORY_DREAM_POLICY.stateKey);
      if (last) {
        const elapsed = tickNow.getTime() - new Date(last.updatedAt).getTime();
        if (Number.isFinite(elapsed) && elapsed < intervalMs) {
          return;
        }
      }

      const report = await new MemoryDreamService({
        memoryLoop: runtime.memoryLoop,
        now: () => tickNow,
        consolidator: runtime.consolidator,
        embedText: runtime.memoryLoop.semanticSearchSeam
          ? (text) => runtime.memoryLoop.semanticSearchSeam!.embedText(text)
          : undefined,
      }).sweep();

      await runtime.memoryLoop.remember({
        layer: 'persistent',
        key: MEMORY_DREAM_POLICY.stateKey,
        content: report.sweptAt,
        userId: null,
        sessionId: null,
        workspace: null,
        source: 'memory-dream-state',
        confidence: 1,
        risk: 'low',
        metadata: { originClass: 'system', promotedFromSession: false, sweepPromotions: report.promotions.length },
      });

      if (report.promotions.length > 0 || report.blockedByOrigin.length > 0) {
        logger.info(
          `[memory-dream] sweep promoted ${report.promotions.length}, blocked ${report.blockedByOrigin.length} by origin, skipped ${report.skippedAsDurable.length} durable`,
        );
      }
    } catch (error: unknown) {
      logger.warn('[memory-dream] sweep failed; the next tick retries', error);
    }
  };
}
