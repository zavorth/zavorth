import { ApprovalPostureResolver } from '../../domain/governance/posture/ApprovalPostureResolver.js';
import type {
  ApprovalPostureActiveLease,
  ApprovalPostureAutonomyLevel,
  ApprovalPostureDecision,
  ApprovalPostureEvaluationResult,
  ApprovalPostureRiskLevel,
  ApprovalPostureSource,
} from '../../domain/governance/posture/ApprovalPostureContract.js';
import { SessionApprovalLeaseCoordinator } from '../governance/SessionApprovalLeaseCoordinator.js';
import { RiskBudgetService } from '../../domain/governance/infrastructure/budget/RiskBudgetService.js';
import type {
  RiskBudgetDimension,
  RiskBudgetMode,
  RiskBudgetRiskLevel,
} from '../../contracts/risk/RiskBudgetContract.js';
import {
  ResourceDimensionRegistry,
  globalResourceDimensionRegistry,
} from '../../domain/resources/ResourceDimensionDescriptor.js';
import type { IGrantVaultStore } from '../../contracts/approval/GrantVaultContract.js';

export interface ResourceAccessEvaluationInput {
  readonly subjectId: string;
  readonly workspaceId: string;
  readonly toolName: string;
  readonly toolAliases?: readonly string[];
  readonly riskLevel?: ApprovalPostureRiskLevel;
  readonly posture?: 'cautious' | 'balanced' | 'autonomous';
  readonly autonomyLevel?: ApprovalPostureAutonomyLevel;
  readonly dimension?: RiskBudgetDimension;
  readonly amount?: number;
  readonly batchApprovalId?: string | null;
  readonly operatorApproved?: boolean;
  readonly currentTimeIso?: string;
}

export interface ResourceAccessEvaluationResult {
  readonly allowed: boolean;
  readonly requiresApproval: boolean;
  readonly decision: ApprovalPostureDecision;
  readonly reason: string;
  readonly receiptId: string;
  readonly activeLease: ApprovalPostureActiveLease | null;
  readonly remainingBudget?: number;
  readonly budgetAllowed: boolean;
}

export interface ConversationalLeaseInput {
  readonly subjectId: string;
  readonly workspaceId: string;
  readonly toolName: string;
  readonly durationMinutes: number;
  readonly reason: string;
  readonly riskClass?: ApprovalPostureRiskLevel;
}

export interface BatchApprovalAction {
  readonly toolName: string;
  readonly riskLevel?: ApprovalPostureRiskLevel;
  readonly dimension?: RiskBudgetDimension;
  readonly amount?: number;
}

export interface BatchApprovalInput {
  readonly subjectId: string;
  readonly workspaceId: string;
  readonly actions: readonly BatchApprovalAction[];
  readonly durationMinutes?: number;
  readonly reason?: string;
}

export interface BatchApprovalResult {
  readonly batchApprovalId: string;
  readonly approvedActionsCount: number;
  readonly expiresAt: string;
  readonly leaseIds: readonly string[];
  readonly receiptId: string;
}

export interface UnifiedBudgetOverview {
  readonly mode: RiskBudgetMode;
  readonly frozen: boolean;
  readonly dayKey: string;
  readonly counters: Record<string, number>;
  readonly limits: Record<string, number>;
  readonly activeLeasesCount: number;
}

export interface ResourceBudgetCoordinatorDependencies {
  readonly leaseCoordinator?: SessionApprovalLeaseCoordinator;
  readonly riskBudgetService?: RiskBudgetService;
  readonly dimensionRegistry?: ResourceDimensionRegistry;
  readonly grantStore?: IGrantVaultStore;
}

export class ResourceBudgetCoordinatorService {
  private readonly leaseCoordinator: SessionApprovalLeaseCoordinator;
  private readonly riskBudgetService: RiskBudgetService;
  private readonly dimensionRegistry: ResourceDimensionRegistry;

  public constructor(dependencies: ResourceBudgetCoordinatorDependencies = {}) {
    this.leaseCoordinator =
      dependencies.leaseCoordinator ?? new SessionApprovalLeaseCoordinator(undefined, dependencies.grantStore);
    this.riskBudgetService = dependencies.riskBudgetService ?? new RiskBudgetService();
    this.dimensionRegistry = dependencies.dimensionRegistry ?? globalResourceDimensionRegistry;
  }

  public evaluateResourceAccess(input: ResourceAccessEvaluationInput): ResourceAccessEvaluationResult {
    const currentTimeIso = input.currentTimeIso || new Date().toISOString();

    const activeLease = this.leaseCoordinator.findActiveLease(
      input.subjectId,
      input.workspaceId,
      input.toolName,
      currentTimeIso,
    );

    const mappedAutonomy: ApprovalPostureAutonomyLevel =
      input.autonomyLevel ||
      (input.posture === 'cautious' ? 'conservative' : input.posture === 'autonomous' ? 'advanced' : 'balanced');

    const postureResult: ApprovalPostureEvaluationResult = ApprovalPostureResolver.resolve({
      toolName: input.toolName,
      toolAliases: input.toolAliases ? [...input.toolAliases] : [],
      riskLevel: input.riskLevel ?? 'unknown',
      autonomyLevel: mappedAutonomy,
      activeLease,
      currentTimeIso,
    });

    let budgetAllowed = true;
    let remainingBudget: number | undefined;

    if (input.dimension) {
      const riskMapped: RiskBudgetRiskLevel =
        input.riskLevel === 'critical'
          ? 'critical'
          : input.riskLevel === 'high'
          ? 'high'
          : input.riskLevel === 'medium'
          ? 'medium'
          : input.riskLevel === 'low'
          ? 'low'
          : 'none';

      const spendDecision = this.riskBudgetService.spend({
        dimension: input.dimension,
        amount: input.amount ?? 1,
        riskLevel: riskMapped,
        toolName: input.toolName,
      });

      budgetAllowed = spendDecision.allowed;
      remainingBudget = spendDecision.remaining;
    }

    const overallAllowed = postureResult.decision === 'allow' && budgetAllowed;
    const overallRequiresApproval = postureResult.decision === 'requires_approval' || !budgetAllowed;

    let reason = postureResult.reason;
    if (!budgetAllowed) {
      reason = `Resource dimension budget exhausted: ${input.dimension}`;
    }

    return {
      allowed: overallAllowed,
      requiresApproval: overallRequiresApproval,
      decision: overallAllowed ? 'allow' : postureResult.decision,
      reason,
      receiptId: postureResult.receiptId,
      activeLease,
      remainingBudget,
      budgetAllowed,
    };
  }

  public grantConversationalLease(input: ConversationalLeaseInput): ApprovalPostureActiveLease {
    return this.leaseCoordinator.grantSessionLease({
      subjectId: input.subjectId,
      workspaceId: input.workspaceId,
      toolQualifiedName: input.toolName,
      durationMinutes: input.durationMinutes,
      reason: input.reason,
      riskClass: input.riskClass,
    });
  }

  public batchApprove(input: BatchApprovalInput): BatchApprovalResult {
    const batchApprovalId = `batch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const durationMinutes = input.durationMinutes ?? 60;
    const reason = input.reason || `Batch approval for ${input.actions.length} action(s)`;
    const leaseIds: string[] = [];

    for (const action of input.actions) {
      const lease = this.leaseCoordinator.grantSessionLease({
        subjectId: input.subjectId,
        workspaceId: input.workspaceId,
        toolQualifiedName: action.toolName,
        durationMinutes,
        reason: `${reason} [${batchApprovalId}]`,
        riskClass: action.riskLevel,
        auditCorrelationId: batchApprovalId,
      });
      leaseIds.push(lease.leaseId);
    }

    const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000).toISOString();
    const receiptId = `receipt-batch-${batchApprovalId}`;

    return {
      batchApprovalId,
      approvedActionsCount: input.actions.length,
      expiresAt,
      leaseIds,
      receiptId,
    };
  }

  public getUnifiedOverview(): UnifiedBudgetOverview {
    const riskState = this.riskBudgetService.getState();
    return {
      mode: riskState.mode,
      frozen: riskState.frozen,
      dayKey: riskState.dayKey,
      counters: { ...riskState.counters },
      limits: { ...riskState.limits },
      activeLeasesCount: this.leaseCoordinator.countActiveLeases(),
    };
  }

  public adjustPostureMode(mode: RiskBudgetMode, reason = 'Conversational posture update'): void {
    this.riskBudgetService.setMode(mode, reason);
  }
}

export const globalResourceBudgetCoordinator = new ResourceBudgetCoordinatorService();
