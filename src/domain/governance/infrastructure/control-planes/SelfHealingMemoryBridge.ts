import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
  type SystemLifecycleEventHandler,
} from '../lifecycle/SystemLifecycleBus.js';
import type { ZavorthMemoryConsolidator } from '../../../memory/application/ZavorthMemoryConsolidator.js';
import type { LearnedSelfHealingLesson } from './AutonomousSelfHealingCoordinator.js';
import { logger } from '../../../../logger.js';

export interface SelfHealingMemoryBridgeOptions {
  readonly lifecycleBus?: SystemLifecycleBus;
  readonly consolidator: ZavorthMemoryConsolidator;
  readonly autoStart?: boolean;
}

export class SelfHealingMemoryBridge {
  private readonly lifecycleBus: SystemLifecycleBus;
  private readonly consolidator: ZavorthMemoryConsolidator;
  private unsubscribe: (() => void) | null = null;
  private isListening = false;

  constructor(options: SelfHealingMemoryBridgeOptions) {
    this.lifecycleBus = options.lifecycleBus ?? getSystemLifecycleBus();
    this.consolidator = options.consolidator;

    if (options.autoStart !== false) {
      this.start();
    }
  }

  public start(): void {
    if (this.isListening) {
      return;
    }

    const handler: SystemLifecycleEventHandler<'selfmod:auto_heal_succeeded'> = async (payload) => {
      const lesson = payload.lesson as LearnedSelfHealingLesson | undefined;
      if (!lesson) {
        logger.debug(
          '[SelfHealingMemoryBridge] Received auto_heal_succeeded without lesson details, skipping memory consolidation',
        );
        return;
      }

      try {
        await this.consolidator.recordSelfHealingLesson({
          incidentId: lesson.incidentId,
          affectedFiles: lesson.affectedFiles,
          rootCauseError: lesson.rootCauseError,
          appliedFixExplanation: lesson.appliedFixExplanation,
          timestamp: lesson.timestamp,
          workspace: lesson.workspace,
        });
      } catch (err: unknown) {
        logger.warn('[SelfHealingMemoryBridge] Failed to record self-healing lesson in consolidator', {
          incidentId: lesson.incidentId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    };

    this.unsubscribe = this.lifecycleBus.subscribe('selfmod:auto_heal_succeeded', handler);
    this.isListening = true;
    logger.info('[SelfHealingMemoryBridge] Listening for "selfmod:auto_heal_succeeded" to consolidate lessons');
  }

  public stop(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.isListening = false;
  }
}
