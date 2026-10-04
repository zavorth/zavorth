import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { config } from '../config/index.js';
import { logger } from '../logger.js';
import { asErrorLike } from '../utils/errorLike.js';
import { ProviderFactory } from '../providers/ProviderFactory.js';
import type { ILlmProvider } from '../providers/ILlmProvider.js';
import { SafeModificationService } from './SafeModificationService.js';
import { SelfModificationService } from './SelfModificationService.js';
import { SelfmodImpactAnalyzer } from './SelfmodImpactAnalyzer.js';
import { SelfmodOptimizationCatalog } from './SelfmodOptimizationCatalog.js';
import { SelfmodPatternMemory } from './SelfmodPatternMemory.js';
import { SelfmodRuntimeGuard } from './SelfmodRuntimeGuard.js';
import {
  type AppliedChangeSetRecord,
  type GoalPlannerResult,
  type GoalPreviewChange,
  type MultiFilePreviewInput,
  type PreviewArtifact,
  type SelfModificationApplyResult,
  type SelfModificationPreviewResult,
  type SelfModificationRollbackConflict,
  type SelfModificationRollbackOptions,
  type SelfModificationRollbackReceipt,
  type SelfModificationRollbackReceiptChange,
  type SelfModificationRollbackResult,
  type SelfmodValidationReport,
  type StagedValidationChange,
} from './selfmod-command/SelfModificationCommandTypes.js';
import { SelfModificationApplySupport } from './selfmod-command/SelfModificationApplySupport.js';

import { SelfModificationArtifactStore } from './selfmod-command/SelfModificationArtifactStore.js';
import { SelfModificationGoalPlanner } from './selfmod-command/SelfModificationGoalPlanner.js';
import {
  SelfModificationJournal,
  DEFAULT_SELFMOD_JOURNAL_SURFACE,
  type SelfmodJournalEntry,
  type SelfmodOperationContext,
} from './selfmod-command/SelfModificationJournal.js';
import {
  SelfModificationPreviewSupport,
  type SelfmodValidationSandboxLike,
} from './selfmod-command/SelfModificationPreviewSupport.js';
import { SelfModificationValidationSupport } from './selfmod-command/SelfModificationValidationSupport.js';
import {
  SelfModificationPathPolicyService,
  type SelfmodPathCheckContext,
} from './selfmod-command/SelfModificationPathPolicyService.js';
import { CanonicalExecutionPipelineService } from './CanonicalExecutionPipelineService.js';
import type { CanonicalExecutionPipelineLink } from './CanonicalExecutionPipelineService.js';
import {
  findSelfModificationProjectRoot,
  formatSelfModificationResourceImpact,
  hashSelfModificationContent,
  toSelfModificationRelativePath,
  tryGenerateSelfModificationDiff,
  validateSelfModificationTarget,
} from './selfmod-command/SelfModificationCommandUtils.js';

export type {
  ChangeSetManifest,
  MultiFilePreviewInput,
  SelfModificationApplyResult,
  SelfModificationPreviewResult,
  SelfModificationRollbackConflict,
  SelfModificationRollbackOptions,
  SelfModificationRollbackReceipt,
  SelfModificationRollbackResult,
  SelfmodValidationReport,
} from './selfmod-command/SelfModificationCommandTypes.js';
export { SelfModificationPathPolicyService } from './selfmod-command/SelfModificationPathPolicyService.js';
export type {
  SelfmodJournalEntry,
  SelfmodJournalOperation,
  SelfmodJournalRecordResult,
  SelfmodOperationContext,
} from './selfmod-command/SelfModificationJournal.js';
export { SelfModificationJournal } from './selfmod-command/SelfModificationJournal.js';

export class SelfModificationCommandService {
  private readonly projectRoot: string;
  private readonly engine: SelfModificationService;
  private readonly safeModificationService: SafeModificationService;
  private readonly selfmodPatternMemory: SelfmodPatternMemory;
  private readonly selfmodImpactAnalyzer: SelfmodImpactAnalyzer;
  private readonly artifactStore: SelfModificationArtifactStore;
  private readonly goalPlanner: SelfModificationGoalPlanner;
  private readonly validationSupport: SelfModificationValidationSupport;
  private readonly previewSupport: SelfModificationPreviewSupport;
  private readonly applySupport: SelfModificationApplySupport;
  private readonly pathPolicy: SelfModificationPathPolicyService;
  private readonly canonicalExecution: CanonicalExecutionPipelineService;
  private readonly journal: SelfModificationJournal;
  private provider?: ILlmProvider;

  constructor(options?: {
    projectRoot?: string;
    previewDir?: string;
    goalPreviewDir?: string;
    historyDir?: string;
    shadowWorkspaceDir?: string;
    /** Directory for the append-only daily selfmod journal (JSONL). */
    journalDir?: string;
    engine?: SelfModificationService;
    safeModificationService?: SafeModificationService;
    provider?: ILlmProvider;
    patternMemoryFile?: string;
    selfmodPatternMemory?: SelfmodPatternMemory;
    selfmodImpactAnalyzer?: SelfmodImpactAnalyzer;
    selfmodOptimizationCatalog?: SelfmodOptimizationCatalog;
    selfmodRuntimeGuard?: SelfmodRuntimeGuard;
    canonicalExecutionPipeline?: CanonicalExecutionPipelineService;
    pathPolicy?: SelfModificationPathPolicyService;
    validationSandbox?: SelfmodValidationSandboxLike;
  }) {
    this.projectRoot = options?.projectRoot || findSelfModificationProjectRoot();
    const previewDir = options?.previewDir || config.selfmodPreviewDir;
    const goalPreviewDir = options?.goalPreviewDir || config.selfmodGoalPreviewDir;
    const historyDir = options?.historyDir || config.selfmodHistoryDir;
    const shadowWorkspaceDir = options?.shadowWorkspaceDir || config.selfmodShadowWorkspaceDir;
    this.pathPolicy = options?.pathPolicy || new SelfModificationPathPolicyService({ projectRoot: this.projectRoot });

    this.safeModificationService = options?.safeModificationService || new SafeModificationService(this.projectRoot);
    this.engine =
      options?.engine ||
      new SelfModificationService({
        projectRoot: this.projectRoot,
        safeModificationService: this.safeModificationService,
      });
    this.provider = options?.provider;

    const patternMemoryFile =
      options?.patternMemoryFile ||
      (options?.projectRoot
        ? path.resolve(this.projectRoot, 'data', 'runtime', 'selfmod-pattern-memory.json')
        : config.selfmodPatternMemoryFile);
    this.selfmodPatternMemory =
      options?.selfmodPatternMemory ||
      new SelfmodPatternMemory({
        filePath: patternMemoryFile,
      });
    this.selfmodImpactAnalyzer =
      options?.selfmodImpactAnalyzer ||
      new SelfmodImpactAnalyzer({
        runtimeGuard: options?.selfmodRuntimeGuard || new SelfmodRuntimeGuard(),
        optimizationCatalog: options?.selfmodOptimizationCatalog || new SelfmodOptimizationCatalog(),
        patternMemory: this.selfmodPatternMemory,
      });
    this.artifactStore = new SelfModificationArtifactStore({
      previewDir,
      goalPreviewDir,
      historyDir,
    });
    this.goalPlanner = new SelfModificationGoalPlanner({
      projectRoot: this.projectRoot,
      getProvider: () => this.getProvider(),
      toRelativePath: (targetPath) => this.toRelativePath(targetPath),
    });
    this.validationSupport = new SelfModificationValidationSupport(this.projectRoot);
    this.previewSupport = new SelfModificationPreviewSupport({
      engine: this.engine,
      safeModificationService: this.safeModificationService,
      selfmodPatternMemory: this.selfmodPatternMemory,
      selfmodImpactAnalyzer: this.selfmodImpactAnalyzer,
      shadowWorkspaceDir,
      projectRoot: this.projectRoot,
      validateCommandTarget: (rawFilePath, context) => this.validateCommandTarget(rawFilePath, context),
      planGoalChanges: (goal) => this.planGoalChanges(goal),
      writeShadowWorkspace: (workspaceDir, changes) => this.writeShadowWorkspace(workspaceDir, changes),
      writePreviewArtifact: (artifact) => this.writePreviewArtifact(artifact),
      toRelativePath: (targetPath) => this.toRelativePath(targetPath),
      hashContent: (content) => this.hashContent(content),
      tryGenerateDiff: (oldContent, newContent, fileName) => this.tryGenerateDiff(oldContent, newContent, fileName),
      defaultValidationPlan: (relativePaths) => this.defaultValidationPlan(relativePaths),
      runDeepValidation: (relativePaths, stagedChanges) => this.runDeepValidation(relativePaths, stagedChanges),
      formatResourceImpact: (resourceImpact) => this.formatResourceImpact(resourceImpact),
      shouldSkipDeepBuild: (relativePaths) => this.shouldSkipDeepBuild(relativePaths),
      validationSandbox: options?.validationSandbox,
    });
    this.applySupport = new SelfModificationApplySupport({
      projectRoot: this.projectRoot,
      safeModificationService: this.safeModificationService,
      selfmodPatternMemory: this.selfmodPatternMemory,
      readPreviewArtifact: (previewId) => this.readPreviewArtifact(previewId),
      deletePreviewArtifact: (previewId, kind) => this.deletePreviewArtifact(previewId, kind),
      tryDeletePreviewArtifact: (previewId, kind) => this.tryDeletePreviewArtifact(previewId, kind),
      getHistoryArtifactPath: (changeId) => this.getHistoryArtifactPath(changeId),
      hashContent: (content) => this.hashContent(content),
      tryGenerateDiff: (oldContent, newContent, fileName) => this.tryGenerateDiff(oldContent, newContent, fileName),
      policyValidationCommands: () => this.pathPolicy.getValidationCommands(),
      requirePolicyValidationOnApply: () => this.pathPolicy.requireValidationOnApply(),
      promoteHintEnabled: () => this.pathPolicy.promoteHintEnabled(),
    });
    this.canonicalExecution = options?.canonicalExecutionPipeline || new CanonicalExecutionPipelineService();

    // Same data/runtime fallback convention as patternMemoryFile: explicit
    // journalDir wins; an explicit projectRoot keeps test/CLI journals inside
    // that root; otherwise the config default (data/runtime/selfmod-journal).
    const journalDir =
      options?.journalDir ||
      (options?.projectRoot
        ? path.resolve(this.projectRoot, 'data', 'runtime', 'selfmod-journal')
        : config.selfmodJournalDir);
    this.journal = new SelfModificationJournal({ journalDir });

    this.artifactStore.ensureDirectories([shadowWorkspaceDir]);
  }

  public async createPreview(
    rawFilePath: string,
    instruction: string,
    requestedBy: string,
    policyContext: SelfmodPathCheckContext = {},
    operationContext?: SelfmodOperationContext,
  ): Promise<SelfModificationPreviewResult> {
    const result = await this.previewSupport.createPreview(rawFilePath, instruction, requestedBy, policyContext);
    return this.withSelfModificationLifecycle(
      result,
      {
        operation: 'preview',
        requestedBy,
        objective: instruction,
        id: result.previewId || rawFilePath,
        artifactId: result.previewId || null,
      },
      operationContext,
    );
  }

  public async createGoalPreview(
    goal: string,
    requestedBy: string,
    policyContext: SelfmodPathCheckContext = {},
    operationContext?: SelfmodOperationContext,
  ): Promise<SelfModificationPreviewResult> {
    const result = await this.previewSupport.createGoalPreview(goal, requestedBy, policyContext);
    return this.withSelfModificationLifecycle(
      result,
      {
        operation: 'preview',
        requestedBy,
        objective: goal,
        id: result.previewId || 'selfmod-goal-preview',
        artifactId: result.previewId || null,
      },
      operationContext,
    );
  }

  /**
   * Multi-file structured preview under one preview_id.
   * Explicit contents only — free-text chat never writes.
   */
  public async createMultiFilePreview(
    input: MultiFilePreviewInput,
    operationContext?: SelfmodOperationContext,
  ): Promise<SelfModificationPreviewResult> {
    const result = await this.previewSupport.createMultiFilePreview(input);
    return this.withSelfModificationLifecycle(
      result,
      {
        operation: 'preview',
        requestedBy: input.requestedBy,
        objective: input.summary || `multi-file selfmod (${input.files?.length || 0})`,
        id: result.previewId || 'selfmod-multi-preview',
        artifactId: result.previewId || null,
      },
      operationContext,
    );
  }

  public getPathPolicy(): SelfModificationPathPolicyService {
    return this.pathPolicy;
  }

  public async applyPreview(
    previewId: string,
    requestedBy: string,
    operationContext?: SelfmodOperationContext,
  ): Promise<SelfModificationApplyResult> {
    const result = await this.applySupport.applyPreview(previewId, requestedBy);
    return this.withSelfModificationLifecycle(
      result,
      {
        operation: 'apply',
        requestedBy,
        objective: `Apply selfmod preview ${previewId}.`,
        id: result.changeId || previewId,
        artifactId: result.changeId || previewId,
      },
      operationContext,
    );
  }

  public async rollbackChangeSet(
    changeId: string,
    requestedBy: string,
    options: SelfModificationRollbackOptions = {},
    operationContext?: SelfmodOperationContext,
  ): Promise<SelfModificationRollbackResult> {
    const operation = await this.applySupport.rollbackChangeSetOperation(changeId, requestedBy, options);
    const result = this.withSelfModificationLifecycle(
      operation.result,
      {
        operation: 'rollback',
        requestedBy,
        objective: `Rollback selfmod change ${changeId}.`,
        id: changeId,
        artifactId: changeId,
        journal: operation.historyRecordProcessed
          ? { relativePaths: operation.changes.map((change) => change.relativePath) }
          : undefined,
      },
      operationContext,
    );
    if (!operation.historyRecordProcessed) {
      return result;
    }

    const receiptPath = this.tryWriteRollbackReceipt(changeId, requestedBy, result, operation.changes);
    return { ...result, rollbackReceiptPath: receiptPath };
  }

  /**
   * Writes the rollback receipt in the selfmod history directory. The receipt
   * references the original applied changeId, carries the lifecycle traces and
   * the per-file result, and never mutates the original apply receipt.
   */
  private tryWriteRollbackReceipt(
    changeId: string,
    requestedBy: string,
    result: SelfModificationRollbackResult,
    changes: SelfModificationRollbackReceiptChange[],
  ): string | null {
    try {
      const receipt: SelfModificationRollbackReceipt = {
        kind: 'rollback',
        changeId,
        rollbackId: crypto.randomUUID(),
        requestedBy,
        createdAt: new Date().toISOString(),
        success: result.success === true,
        restoredFiles: result.restoredFiles || 0,
        skippedConflicts: result.skippedConflicts || [],
        changes,
        summary: result.summary,
        traceId: result.traceId || null,
        runId: result.runId || null,
        sessionId: result.sessionId || null,
      };
      const receiptPath = this.artifactStore.getRollbackArtifactPath(changeId);
      fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
      fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
      return receiptPath;
    } catch (error: unknown) {
      logger.warn('[Self Modification Command Service] rollback receipt write failed', error);
      return null;
    }
  }

  private withSelfModificationLifecycle<
    TResult extends {
      success: boolean;
      summary: string;
      traceId?: string | null;
      runId?: string | null;
      sessionId?: string | null;
      approvalId?: string | null;
      artifactId?: string | null;
      previewId?: string | null;
      changeId?: string | null;
      relativePath?: string | null;
      relativePaths?: readonly string[] | null;
      diffSummary?: string | null;
      receiptPath?: string | null;
      execution_lifecycle?: unknown;
    },
  >(
    result: TResult,
    input: {
      operation: 'preview' | 'apply' | 'rollback';
      requestedBy: string;
      objective: string;
      id: string;
      artifactId?: string | null;
      /** Journal extraction hints the caller already holds (rollback per-file outcomes). */
      journal?: {
        relativePaths?: string[];
      };
    },
    context?: SelfmodOperationContext,
  ): TResult {
    const link = this.canonicalExecution.buildLink({
      engine: 'selfmod',
      kind: input.operation === 'preview' ? 'plan' : 'execution',
      id: input.id,
      status: this.canonicalExecution.mapSelfModificationStatus(result.success, input.operation),
      summary: result.summary,
      objective: input.objective,
      requestedBy: input.requestedBy,
      surface: context?.surface || DEFAULT_SELFMOD_JOURNAL_SURFACE,
      traceId: result.traceId || input.id,
      runId: result.runId || input.id,
      sessionId: result.sessionId || null,
      approvalId: context?.approvalId || result.approvalId || null,
      artifactId: result.artifactId || input.artifactId || null,
      metadata: {
        operation: input.operation,
        projectRoot: this.projectRoot,
      },
    });
    const enriched: TResult = {
      ...result,
      traceId: link.traceId,
      runId: link.runId,
      sessionId: link.sessionId,
      approvalId: link.approvalId,
      artifactId: link.artifactId,
      execution_lifecycle: this.canonicalExecution.mergeLifecycle(result.execution_lifecycle, link.lifecycle),
    };
    this.recordSelfmodJournalEntry(enriched, input, context, link);
    return enriched;
  }

  /**
   * Append one journal entry per selfmod operation (success or failure) to the
   * append-only daily JSONL trail emitted by the service itself, so every
   * surface (web console, socket, CLI, agent tools) leaves an auditable record.
   * Journal IO failures are warn-logged inside `SelfModificationJournal.record`
   * and never flip the operation result the caller already holds.
   */
  private recordSelfmodJournalEntry(
    result: {
      success: boolean;
      previewId?: string | null;
      changeId?: string | null;
      relativePath?: string | null;
      relativePaths?: readonly string[] | null;
      diffSummary?: string | null;
      receiptPath?: string | null;
    },
    input: {
      operation: 'preview' | 'apply' | 'rollback';
      requestedBy: string;
      journal?: {
        relativePaths?: string[];
      };
    },
    context: SelfmodOperationContext | undefined,
    link: CanonicalExecutionPipelineLink,
  ): void {
    const surface = context?.surface?.trim() || DEFAULT_SELFMOD_JOURNAL_SURFACE;
    let previewId = result.previewId ?? null;
    let changeId = result.changeId ?? null;
    let relativePaths: string[] = [];
    let diffSummaries: string[] | undefined;
    let previousHashes: string[] | undefined;
    let nextHashes: string[] | undefined;

    if (input.operation === 'preview') {
      relativePaths = result.relativePaths?.length
        ? [...result.relativePaths]
        : result.relativePath
          ? [result.relativePath]
          : [];
      diffSummaries = result.diffSummary ? [result.diffSummary] : undefined;
    } else if (input.operation === 'apply') {
      const record = result.receiptPath ? this.readAppliedChangeSetRecord(result.receiptPath) : null;
      if (record) {
        previewId = previewId ?? record.previewId ?? null;
        changeId = changeId ?? record.changeId ?? null;
        relativePaths = record.changes.map((change) => change.relativePath);
        diffSummaries = record.changes
          .map((change) => change.diffSummary)
          .filter((summary): summary is string => Boolean(summary));
        previousHashes = record.changes.map((change) => change.originalHash);
        nextHashes = record.changes.map((change) => this.hashContent(change.nextContent));
      } else {
        relativePaths = result.relativePath ? [result.relativePath] : [];
        diffSummaries = result.diffSummary ? [result.diffSummary] : undefined;
      }
    } else {
      relativePaths = input.journal?.relativePaths?.length ? [...input.journal.relativePaths] : [];
      diffSummaries = result.diffSummary ? [result.diffSummary] : undefined;
      const record = changeId
        ? this.readAppliedChangeSetRecord(this.artifactStore.getHistoryArtifactPath(changeId))
        : null;
      if (record) {
        previewId = previewId ?? record.previewId ?? null;
        if (!relativePaths.length) {
          relativePaths = record.changes.map((change) => change.relativePath);
        }
      }
    }

    const entry: SelfmodJournalEntry = {
      eventId: crypto.randomUUID(),
      ts: new Date().toISOString(),
      operation: input.operation,
      success: result.success === true,
      previewId: previewId ?? undefined,
      changeId: changeId ?? undefined,
      traceId: link.traceId,
      runId: link.runId,
      sessionId: link.sessionId,
      approvalId: context?.approvalId ?? link.approvalId,
      requestedBy: input.requestedBy,
      surface,
      relativePaths,
    };
    if (diffSummaries?.length) {
      entry.diffSummaries = diffSummaries;
    }
    if (previousHashes?.length) {
      entry.previousHashes = previousHashes;
    }
    if (nextHashes?.length) {
      entry.nextHashes = nextHashes;
    }
    this.journal.record(entry);
  }

  /**
   * Best-effort read of an applied changeset receipt for journal enrichment.
   * Read failures are warn-logged (never silent) and degrade the entry to
   * whatever the operation result itself carries.
   */
  private readAppliedChangeSetRecord(sourcePath: string): AppliedChangeSetRecord | null {
    try {
      if (!sourcePath || !fs.existsSync(sourcePath)) {
        return null;
      }
      return JSON.parse(fs.readFileSync(sourcePath, 'utf8')) as AppliedChangeSetRecord;
    } catch (error: unknown) {
      logger.warn('[Self Modification Journal] applied changeset receipt read failed', {
        sourcePath,
        error: asErrorLike(error).message,
      });
      return null;
    }
  }

  private async planGoalChanges(goal: string): Promise<GoalPlannerResult> {
    return this.goalPlanner.planGoalChanges(goal);
  }

  private validateCommandTarget(
    rawFilePath: string,
    context: SelfmodPathCheckContext = {},
  ): { allowed: boolean; reason: string; tier?: string } {
    return validateSelfModificationTarget(rawFilePath, context, this.pathPolicy);
  }

  private shouldSkipDeepBuild(relativePaths: string[]): boolean {
    if (!relativePaths.length) return false;
    return relativePaths.every((p) => {
      const check = this.pathPolicy.check(p);
      return check.allowed && this.pathPolicy.shouldSkipDeepBuild(check.tier);
    });
  }

  private writeShadowWorkspace(shadowWorkspaceDir: string, changes: GoalPreviewChange[]): void {
    this.artifactStore.writeShadowWorkspace(shadowWorkspaceDir, changes);
  }

  private writePreviewArtifact(artifact: PreviewArtifact): void {
    this.artifactStore.writePreviewArtifact(artifact);
  }

  private readPreviewArtifact(previewId: string): PreviewArtifact | null {
    return this.artifactStore.readPreviewArtifact(previewId);
  }

  private deletePreviewArtifact(previewId: string, kind: 'file' | 'goal' | 'multi'): void {
    this.artifactStore.deletePreviewArtifact(previewId, kind);
  }

  private tryDeletePreviewArtifact(previewId: string, kind: 'file' | 'goal' | 'multi'): void {
    this.artifactStore.tryDeletePreviewArtifact(previewId, kind);
  }

  private getHistoryArtifactPath(changeId: string): string {
    return this.artifactStore.getHistoryArtifactPath(changeId);
  }

  private hashContent(content: string): string {
    return hashSelfModificationContent(content);
  }

  private toRelativePath(targetPath: string): string {
    return toSelfModificationRelativePath(this.projectRoot, targetPath);
  }

  private tryGenerateDiff(oldContent: string, newContent: string, fileName: string): string | undefined {
    return tryGenerateSelfModificationDiff(oldContent, newContent, fileName);
  }

  private formatResourceImpact(resourceImpact: {
    ramIdleMb: number;
    diskMb: number;
    processCount: number;
    notes?: string;
  }): string {
    return formatSelfModificationResourceImpact(resourceImpact);
  }

  private getProvider(): ILlmProvider {
    if (!this.provider) {
      this.provider = ProviderFactory.create(config.llmProvider || '');
    }
    return this.provider;
  }

  private defaultValidationPlan(relativePaths: string[]): string[] {
    return this.validationSupport.defaultValidationPlan(relativePaths);
  }

  private runDeepValidation(
    relativePaths: string[],
    stagedChanges: StagedValidationChange[],
  ): SelfmodValidationReport[] {
    return this.validationSupport.runDeepValidation(relativePaths, stagedChanges);
  }
}
