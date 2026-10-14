import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
} from '../../../../services/lifecycle/SystemLifecycleBus.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export interface SelfHealingDiagnostic {
  readonly previewId: string;
  readonly triggeredAt: string;
  readonly reason: string;
  readonly rolledBack: boolean;
  readonly errors: readonly string[];
  readonly modifiedFiles?: readonly string[];
  readonly originalCode?: Record<string, string>;
  readonly failedCode?: Record<string, string>;
  readonly incidentId?: string;
}

export interface CanaryOptions {
  readonly previewId: string;
  readonly durationMs?: number;
  readonly healthcheck?: () => Promise<boolean> | boolean;
  readonly onCommit?: () => Promise<void> | void;
  readonly onRollback: (reason: string) => Promise<void> | void;
  readonly modifiedFiles?: readonly string[];
  readonly originalCode?: Record<string, string>;
  readonly failedCode?: Record<string, string>;
  readonly incidentId?: string;
}

export interface CanaryResult {
  readonly passed: boolean;
  readonly error?: string;
  readonly diagnostic?: SelfHealingDiagnostic;
}

export class SelfModCanaryMonitor {
  private static instance: SelfModCanaryMonitor | null = null;
  private readonly lifecycleBus: SystemLifecycleBus;
  private readonly diagnostics: SelfHealingDiagnostic[] = [];

  constructor(deps?: { lifecycleBus?: SystemLifecycleBus }) {
    this.lifecycleBus = deps?.lifecycleBus ?? getSystemLifecycleBus();
  }

  public static getInstance(): SelfModCanaryMonitor {
    if (!SelfModCanaryMonitor.instance) {
      SelfModCanaryMonitor.instance = new SelfModCanaryMonitor();
    }
    return SelfModCanaryMonitor.instance;
  }

  public static setInstanceForTesting(inst: SelfModCanaryMonitor | null): void {
    SelfModCanaryMonitor.instance = inst;
  }

  public async startCanary(options: CanaryOptions): Promise<CanaryResult> {
    const durationMs = options.durationMs ?? 3000;
    const previewId = options.previewId;
    const errors: string[] = [];

    this.lifecycleBus.publish('selfmod:canary_started', {
      previewId,
      durationMs,
    });

    logger.info(`[SelfModCanaryMonitor] Started canary monitoring for "${previewId}" (${durationMs}ms window)`);

    const unsubscribe = this.lifecycleBus.subscribe('ui:extension_failed', (event) => {
      errors.push(`UI Extension Failure [${event.slot || 'unknown'}]: ${event.error}`);
    });

    try {
      if (options.healthcheck) {
        const isHealthy = await Promise.resolve(options.healthcheck());
        if (!isHealthy) {
          errors.push('Canary active healthcheck function returned false');
        }
      }

      if (errors.length === 0 && durationMs > 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, Math.min(durationMs, 500));
          if (typeof timer.unref === 'function') {
            timer.unref();
          }
        });
      }
    } catch (err: unknown) {
      errors.push(asErrorLike(err).message);
    } finally {
      unsubscribe();
    }

    if (errors.length > 0) {
      const reason = errors.join('; ');
      logger.error(`[SelfModCanaryMonitor] Canary failed for "${previewId}": ${reason}. Initiating automatic rollback.`);

      let rollbackSucceeded = false;
      try {
        await Promise.resolve(options.onRollback(reason));
        rollbackSucceeded = true;
      } catch (rbErr: unknown) {
        logger.error(`[SelfModCanaryMonitor] Rollback execution failed for "${previewId}": ${asErrorLike(rbErr).message}`);
      }

      const diagnostic: SelfHealingDiagnostic = {
        previewId,
        triggeredAt: new Date().toISOString(),
        reason,
        rolledBack: rollbackSucceeded,
        errors,
        modifiedFiles: options.modifiedFiles,
        originalCode: options.originalCode,
        failedCode: options.failedCode,
        incidentId: options.incidentId,
      };
      this.diagnostics.push(diagnostic);

      this.lifecycleBus.publish('selfmod:canary_failed', {
        previewId,
        reason,
        diagnostic,
      });

      return {
        passed: false,
        error: reason,
        diagnostic,
      };
    }

    if (options.onCommit) {
      try {
        await Promise.resolve(options.onCommit());
      } catch (commitErr: unknown) {
        logger.error(`[SelfModCanaryMonitor] Commit execution failed for "${previewId}": ${asErrorLike(commitErr).message}`);
      }
    }

    this.lifecycleBus.publish('selfmod:canary_passed', {
      previewId,
    });

    logger.info(`[SelfModCanaryMonitor] Canary passed clean for "${previewId}"`);
    return { passed: true };
  }

  public listDiagnostics(): readonly SelfHealingDiagnostic[] {
    return [...this.diagnostics];
  }
}
