/**
 * Autonomous Memory Session Lifecycle Bridge.
 * Listens to session lifecycle events and automatically triggers
 * background autonomous memory consolidation when a session terminates.
 */

import { SessionPersistenceService } from '../../../../storage/SessionPersistenceService.js';
import { AutonomousMemoryConsolidationService } from './AutonomousMemoryConsolidationService.js';
import { ZavorthComposeParserService } from '../../../../domain/surface/application/services/compose/ZavorthComposeParserService.js';
import { logger } from '../../../../logger.js';

export class AutonomousMemorySessionLifecycleBridge {
  private static activeUnsubscribe: (() => void) | null = null;
  private static isConsolidating = false;

  /**
   * Initializes the lifecycle listener to automatically trigger memory consolidation on session close.
   */
  public static initialize(projectRoot = process.cwd()): () => void {
    if (this.activeUnsubscribe) {
      return this.activeUnsubscribe;
    }

    const consolidator = new AutonomousMemoryConsolidationService({ projectRoot });

    this.activeUnsubscribe = SessionPersistenceService.onLifecycle((event, session) => {
      if (event === 'closed') {
        const composeConfig = ZavorthComposeParserService.getActiveConfig();
        const autoOnSessionClose = composeConfig?.services.memory?.consolidation?.autoOnSessionClose ?? true;
        if (!autoOnSessionClose) {
          return;
        }

        if (this.isConsolidating) return;
        this.isConsolidating = true;

        const minConfidence = composeConfig?.services.memory?.consolidation?.minConfidence ?? 0.7;
        const maxSessionsToScan = composeConfig?.services.memory?.consolidation?.intervalSessions ?? 5;

        setImmediate(() => {
          try {
            const report = consolidator.consolidate({ maxSessionsToScan, minConfidence });
            logger.info('[AutonomousMemory] Background memory consolidation completed on session close', {
              sessionId: session.id,
              factsExtracted: report.factsExtracted.length,
              newRulesPersisted: report.newRulesPersisted,
            });
          } catch (err: unknown) {
            logger.warn('[AutonomousMemory] Background consolidation failed', {
              error: err instanceof Error ? err.message : String(err),
            });
          } finally {
            this.isConsolidating = false;
          }
        });
      }
    });

    return this.activeUnsubscribe;
  }

  /**
   * Teardown the lifecycle hook.
   */
  public static teardown(): void {
    if (this.activeUnsubscribe) {
      this.activeUnsubscribe();
      this.activeUnsubscribe = null;
    }
    this.isConsolidating = false;
  }
}
