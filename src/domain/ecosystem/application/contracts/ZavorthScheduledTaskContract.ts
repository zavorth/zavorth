import { CONTRACTS } from '../../../../contracts/registry.js';
import type { ZavorthCrossSurfaceProjectionSurface } from '../../../../contracts/runtime/ZavorthCrossSurfaceRuntimeProjectionContract.js';
import type { ToolApprovalVigency, ToolResourceBounds } from '../../../../domain/security/ToolApprovalEnvelope.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_SCHEDULED_TASK_CONTRACT_VERSION = CONTRACTS.ZAVORTH_SCHEDULED_TASK;

export const ZAVORTH_SCHEDULED_TASK_APPROVAL_TOOL =
  'zavorth.scheduled-task.scope' as const;

export type ZavorthScheduledTaskStatus =
  | 'active'
  | 'paused'
  | 'expired'
  | 'revoked'
  | 'needs_reapproval'
  | 'blocked';

export type ZavorthScheduledTaskScheduleKind =
  | 'interval_minutes'
  | 'interval_hours'
  | 'daily'
  | 'weekly'
  | 'cron';

export type ZavorthScheduledTaskRenewalPolicy =
  | 'require_reapproval'
  | 'expire_and_notify'
  | 'auto_renew_disabled';

/**
 * Structurally compatible with the canonical tool approval envelope. The
 * optional `resourceBounds` field carries the signed ADR C resource limits
 * and `allowedToolNames` is present on batch envelopes produced by the
 * canonical plan flow.
 */
export type ZavorthScheduledTaskApprovalEnvelope = {
  kind: 'tool-security-approval';
  version: 1;
  approved: true;
  toolName: string;
  argsHash: string;
  issuedAt: string;
  expiresAt: string | null;
  approvalId: string | null;
  approvedBy: string | null;
  signature: string;
  allowedToolNames?: string[];
  resourceBounds?: ToolResourceBounds;
};

export type ZavorthScheduledTaskApprovalVerification = {
  ok: boolean;
  reason: string;
};

export type ZavorthScheduledTaskBudget = {
  maxRuntimeMs: number;
  maxTokens: number;
  maxToolCalls: number;
  maxNetworkRequests: number;
  maxCommands: number;
  maxMutations: number;
  maxRetries: number;
};

export type ZavorthScheduledTaskScope = {
  intent: string;
  command: string;
  workspace: string;
  surface: ZavorthCrossSurfaceProjectionSurface;
  createdBy: string;
  allowedTools: string[];
  maxMutations: number;
  maxCommands: number;
  maxNetworkRequests: number;
  maxTokens: number;
};

export type ZavorthScheduledTaskInput = {
  intent?: string | null;
  command?: string | null;
  schedule?: string | null;
  workspace?: string | null;
  surface?: ZavorthCrossSurfaceProjectionSurface | null;
  createdBy?: string | null;
  allowedTools?: string[] | null;
  budget?: Partial<ZavorthScheduledTaskBudget> | null;
  approval?: {
    ownerConfirmed?: boolean | null;
    approvalId?: string | null;
    approvedBy?: string | null;
    ttlMs?: number | null;
    /** Explicit Phase 1 mandate vigency; defaults to duration(ttlMs). */
    vigency?: ToolApprovalVigency | null;
    envelope?: ZavorthScheduledTaskApprovalEnvelope | null;
  } | null;
  policy?: {
    requireApproval?: boolean | null;
    killSwitchEnabled?: boolean | null;
    noCompound?: boolean | null;
    renewalPolicy?: ZavorthScheduledTaskRenewalPolicy | null;
  } | null;
};

export type ZavorthScheduledTaskSchedule = {
  raw: string;
  normalized: string;
  kind: ZavorthScheduledTaskScheduleKind;
  intervalMs: number;
  localTime: string | null;
  nextRunPreview: string;
};

export type ZavorthScheduledTaskCheck = {
  id: string;
  status: 'pass' | 'warn' | 'fail';
  kind:
    | 'schedule-parse'
    | 'scope-boundary'
    | 'approval-envelope'
    | 'budget-boundary'
    | 'no-compound'
    | 'kill-switch'
    | 'scheduler-adapter'
    | 'no-execution';
  summary: string;
  recommendation: string | null;
};

export type ZavorthScheduledTaskReceipt = {
  id: string;
  kind:
    | 'checkpoint-1-governed-scheduled-task-contract'
    | 'scope-envelope'
    | 'registration-preview'
    | 'policy-boundary'
    | 'no-compound-boundary'
    | 'budget-boundary'
    | 'scheduler-adapter'
    | 'execution-boundary';
  status: 'recorded' | 'ready' | 'requires-approval' | 'blocked' | 'skipped';
  summary: string;
};

export type ZavorthScheduledTaskRegistrationPlan = {
  recorded: boolean;
  schedulerServiceCompatible: boolean;
  schedulerCommand: string;
  schedulerSchedule: string;
  schedulerUserId: string;
  schedulerOptions: {
    intentText: string;
    delivery: typeof CHANNEL_IDS.telegram | 'web' | 'cli' | 'api' | null;
    budget: {
      maxRuntimeMs: number;
      retries: number;
      maxConcurrentRuns: 1;
      maxPerTaskConcurrentRuns: 1;
    };
  };
  executionPerformed: false;
  persistedToScheduler: false;
  nextAction: 'gate-2-execution-gateway-integration';
};

export type ZavorthScheduledTaskSafety = {
  preApprovedScopeOnly: true;
  noCompoundScheduling: true;
  globalKillSwitchHonored: true;
  approvalTtlRequired: true;
  budgetBoundariesRequired: true;
  noImplicitExecution: true;
  noDashboardVisualMutation: true;
  rawSecretsSerialized: false;
};

/**
 * Per-execution run evidence for a persisted scheduled task.
 * The scheduler records one row per dispatch (tick or manual trigger), so every
 * surface reads the same execution history: terminal status is authoritative,
 * `running` marks an in-flight dispatch, and `sessionId` links the run to the
 * agent session that executed it (deep-dive navigation).
 */
export type ZavorthScheduledTaskRunStatus =
  | 'running'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'timed_out';

/**
 * Delivery outcome recorded on the run, not only on the task:
 * - `delivered` — the configured delivery path accepted the result (a queued
 *   outbox envelope counts as delivered; the outbox owns what happens next) or
 *   the dispatcher reported the channels it delivered to.
 * - `failed` — the delivery machinery raised an error.
 * - `pending` — a run is in flight and no delivery has been attempted yet.
 * - `skipped` — no delivery was configured, or the delivery owner passed.
 */
export type ZavorthScheduledTaskDeliveryStatus = 'pending' | 'delivered' | 'failed' | 'skipped';

export type ZavorthScheduledTaskRunRecord = {
  id: string;
  taskId: string;
  status: ZavorthScheduledTaskRunStatus;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  sessionId: string | null;
  deliveryStatus: ZavorthScheduledTaskDeliveryStatus;
  retryAttempt: number;
  output: string | null;
  error: string | null;
};

export type ZavorthScheduledTaskRunSummary = {
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  runningRuns: number;
};

export type ZavorthScheduledTaskSnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_SCHEDULED_TASK_CONTRACT_VERSION;
  source: 'ZavorthGovernedScheduledTaskRegistryService';
  gate: 'governed-scheduled-task-contract';
  phase: 'checkpoint-1-governed-scheduled-task-contract';
  status: ZavorthScheduledTaskStatus;
  schedule: ZavorthScheduledTaskSchedule | null;
  scope: ZavorthScheduledTaskScope;
  budget: ZavorthScheduledTaskBudget;
  renewalPolicy: ZavorthScheduledTaskRenewalPolicy;
  approvalEnvelope: ZavorthScheduledTaskApprovalEnvelope | null;
  approvalVerification: ZavorthScheduledTaskApprovalVerification;
  /**
   * Batch envelope over the planned tool sequence with signed resource
   * bounds (ADR C), emitted by the canonical plan flow when the owner
   * approves a scope with allowed tools. Null when no fresh owner
   * approval exists or the plan is empty.
   */
  batchApprovalEnvelope: ZavorthScheduledTaskApprovalEnvelope | null;
  batchApprovalVerification: ZavorthScheduledTaskApprovalVerification;
  checks: ZavorthScheduledTaskCheck[];
  registration: ZavorthScheduledTaskRegistrationPlan;
  receipts: ZavorthScheduledTaskReceipt[];
  safety: ZavorthScheduledTaskSafety;
  summary: {
    checks: number;
    passedChecks: number;
    warningChecks: number;
    failedChecks: number;
    approvalVerified: boolean;
    batchApprovalVerified: boolean;
    registrationReady: boolean;
    blockedByKillSwitch: boolean;
    blockedByNoCompound: boolean;
    expiredApproval: boolean;
    executionPerformed: false;
  };
  commands: {
    report: 'npx tsx scripts/zavorth-governed-scheduled-tasks.ts';
    json: 'npx tsx scripts/zavorth-governed-scheduled-tasks.ts --json';
    approvedPreview: 'npx tsx scripts/zavorth-governed-scheduled-tasks.ts --json --owner-confirmed --approval=schedule-owner-ok';
    check: 'node scripts/zavorth-governed-scheduled-tasks-check.mjs';
  };
  narrative: {
    headline: string;
    operatorSummary: string;
    nextAction: string;
  };
};
