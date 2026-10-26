import type { SelfmodOptimizationAnalysis } from '../../../../contracts/core/SelfmodOptimizationContract.js';
import type { ExecutionLifecycleRecord } from '../../../../contracts/runtime/ExecutionLifecycleContract.js';

export type SelfmodResourceImpact = {
 ramIdleMb: number;
 diskMb: number;
 processCount: number;
 notes?: string;
};

export type FilePreviewArtifact = {
 kind: 'file';
 previewId: string;
 absolutePath: string;
 relativePath: string;
 instruction: string;
 summary: string;
 generatedContent: string;
 originalHash: string;
 originalExists: boolean;
 createdAt: string;
 requestedBy: string;
};

export type GoalPreviewChange = {
 relativePath: string;
 absolutePath: string;
 instruction: string;
 summary: string;
 generatedContent: string;
 currentContent: string;
 originalHash: string;
 originalExists: boolean;
 diffSummary?: string;
 validationOutput?: string;
};

export type SelfmodValidationReport = {
 filePath: string;
 passes: boolean;
 output: string;
};

export type ChangeSetManifest = {
 kind: 'goal' | 'multi';
 previewId: string;
 goal: string;
 summary: string;
 createdAt: string;
 requestedBy: string;
 resourceImpact: SelfmodResourceImpact;
 validationPlan: string[];
 /** Optional shell checks required before apply. */
 validationCommands?: string[];
 requireValidationCommandsOnApply?: boolean;
 shadowWorkspaceDir: string;
 changes: GoalPreviewChange[];
 validations: SelfmodValidationReport[];
 optimizationAnalysis?: SelfmodOptimizationAnalysis;
 /** Atomic rollback plan: reverse-order restore of previous contents. */
 rollbackPlan?: Array<{ relativePath: string; originalExists: boolean }>;
};

export type PreviewArtifact = FilePreviewArtifact | ChangeSetManifest;

export type AppliedChangeRecord = {
 relativePath: string;
 absolutePath: string;
 previousContent: string;
 nextContent: string;
 originalHash: string;
 originalExists: boolean;
 diffSummary?: string;
};

export type AppliedChangeSetRecord = {
 changeId: string;
 previewId: string;
 goal: string;
 summary: string;
 requestedBy: string;
 appliedAt: string;
 changes: AppliedChangeRecord[];
 optimizationAnalysis?: SelfmodOptimizationAnalysis;
};

export type StagedValidationChange = {
 absolutePath: string;
 previousContent: string;
 nextContent: string;
 originalExists: boolean;
};

export type GoalPlannerResponse = {
 summary?: string;
 validationPlan?: string[];
 resourceImpact?: {
 ramIdleMb?: number;
 diskMb?: number;
 processCount?: number;
 notes?: string;
 };
 changes?: Array<{
 filePath?: string;
 instruction?: string;
 }>;
};

export type GoalPlannerChange = {
 filePath: string;
 instruction: string;
};

export type GoalPlannerResult = {
 summary: string;
 validationPlan: string[];
 resourceImpact: SelfmodResourceImpact;
 changes: GoalPlannerChange[];
};

export type SelfModificationPreviewResult = {
 success: boolean;
 traceId?: string | null;
 runId?: string | null;
 sessionId?: string | null;
 approvalId?: string | null;
 artifactId?: string | null;
 execution_lifecycle?: ExecutionLifecycleRecord[];
 mode: 'file' | 'goal' | 'multi';
 previewId?: string;
 relativePath?: string;
 summary: string;
 diffSummary?: string;
 validationOutput?: string;
 changeCount?: number;
 validationPlan?: string[];
 resourceImpact?: string;
 optimizationAnalysis?: SelfmodOptimizationAnalysis;
 /** Paths included in multi-file preview. */
 relativePaths?: string[];
 rollbackPlan?: Array<{ relativePath: string; originalExists: boolean }>;
};

export type SelfModificationApplyResult = {
 success: boolean;
 traceId?: string | null;
 runId?: string | null;
 sessionId?: string | null;
 approvalId?: string | null;
 artifactId?: string | null;
 execution_lifecycle?: ExecutionLifecycleRecord[];
 mode: 'file' | 'goal' | 'multi';
 previewId: string;
 relativePath?: string;
 summary: string;
 diffSummary?: string;
 changeId?: string;
 changeCount?: number;
 /** promote offer when applied paths look like skill packs. */
 promoteHint?: string | null;
 receiptPath?: string | null;
 validationReports?: SelfmodValidationReport[];
};

/** Explicit multi-file / multi-hunk preview input. */
export type MultiFilePreviewInput = {
 files: Array<{
 relativePath: string;
 /** Full file content after change (hunk replaced client-side into full file). */
 content: string;
 instruction?: string;
 }>;
 summary?: string;
 requestedBy: string;
 validationCommands?: string[];
 requireValidationCommandsOnApply?: boolean;
 /** Auth context for core path policy. */
 buildMode?: boolean;
 ownerOrTrusted?: boolean;
};

export type SelfModificationRollbackResult = {
  success: boolean;
  traceId?: string | null;
  runId?: string | null;
  sessionId?: string | null;
  approvalId?: string | null;
  artifactId?: string | null;
  execution_lifecycle?: ExecutionLifecycleRecord[];
  changeId: string;
  summary: string;
  restoredFiles: number;
  /** Files intentionally skipped because they changed after the apply (specular rollback safety). */
  skippedConflicts?: SelfModificationRollbackConflict[];
  /** Absolute path of the rollback receipt written for this operation (null when unavailable). */
  rollbackReceiptPath?: string | null;
};

/** Options accepted by the rollback operation. */
export type SelfModificationRollbackOptions = {
  /**
   * Restore even when the current file content drifted from the content written
   * by the apply receipt. Internal service-level option only: no public CLI or
   * Telegram flag exposes it.
   */
  force?: boolean;
};

/**
 * A file intentionally skipped by the specular rollback because its current
 * content no longer matches the content written by the apply receipt.
 */
export type SelfModificationRollbackConflict = {
  relativePath: string;
  absolutePath: string;
  reason: 'content drifted since apply';
  /** Set when the file is absent on disk while the apply receipt expects applied content. */
  missingOnDisk?: boolean;
};

/** Per-file outcome recorded in the rollback receipt. */
export type SelfModificationRollbackReceiptChange = {
  relativePath: string;
  absolutePath: string;
  action: 'restored' | 'deleted' | 'skipped-drift';
  reason?: string;
};

/**
 * Receipt for a rollback operation over an applied changeset, stored in the
 * same history directory as the apply receipts.
 */
export type SelfModificationRollbackReceipt = {
  kind: 'rollback';
  /** References the original applied changeId being rolled back. */
  changeId: string;
  rollbackId: string;
  requestedBy: string;
  createdAt: string;
  success: boolean;
  restoredFiles: number;
  skippedConflicts: SelfModificationRollbackConflict[];
  changes: SelfModificationRollbackReceiptChange[];
  summary: string;
  traceId?: string | null;
  runId?: string | null;
  sessionId?: string | null;
};

export const PREVIEW_TTL_MS = 60 * 60 * 1000;

export const ALLOWED_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.ps1']);

/** @deprecated Prefer SelfModificationPathPolicyService — kept for soft compatibility. */
export const ALLOWED_TOP_LEVEL_DIRS = new Set(['src', 'tests', 'config', 'scripts', 'skills', 'plugins', 'docs']);

export const LAUNCHER_TOUCH_PATTERNS = [
 /^scripts\/launch-zavorth/i,
 /^scripts\/install-windows-startup\.ps1$/i,
 /^src\/index\.ts$/i,
 /^src\/services\/(Omni|ZavorthBridge|ZavorthAIGateway)/i,
];
