/**
 * Canonical permission service contract and collaborator seams.
 *
 * IPermissionService is the public interface of the permission hub; the
 * collaborator seams (config snapshotter, telemetry recorder, high risk
 * gate, approval receipt recorder) keep the application layer free of
 * legacy-root concretes, which are bound by infrastructure adapters.
 */
import type {
  PermissionRequest,
  PermissionStatus,
} from '../../../../contracts/core/PermissionRequest.js';
import type {
  ApprovalChoice,
  GrantScope,
} from '../../../../contracts/approval/UnifiedApprovalContract.js';
import type { ApprovalPostureRiskLevel } from '../../../governance/posture/ApprovalPostureContract.js';

export type PermissionMetadataValue = string | number | boolean | null | Record<string, unknown> | unknown[];

export type CreatePermissionInput = {
  task_id?: string | null;
  executor: string;
  kind: string;
  scope?: PermissionRequest['scope'];
  workspace?: string | null;
  requested_value?: string | null;
  resolved_value?: string | null;
  reason: string;
  requested_by?: string | null;
  metadata?: Record<string, PermissionMetadataValue>;
};

export type PermissionPatch = {
  scope?: PermissionRequest['scope'];
  workspace?: string | null;
  requested_value?: string | null;
  resolved_value?: string | null;
  reason?: string;
  decision_note?: string | null;
  metadata?: Record<string, PermissionMetadataValue>;
  /** @deprecated Ignored — TOTP removed from product. */
  approval_code?: string | null;
  totp?: string | null;
  code?: string | null;
};

/** Outcome a registered post-approval effect reports back to the caller. */
export type PostApprovalEffectOutcome = {
  success: boolean;
  summary: string;
};

/** Effect handler invoked after an approve decision for `${executor}:${kind}`. */
export type PostApprovalEffectHandler = (request: PermissionRequest) => Promise<PostApprovalEffectOutcome>;

/** Dispatch result: the effect key plus its honest outcome. */
export type PostApprovalEffectResult = PostApprovalEffectOutcome & {
  /** `${executor}:${kind}` the result belongs to. */
  key: string;
};

export type HighRiskGateResult = {
  ok: boolean;
  reason: string;
  highRisk: boolean;
};

export type HighRiskGate = {
  assertApprovalGate(input: {
    risk: {
      riskLevel: string | number | null;
      requiresHighRiskPin: boolean;
      metadata: Record<string, unknown>;
    };
    approvalGranted: boolean;
  }): HighRiskGateResult;
  formatGateFailure(gate: HighRiskGateResult): string;
};

export type ConfigSnapshotter = {
  snapshot(key: string): void;
};

export type TelemetryRecorder = {
  record(input: {
    traceId: string;
    source: string;
    eventType: string;
    status: string;
    payload: Record<string, unknown>;
  }): Promise<unknown>;
};

export type ApprovalReceiptRecorder = {
  recordDecisionReceipt(input: {
    approvalId: string;
    actionName: string;
    choice: ApprovalChoice;
    scope: GrantScope;
    durationMinutes?: number;
    resolvedBy: string;
    reason?: string;
    grantId?: string | null;
  }): unknown;
  concedeGrant(input: {
    namespace: string;
    scope: GrantScope;
    grantedBy: string;
    durationMinutes?: number;
    sessionId?: string;
    riskLevel?: ApprovalPostureRiskLevel;
  }): unknown;
};

export type SurfaceChoiceMapper = (choice: 'once' | 'session' | 'always' | 'deny') => {
  choice: ApprovalChoice;
  scope: GrantScope;
};

export type PendingApprovalTtlTable = Record<ApprovalPostureRiskLevel, number>;

export interface IPermissionService {
  registerPostApprovalEffect(executor: string, kind: string, handler: PostApprovalEffectHandler): void;
  runPostApprovalEffects(request: PermissionRequest): Promise<PostApprovalEffectResult[]>;
  createRequest(input: CreatePermissionInput): Promise<PermissionRequest>;
  listRequests(status: PermissionStatus | 'all', limit: number): Promise<PermissionRequest[]>;
  getRequest(permissionId: string): Promise<PermissionRequest | undefined>;
  updateRequest(permissionId: string, patch: PermissionPatch): Promise<PermissionRequest>;
  approveRequest(permissionId: string, decidedBy: string | null, patch: PermissionPatch): Promise<PermissionRequest>;
  rejectRequest(permissionId: string, decidedBy: string | null, note?: string | null): Promise<PermissionRequest>;
  expireStalePendingRequests(now: Date): Promise<PermissionRequest[]>;
  grantPolicy(input: CreatePermissionInput): Promise<PermissionRequest>;
  findApprovedRequest(
    executor: string,
    kind: string,
    workspace: string | null,
    metadataMatch?: Record<string, PermissionMetadataValue>,
  ): Promise<PermissionRequest | undefined>;
  listApprovedRequests(
    executor?: string,
    kind?: string,
    workspace?: string | null,
    metadataMatch?: Record<string, PermissionMetadataValue>,
  ): Promise<PermissionRequest[]>;
  findApprovedExternalExecutorBinding(
    workspace: string | null,
    agentRole: string | null,
    metadataMatch?: Record<string, PermissionMetadataValue>,
  ): Promise<PermissionRequest | undefined>;
}
