import path from 'node:path';
import fs from 'node:fs';
import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
  type SystemLifecycleEventHandler,
} from '../lifecycle/SystemLifecycleBus.js';
import {
  SelfModCanaryMonitor,
  type SelfHealingDiagnostic,
} from './SelfModCanaryMonitor.js';
import { DynamicModuleHotLoader } from './DynamicModuleHotLoader.js';
import {
  SelfModificationValidationSandbox,
  type SandboxValidationChange,
  type ValidationReport,
} from '../self-modification/SelfModificationValidationSandbox.js';
import { createDefaultCognitiveSelfHealingSynthesizer } from './LlmCognitiveSelfHealingSynthesizer.js';
import { UiExtensionRegistry } from '../../../../domain/surface/ui-extensions/UiExtensionRegistry.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export interface AutonomousSelfHealingContext {
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly incidentId: string;
}

export type CognitiveSelfHealingSynthesizer = (
  diagnostic: SelfHealingDiagnostic,
  context: AutonomousSelfHealingContext,
) => Promise<{
  readonly changes: readonly SandboxValidationChange[];
  readonly explanation?: string;
}>;

export interface AutonomousSelfHealingCoordinatorOptions {
  readonly maxHealAttempts?: number;
  readonly cooldownMs?: number;
  readonly lifecycleBus?: SystemLifecycleBus;
  readonly sandbox?: SelfModificationValidationSandbox;
  readonly hotLoader?: DynamicModuleHotLoader;
  readonly canaryMonitor?: SelfModCanaryMonitor;
  readonly projectRoot?: string;
  readonly synthesizer?: CognitiveSelfHealingSynthesizer;
  readonly uiExtensionRegistry?: UiExtensionRegistry;
  readonly autoStart?: boolean;
}

export interface LearnedSelfHealingLesson {
  readonly incidentId: string;
  readonly affectedFiles: readonly string[];
  readonly rootCauseError: string;
  readonly appliedFixExplanation: string;
  readonly attempt: number;
  readonly timestamp: string;
  readonly workspace?: string;
}

export interface SelfHealingIncidentRecord {
  readonly incidentId: string;
  readonly previewId: string;
  readonly attempts: number;
  readonly status: 'active' | 'succeeded' | 'exhausted';
  readonly lastError?: string;
  readonly updatedAt: string;
}

export class AutonomousSelfHealingCoordinator {
  private static instance: AutonomousSelfHealingCoordinator | null = null;

  private readonly maxHealAttempts: number;
  private readonly cooldownMs: number;
  private readonly lifecycleBus: SystemLifecycleBus;
  private readonly sandbox: SelfModificationValidationSandbox;
  private readonly hotLoader: DynamicModuleHotLoader;
  private readonly canaryMonitor: SelfModCanaryMonitor;
  private readonly projectRoot: string;
  private synthesizer: CognitiveSelfHealingSynthesizer | null;

  private readonly uiExtensionRegistry: UiExtensionRegistry;
  private readonly incidentAttempts = new Map<string, number>();
  private readonly incidentTimestamps = new Map<string, number>();
  private readonly incidentRecords = new Map<string, SelfHealingIncidentRecord>();
  private readonly learnedLessons: LearnedSelfHealingLesson[] = [];
  private isListening = false;
  private unsubscribeCanaryFailed: (() => void) | null = null;
  private unsubscribeUiExtensionFailed: (() => void) | null = null;

  constructor(options?: AutonomousSelfHealingCoordinatorOptions) {
    this.maxHealAttempts = options?.maxHealAttempts ?? 2;
    this.cooldownMs = options?.cooldownMs ?? 300;
    this.lifecycleBus = options?.lifecycleBus ?? getSystemLifecycleBus();
    this.projectRoot = options?.projectRoot ?? process.cwd();
    this.sandbox = options?.sandbox ?? new SelfModificationValidationSandbox({ projectRoot: this.projectRoot });
    this.hotLoader = options?.hotLoader ?? DynamicModuleHotLoader.getInstance();
    this.canaryMonitor = options?.canaryMonitor ?? SelfModCanaryMonitor.getInstance();
    this.synthesizer = options?.synthesizer ?? createDefaultCognitiveSelfHealingSynthesizer({ projectRoot: this.projectRoot });
    this.uiExtensionRegistry = options?.uiExtensionRegistry ?? UiExtensionRegistry.getInstance();

    if (options?.autoStart !== false) {
      this.startListening();
    }
  }

  public static getInstance(options?: AutonomousSelfHealingCoordinatorOptions): AutonomousSelfHealingCoordinator {
    if (!AutonomousSelfHealingCoordinator.instance) {
      AutonomousSelfHealingCoordinator.instance = new AutonomousSelfHealingCoordinator(options);
    }
    return AutonomousSelfHealingCoordinator.instance;
  }

  public static setInstanceForTesting(inst: AutonomousSelfHealingCoordinator | null): void {
    if (AutonomousSelfHealingCoordinator.instance && AutonomousSelfHealingCoordinator.instance !== inst) {
      AutonomousSelfHealingCoordinator.instance.stopListening();
    }
    AutonomousSelfHealingCoordinator.instance = inst;
  }

  public setSynthesizer(synthesizer: CognitiveSelfHealingSynthesizer | null): void {
    this.synthesizer = synthesizer;
  }

  public getSynthesizer(): CognitiveSelfHealingSynthesizer | null {
    return this.synthesizer;
  }

  public getLearnedLessons(): readonly LearnedSelfHealingLesson[] {
    return [...this.learnedLessons];
  }

  public startListening(): void {
    if (this.isListening) {
      return;
    }
    const canaryHandler: SystemLifecycleEventHandler<'selfmod:canary_failed'> = (payload) => {
      void this.handleCanaryFailure(payload);
    };
    this.unsubscribeCanaryFailed = this.lifecycleBus.subscribe('selfmod:canary_failed', canaryHandler);

    const uiFailedHandler: SystemLifecycleEventHandler<'ui:extension_failed'> = (payload) => {
      void this.handleUiExtensionFailure(payload);
    };
    this.unsubscribeUiExtensionFailed = this.lifecycleBus.subscribe('ui:extension_failed', uiFailedHandler);

    this.isListening = true;
    logger.info('[AutonomousSelfHealingCoordinator] Started listening for "selfmod:canary_failed" and "ui:extension_failed" events');
  }

  public stopListening(): void {
    if (this.unsubscribeCanaryFailed) {
      this.unsubscribeCanaryFailed();
      this.unsubscribeCanaryFailed = null;
    }
    if (this.unsubscribeUiExtensionFailed) {
      this.unsubscribeUiExtensionFailed();
      this.unsubscribeUiExtensionFailed = null;
    }
    this.isListening = false;
  }

  public getIncidentAttempts(incidentId: string): number {
    return this.incidentAttempts.get(incidentId) ?? 0;
  }

  public getIncidentRecord(incidentId: string): SelfHealingIncidentRecord | undefined {
    return this.incidentRecords.get(incidentId);
  }

  public resetIncident(incidentId: string): void {
    this.incidentAttempts.delete(incidentId);
    this.incidentTimestamps.delete(incidentId);
  }

  public async handleCanaryFailure(payload: {
    readonly previewId: string;
    readonly reason: string;
    readonly diagnostic?: SelfHealingDiagnostic;
  }): Promise<boolean> {
    const diagnostic: SelfHealingDiagnostic = payload.diagnostic ?? {
      previewId: payload.previewId,
      triggeredAt: new Date().toISOString(),
      reason: payload.reason,
      rolledBack: true,
      errors: [payload.reason],
    };

    const incidentId = diagnostic.incidentId || diagnostic.previewId || 'incident-default';
    const currentAttempts = this.incidentAttempts.get(incidentId) ?? 0;

    // Circuit Breaker: prevent infinite self-healing loops
    if (currentAttempts >= this.maxHealAttempts) {
      const finalError = `Circuit breaker tripped for incident "${incidentId}": maximum attempts (${this.maxHealAttempts}) reached.`;
      logger.warn(`[AutonomousSelfHealingCoordinator] ${finalError}`);

      this.incidentRecords.set(incidentId, {
        incidentId,
        previewId: diagnostic.previewId,
        attempts: currentAttempts,
        status: 'exhausted',
        lastError: finalError,
        updatedAt: new Date().toISOString(),
      });

      this.lifecycleBus.publish('selfmod:auto_heal_exhausted', {
        incidentId,
        previewId: diagnostic.previewId,
        totalAttempts: currentAttempts,
        finalError,
      });
      return false;
    }

    // Cooldown check
    const lastTimestamp = this.incidentTimestamps.get(incidentId) ?? 0;
    const now = Date.now();
    const elapsed = now - lastTimestamp;
    if (currentAttempts > 0 && elapsed < this.cooldownMs) {
      const waitTime = this.cooldownMs - elapsed;
      logger.info(`[AutonomousSelfHealingCoordinator] Cooldown active for incident "${incidentId}". Waiting ${waitTime}ms`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, waitTime);
        if (typeof timer.unref === 'function') {
          timer.unref();
        }
      });
    }

    const nextAttempt = currentAttempts + 1;
    this.incidentAttempts.set(incidentId, nextAttempt);
    this.incidentTimestamps.set(incidentId, Date.now());

    this.incidentRecords.set(incidentId, {
      incidentId,
      previewId: diagnostic.previewId,
      attempts: nextAttempt,
      status: 'active',
      updatedAt: new Date().toISOString(),
    });

    logger.info(
      `[AutonomousSelfHealingCoordinator] Initiating auto-heal attempt ${nextAttempt}/${this.maxHealAttempts} for "${incidentId}"`,
    );

    this.lifecycleBus.publish('selfmod:auto_heal_started', {
      incidentId,
      previewId: diagnostic.previewId,
      attempt: nextAttempt,
      maxAttempts: this.maxHealAttempts,
      reason: diagnostic.reason,
    });

    if (!this.synthesizer) {
      const finalError = 'No cognitive synthesizer registered in AutonomousSelfHealingCoordinator.';
      logger.error(`[AutonomousSelfHealingCoordinator] ${finalError}`);

      this.incidentRecords.set(incidentId, {
        incidentId,
        previewId: diagnostic.previewId,
        attempts: nextAttempt,
        status: 'exhausted',
        lastError: finalError,
        updatedAt: new Date().toISOString(),
      });

      this.lifecycleBus.publish('selfmod:auto_heal_exhausted', {
        incidentId,
        previewId: diagnostic.previewId,
        totalAttempts: nextAttempt,
        finalError,
      });
      return false;
    }

    try {
      // 1. Cognitive Autonomous Synthesis
      const synthesis = await this.synthesizer(diagnostic, {
        attempt: nextAttempt,
        maxAttempts: this.maxHealAttempts,
        incidentId,
      });

      if (!synthesis.changes || synthesis.changes.length === 0) {
        throw new Error('Synthesizer returned empty patch changes.');
      }

      // 2. Mandatory Pre-Application Validation in Sandbox (tsc --noEmit + smoke tests)
      const validationReport: ValidationReport = await this.sandbox.validateChanges([...synthesis.changes]);
      if (!validationReport.passes) {
        const failedMessages = validationReport.results
          .filter((res) => !res.passes)
          .map((res) => `${res.name}: ${res.detail ?? 'compilation/syntax error'}`)
          .join('; ');
        throw new Error(`Self-healing candidate failed sandbox validation: ${failedMessages}`);
      }

      // 3. Apply Validated Changes to Target Paths
      const appliedFiles: string[] = [];
      for (const change of synthesis.changes) {
        const absPath = path.isAbsolute(change.relativePath)
          ? change.relativePath
          : path.resolve(this.projectRoot, change.relativePath);
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, change.content, 'utf8');
        appliedFiles.push(absPath);
      }

      // 4. Hot-load Updated Modules into ServiceRegistry & UiExtensionRegistry
      for (const targetPath of appliedFiles) {
        await this.hotLoader.hotLoadFile(targetPath);
      }

      // 5. Open Canary Window to Ratify Autonomous Fix
      const newPreviewId = `healed-${nextAttempt}-${diagnostic.previewId}`;
      const canaryResult = await this.canaryMonitor.startCanary({
        previewId: newPreviewId,
        durationMs: 300,
        incidentId,
        modifiedFiles: appliedFiles,
        onRollback: async (rollbackReason: string) => {
          logger.warn(`[AutonomousSelfHealingCoordinator] Ratification canary failed for ${newPreviewId}: ${rollbackReason}`);
          if (diagnostic.originalCode) {
            for (const [relPath, origContent] of Object.entries(diagnostic.originalCode)) {
              const absP = path.isAbsolute(relPath) ? relPath : path.resolve(this.projectRoot, relPath);
              fs.writeFileSync(absP, origContent, 'utf8');
              await this.hotLoader.hotLoadFile(absP);
            }
          }
        },
      });

      if (canaryResult.passed) {
        logger.info(
          `[AutonomousSelfHealingCoordinator] Autonomous self-heal SUCCEEDED on attempt ${nextAttempt} for incident "${incidentId}"`,
        );

        this.incidentRecords.set(incidentId, {
          incidentId,
          previewId: diagnostic.previewId,
          attempts: nextAttempt,
          status: 'succeeded',
          updatedAt: new Date().toISOString(),
        });

        const explanation =
          synthesis.explanation ||
          `Repaired syntax/runtime issue in ${appliedFiles.length} file(s) and passed ratification canary.`;

        const lesson: LearnedSelfHealingLesson = {
          incidentId,
          affectedFiles: appliedFiles,
          rootCauseError: diagnostic.errors.join('; ') || diagnostic.reason,
          appliedFixExplanation: explanation,
          attempt: nextAttempt,
          timestamp: new Date().toISOString(),
          workspace: this.projectRoot,
        };

        this.learnedLessons.push(lesson);

        this.lifecycleBus.publish('selfmod:auto_heal_succeeded', {
          incidentId,
          previewId: diagnostic.previewId,
          newPreviewId,
          attempt: nextAttempt,
          lesson,
        });

        this.resetIncident(incidentId);
        return true;
      }

      // If ratification canary failed, SelfModCanaryMonitor already triggered rollback and published selfmod:canary_failed
      return false;
    } catch (err: unknown) {
      const errMsg = asErrorLike(err).message;
      logger.error(
        `[AutonomousSelfHealingCoordinator] Self-heal attempt ${nextAttempt} failed for "${incidentId}": ${errMsg}`,
      );

      this.incidentRecords.set(incidentId, {
        incidentId,
        previewId: diagnostic.previewId,
        attempts: nextAttempt,
        status: nextAttempt >= this.maxHealAttempts ? 'exhausted' : 'active',
        lastError: errMsg,
        updatedAt: new Date().toISOString(),
      });

      if (nextAttempt >= this.maxHealAttempts) {
        this.lifecycleBus.publish('selfmod:auto_heal_exhausted', {
          incidentId,
          previewId: diagnostic.previewId,
          totalAttempts: nextAttempt,
          finalError: errMsg,
        });
      }
      return false;
    }
  }

  public async handleUiExtensionFailure(payload: {
    readonly id: string;
    readonly slot?: string;
    readonly error: string;
  }): Promise<boolean> {
    const extensionId = payload.id;
    const incidentId = `ui-heal:${extensionId}`;
    const currentAttempts = this.incidentAttempts.get(incidentId) ?? 0;

    // Circuit Breaker: prevent infinite self-healing loops
    if (currentAttempts >= this.maxHealAttempts) {
      const finalError = `Circuit breaker tripped for UI extension incident "${incidentId}": maximum attempts (${this.maxHealAttempts}) reached.`;
      logger.warn(`[AutonomousSelfHealingCoordinator] ${finalError}`);

      this.lifecycleBus.publish('selfmod:auto_heal_exhausted', {
        incidentId,
        previewId: extensionId,
        totalAttempts: currentAttempts,
        finalError,
      });
      return false;
    }

    const nextAttempt = currentAttempts + 1;
    this.incidentAttempts.set(incidentId, nextAttempt);
    this.incidentTimestamps.set(incidentId, Date.now());

    this.lifecycleBus.publish('selfmod:auto_heal_started', {
      incidentId,
      previewId: extensionId,
      attempt: nextAttempt,
      maxAttempts: this.maxHealAttempts,
      reason: payload.error,
    });

    const extension = this.uiExtensionRegistry.get(extensionId);
    if (!extension || !extension.componentCode) {
      logger.warn(
        `[AutonomousSelfHealingCoordinator] Cannot auto-heal UI extension "${extensionId}": extension not found or has no componentCode.`,
      );
      return false;
    }

    if (!this.synthesizer) {
      const finalError = 'No cognitive synthesizer registered for UI auto-heal.';
      logger.error(`[AutonomousSelfHealingCoordinator] ${finalError}`);
      this.lifecycleBus.publish('selfmod:auto_heal_exhausted', {
        incidentId,
        previewId: extensionId,
        totalAttempts: nextAttempt,
        finalError,
      });
      return false;
    }

    try {
      const fakeRelPath = `src/ui-extensions/${extensionId}.tsx`;
      const diagnostic: SelfHealingDiagnostic = {
        previewId: extensionId,
        incidentId,
        triggeredAt: new Date().toISOString(),
        reason: `UI Extension runtime failure in slot "${extension.slot}": ${payload.error}`,
        errors: [payload.error],
        rolledBack: false,
        modifiedFiles: [fakeRelPath],
        failedCode: {
          [fakeRelPath]: extension.componentCode,
        },
      };

      const synthesis = await this.synthesizer(diagnostic, {
        attempt: nextAttempt,
        maxAttempts: this.maxHealAttempts,
        incidentId,
      });

      const repairedChange = synthesis.changes?.find((c) => c.content && c.content.trim().length > 0);
      if (!repairedChange) {
        throw new Error('Synthesizer produced no repaired componentCode for UI extension.');
      }

      // Update the extension in UiExtensionRegistry with repaired code
      this.uiExtensionRegistry.register({
        ...extension,
        componentCode: repairedChange.content,
        updatedAt: new Date().toISOString(),
      });

      const lesson: LearnedSelfHealingLesson = {
        incidentId,
        affectedFiles: [fakeRelPath],
        rootCauseError: payload.error,
        appliedFixExplanation: synthesis.explanation || `Repaired TSX component code for UI extension "${extensionId}".`,
        attempt: nextAttempt,
        timestamp: new Date().toISOString(),
        workspace: this.projectRoot,
      };
      this.learnedLessons.push(lesson);

      this.lifecycleBus.publish('selfmod:auto_heal_succeeded', {
        incidentId,
        previewId: extensionId,
        attempt: nextAttempt,
        lesson,
      });

      this.resetIncident(incidentId);
      logger.info(
        `[AutonomousSelfHealingCoordinator] Successfully auto-healed UI extension "${extensionId}" on attempt ${nextAttempt}`,
      );
      return true;
    } catch (err: unknown) {
      const errMsg = asErrorLike(err).message;
      logger.error(`[AutonomousSelfHealingCoordinator] UI auto-heal failed for "${extensionId}": ${errMsg}`);
      if (nextAttempt >= this.maxHealAttempts) {
        this.lifecycleBus.publish('selfmod:auto_heal_exhausted', {
          incidentId,
          previewId: extensionId,
          totalAttempts: nextAttempt,
          finalError: errMsg,
        });
      }
      return false;
    }
  }
}
