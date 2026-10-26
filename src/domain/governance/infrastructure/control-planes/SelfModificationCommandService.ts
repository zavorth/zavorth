import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { config } from '../../../../shared/config/index.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { ProviderFactory } from '../../../providers/infrastructure/adapters/ProviderFactory.js';
import type { ILlmProvider } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import { SafeModificationService } from '../../../../application/services/SafeModificationService.js';
import { SelfModificationService } from '../../../../application/services/SelfModificationService.js';
import { SelfmodImpactAnalyzer } from '../../../../application/services/SelfmodImpactAnalyzer.js';
import { SelfmodOptimizationCatalog } from '../../../ecosystem/application/SelfmodOptimizationCatalog.js';
import { SelfmodPatternMemory } from '../../../memory/application/SelfmodPatternMemory.js';
import { SelfmodRuntimeGuard } from '../../../infrastructure/application/SelfmodRuntimeGuard.js';
import { SelfModCanaryMonitor } from './SelfModCanaryMonitor.js';
import { DynamicModuleHotLoader } from './DynamicModuleHotLoader.js';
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
} from '../../infrastructure/self-modification/SelfModificationCommandTypes.js';
import { SelfModificationApplySupport } from '../../infrastructure/self-modification/SelfModificationApplySupport.js';

import { SelfModificationArtifactStore } from '../../infrastructure/self-modification/SelfModificationArtifactStore.js';
import { SelfModificationGoalPlanner } from '../../infrastructure/self-modification/SelfModificationGoalPlanner.js';
import {
  SelfModificationJournal,
  DEFAULT_SELFMOD_JOURNAL_SURFACE,
  type SelfmodJournalEntry,
  type SelfmodOperationContext,
} from '../../infrastructure/self-modification/SelfModificationJournal.js';
import {
  SelfModificationPreviewSupport,
  type SelfmodValidationSandboxLike,
} from '../../infrastructure/self-modification/SelfModificationPreviewSupport.js';
import { SelfModificationValidationSupport } from '../../infrastructure/self-modification/SelfModificationValidationSupport.js';
import {
  SelfModificationPathPolicyService,
  type SelfmodPathCheckContext,
} from '../../infrastructure/self-modification/SelfModificationPathPolicyService.js';
import { CanonicalExecutionPipelineService } from '../../../execution/application/services/action/CanonicalExecutionPipelineService.js';
import type { CanonicalExecutionPipelineLink } from '../../../execution/application/services/action/CanonicalExecutionPipelineService.js';
import {
  findSelfModificationProjectRoot,
  formatSelfModificationResourceImpact,
  hashSelfModificationContent,
  toSelfModificationRelativePath,
  tryGenerateSelfModificationDiff,
  validateSelfModificationTarget,
} from '../../infrastructure/self-modification/SelfModificationCommandUtils.js';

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
} from '../../infrastructure/self-modification/SelfModificationCommandTypes.js';
export { SelfModificationPathPolicyService } from '../../infrastructure/self-modification/SelfModificationPathPolicyService.js';
export type {
  SelfmodJournalEntry,
  SelfmodJournalOperation,
  SelfmodJournalRecordResult,
  SelfmodOperationContext,
} from '../../infrastructure/self-modification/SelfModificationJournal.js';
export { SelfModificationJournal } from '../../infrastructure/self-modification/SelfModificationJournal.js';

/**
 * Mirror of the central permission request fields consumed by the selfmod
 * gate. Kept structural so the real PermissionService satisfies it without a
 * hard class dependency.
 */
export type SelfmodCentralPermissionRequest = {
  permission_id: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  executor: string;
  kind: string;
  requested_value: string | null;
  requested_by: string | null;
  reason: string;
};

/** Structural port over the central PermissionService used by selfmod. */
export type SelfmodCentralApprovalPort = {
  /** Idempotent pending-request creation: an existing pending match is reused. */
  createRequest(input: {
    executor: string;
    kind: string;
    requested_value?: string | null;
    reason: string;
    requested_by?: string | null;
  }): Promise<SelfmodCentralPermissionRequest>;
  getRequest(permissionId: string): Promise<SelfmodCentralPermissionRequest | undefined>;
  /**
   * Latest decision for the same target (executor + kind + requested_value),
   * including already approved/rejected ones. Pending creation alone cannot
   * see an approved request, so the gate needs this to honour `/approve` that
   * happened on another surface.
   */
  findLatestRequest?(input: {
    executor: string;
    kind: string;
    requested_value?: string | null;
  }): Promise<SelfmodCentralPermissionRequest | undefined>;
  approveRequest(
    permissionId: string,
    decidedBy: string | null,
    patch?: { decision_note?: string | null },
  ): Promise<SelfmodCentralPermissionRequest>;
};

/** Execution authorization options for apply/rollback through the central approval registry. */
export type SelfModificationExecutionOptions = {
  /** Central permission id that authorizes the mutation. */
  approvalId?: string | null;
  /**
   * Operator identity that already collected the approve decision on the
   * calling surface (for example the agent approval flow). When provided,
   * the central request is resolved to approved before the mutation executes.
   */
  approvedBy?: string | null;
};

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
  private readonly permissionService: SelfmodCentralApprovalPort | null;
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
    /**
     * Central approval registry. When null (the default) the service keeps the
     * legacy behavior: previews never create requests and mutations execute
     * directly, which keeps registry-less compositions (tests, local CLI)
     * working unchanged.
     */
    permissionService?: SelfmodCentralApprovalPort | null;
  }) {
    this.projectRoot = options?.projectRoot || findSelfModificationProjectRoot();
    const previewDir = options?.previewDir || config.selfmodPreviewDir;
    const goalPreviewDir = options?.goalPreviewDir || config.selfmodGoalPreviewDir;
    const historyDir = options?.historyDir || config.selfmodHistoryDir;
    const shadowWorkspaceDir = options?.shadowWorkspaceDir || config.selfmodShadowWorkspaceDir;
    this.pathPolicy = options?.pathPolicy || new SelfModificationPathPolicyService({ projectRoot: this.projectRoot });

    this.safeModificationService = options?.safeModificationService || new SafeModificationService(this.projectRoot);
    this.provider = options?.provider;
    this.engine =
      options?.engine ||
      new SelfModificationService({
        projectRoot: this.projectRoot,
        safeModificationService: this.safeModificationService,
        provider: this.provider,
      });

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
    this.permissionService = options?.permissionService || null;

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
    const centralApprovalId = await this.createCentralApplyApprovalRequest(result, requestedBy);
    return this.withSelfModificationLifecycle(
      { ...result, approvalId: centralApprovalId },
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
    const centralApprovalId = await this.createCentralApplyApprovalRequest(result, requestedBy);
    return this.withSelfModificationLifecycle(
      { ...result, approvalId: centralApprovalId },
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
    const centralApprovalId = await this.createCentralApplyApprovalRequest(result, input.requestedBy);
    return this.withSelfModificationLifecycle(
      { ...result, approvalId: centralApprovalId },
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
    executionOptions?: SelfModificationExecutionOptions,
  ): Promise<SelfModificationApplyResult> {
    const gate = await this.resolveSelfmodExecutionGate({
      kind: 'apply',
      requestedValue: previewId,
      requestedBy,
      reason: `Apply selfmod preview ${previewId} after review.`,
      operationContext,
      executionOptions,
    });
    if (!gate.allowed) {
      const blocked: SelfModificationApplyResult = {
        success: false,
        mode: 'file',
        previewId,
        summary: gate.summary,
        approvalId: gate.approvalId,
      };
      return this.withSelfModificationLifecycle(
        blocked,
        {
          operation: 'apply',
          requestedBy,
          objective: `Apply selfmod preview ${previewId}.`,
          id: previewId,
          artifactId: previewId,
        },
        this.mergeCentralApprovalId(operationContext, gate.approvalId),
      );
    }

    const result = await this.applySupport.applyPreview(previewId, requestedBy);

    if (result.success) {
      if (result.receiptPath) {
        const record = this.readAppliedChangeSetRecord(result.receiptPath);
        if (record?.changes) {
          for (const ch of record.changes) {
            await DynamicModuleHotLoader.getInstance().hotLoadFile(path.resolve(this.projectRoot, ch.relativePath));
          }
        }
      } else if (result.relativePath) {
        await DynamicModuleHotLoader.getInstance().hotLoadFile(path.resolve(this.projectRoot, result.relativePath));
      }
    }

    if (result.success && result.changeId) {
      const canary = await SelfModCanaryMonitor.getInstance().startCanary({
        previewId,
        durationMs: 5000,
        onRollback: async (reason: string) => {
          logger.warn(`[SelfModificationCommandService] Canary failed for ${result.changeId}: ${reason}. Reverting changes...`);
          await this.rollbackChangeSet(result.changeId!, 'canary_monitor');
        },
      });

      if (!canary.passed) {
        const failureResult: SelfModificationApplyResult = {
          ...result,
          success: false,
          summary: `Canary monitoring failed: ${canary.error}. Automatic rollback executed.`,
        };
        return this.withSelfModificationLifecycle(
          failureResult,
          {
            operation: 'apply',
            requestedBy,
            objective: `Apply selfmod preview ${previewId} (rolled back by canary).`,
            id: result.changeId || previewId,
            artifactId: result.changeId || previewId,
          },
          this.mergeCentralApprovalId(operationContext, gate.approvalId),
        );
      }
    }

    return this.withSelfModificationLifecycle(
      result,
      {
        operation: 'apply',
        requestedBy,
        objective: `Apply selfmod preview ${previewId}.`,
        id: result.changeId || previewId,
        artifactId: result.changeId || previewId,
      },
      this.mergeCentralApprovalId(operationContext, gate.approvalId),
    );
  }

  public async rollbackChangeSet(
    changeId: string,
    requestedBy: string,
    options: SelfModificationRollbackOptions = {},
    operationContext?: SelfmodOperationContext,
    executionOptions?: SelfModificationExecutionOptions,
  ): Promise<SelfModificationRollbackResult> {
    const gate = await this.resolveSelfmodExecutionGate({
      kind: 'rollback',
      requestedValue: changeId,
      requestedBy,
      reason: `Rollback selfmod change ${changeId} after review.`,
      operationContext,
      executionOptions,
    });
    if (!gate.allowed) {
      const blocked: SelfModificationRollbackResult = {
        success: false,
        changeId,
        restoredFiles: 0,
        skippedConflicts: [],
        summary: gate.summary,
        approvalId: gate.approvalId,
      };
      return this.withSelfModificationLifecycle(
        blocked,
        {
          operation: 'rollback',
          requestedBy,
          objective: `Rollback selfmod change ${changeId}.`,
          id: changeId,
          artifactId: changeId,
        },
        this.mergeCentralApprovalId(operationContext, gate.approvalId),
      );
    }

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
      this.mergeCentralApprovalId(operationContext, gate.approvalId),
    );
    if (!operation.historyRecordProcessed) {
      return result;
    }

    const receiptPath = this.tryWriteRollbackReceipt(changeId, requestedBy, result, operation.changes);
    return { ...result, rollbackReceiptPath: receiptPath };
  }

  /**
   * Creates (or reuses) the central pending approval request for a successful
   * preview so the operator can release the mutation with /approve. Returns
   * null when no registry is wired or the preview did not succeed.
   */
  private async createCentralApplyApprovalRequest(
    result: { success: boolean; previewId?: string },
    requestedBy: string,
  ): Promise<string | null> {
    if (!this.permissionService || !result.success || !result.previewId) {
      return null;
    }
    try {
      const request = await this.permissionService.createRequest({
        executor: 'selfmod',
        kind: 'apply',
        requested_value: result.previewId,
        requested_by: requestedBy,
        reason: `Apply selfmod preview ${result.previewId} after review.`,
      });
      return request.permission_id;
    } catch (error: unknown) {
      // Registry failure never blocks the read-only preview; the apply gate
      // will fail-closed later when it cannot confirm an approval.
      logger.warn('[Self Modification Command Service] central approval request creation failed', error);
      return null;
    }
  }

  /**
   * Fail-closed central approval gate for selfmod mutations. Without a wired
   * registry the legacy behavior is preserved; with one, the mutation only
   * executes under an approved central request. A blocked attempt reuses the
   * pending request (idempotent) and reports its permission id so any surface
   * can relay the /approve instruction.
   */
  private async resolveSelfmodExecutionGate(input: {
    kind: 'apply' | 'rollback';
    requestedValue: string;
    requestedBy: string;
    reason: string;
    operationContext?: SelfmodOperationContext;
    executionOptions?: SelfModificationExecutionOptions;
  }): Promise<{ allowed: boolean; approvalId: string | null; summary: string }> {
    const permissionService = this.permissionService;
    if (!permissionService) {
      return { allowed: true, approvalId: null, summary: '' };
    }

    try {
      const createInput = {
        executor: 'selfmod',
        kind: input.kind,
        requested_value: input.requestedValue,
        requested_by: input.requestedBy,
        reason: input.reason,
      };
      const explicitId = input.executionOptions?.approvalId || null;
      const explicitRequest = explicitId ? await permissionService.getRequest(explicitId) : undefined;
      // A decision collected on another surface (`/approve` elsewhere) is not
      // visible to pending-only creation, so the latest existing decision for
      // the same target is consulted before a new request is opened.
      const decidedRequest = explicitRequest
        ? undefined
        : await permissionService.findLatestRequest?.({
            executor: 'selfmod',
            kind: input.kind,
            requested_value: input.requestedValue,
          });
      const request = explicitRequest ?? decidedRequest ?? (await permissionService.createRequest(createInput));

      const approvedBy = input.executionOptions?.approvedBy || null;
      if (request.status !== 'approved' && approvedBy) {
        const approved = await permissionService.approveRequest(request.permission_id, approvedBy);
        return { allowed: approved.status === 'approved', approvalId: approved.permission_id, summary: '' };
      }
      if (request.status === 'approved') {
        return { allowed: true, approvalId: request.permission_id, summary: '' };
      }
      return {
        allowed: false,
        approvalId: request.permission_id,
        summary: `requires central approval — run /approve ${request.permission_id} to release this selfmod ${input.kind}`,
      };
    } catch (error: unknown) {
      // Fail-closed: a broken registry never widens into execution.
      logger.warn('[Self Modification Command Service] central approval gate failed', error);
      return {
        allowed: false,
        approvalId: input.executionOptions?.approvalId || null,
        summary: `requires central approval — the permission registry could not confirm it (${asErrorLike(error).message})`,
      };
    }
  }

  private mergeCentralApprovalId(
    operationContext: SelfmodOperationContext | undefined,
    approvalId: string | null,
  ): SelfmodOperationContext {
    return {
      ...(operationContext || {}),
      approvalId: operationContext?.approvalId || approvalId || null,
    };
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

  public async planGoal(goal: string): Promise<GoalPlannerResult> {
    return this.goalPlanner.planGoalChanges(goal);
  }

  private async planGoalChanges(goal: string): Promise<GoalPlannerResult> {
    return this.planGoal(goal);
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

  public inspectPreview(previewId: string): PreviewArtifact | null {
    return this.readPreviewArtifact(previewId);
  }

  public inspectChangeSet(changeId: string): AppliedChangeSetRecord | null {
    return this.readAppliedChangeSetRecord(this.getHistoryArtifactPath(changeId));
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
