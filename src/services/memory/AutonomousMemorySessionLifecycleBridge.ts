/**
 * Autonomous Memory Session Lifecycle Bridge.
 * Listens to session lifecycle events and automatically triggers
 * background autonomous memory consolidation when a session terminates.
 */

import { SessionPersistenceService } from '../../storage/SessionPersistenceService.js';
import { AutonomousMemoryConsolidationService } from './AutonomousMemoryConsolidationService.js';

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

    this.activeUnsubscribe = SessionPersistenceService.onLifecycle((event, _session) => {
      if (event === 'closed') {
        if (this.isConsolidating) return;
        this.isConsolidating = true;

        setImmediate(() => {
          try {
            consolidator.consolidate({ maxSessionsToScan: 5 });
          } catch {
            // Graceful degradation: never crash runtime on background consolidation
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
