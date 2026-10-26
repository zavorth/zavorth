/**
 * Canonical mutation plane contract.
 *
 * IMutationPlane is the public interface of the Zavorth mutation plan hub;
 * the concrete service lives in the security infrastructure mutation module.
 */
import type {
  ZavorthApprovalDescriptor,
  ZavorthMutationDomain,
  ZavorthMutationPlan,
  ZavorthMutationRiskLevel,
  ZavorthReadinessGate,
  ZavorthResourceImpact,
  ZavorthRetentionPolicy,
} from '../../../../contracts/runtime/ZavorthMutationPlaneContract.js';

export type CreateZavorthMutationPlanInput = {
  domain: ZavorthMutationDomain;
  actionId: string;
  title: string;
  summary: string;
  requestedBy?: string | null;
  sourceSurface?: string | null;
  riskLevel?: ZavorthMutationRiskLevel;
  approvalRequired?: boolean;
  approvalReason?: string | null;
  resourceImpact?: Partial<ZavorthResourceImpact> | null;
  readinessGates?: ZavorthReadinessGate[];
  retentionPolicy?: Partial<ZavorthRetentionPolicy> | null;
  validationPlan?: string[];
  rollbackPlan?: string[];
  payload?: Record<string, unknown>;
  ttlMs?: number | null;
};

export type ZavorthMutationPlanListOptions = {
  limit?: number;
  includeExpired?: boolean;
};

export interface IMutationPlane {
  createPlan(input: CreateZavorthMutationPlanInput): ZavorthMutationPlan;
  readPlan(planId: string): ZavorthMutationPlan | null;
  listPlans(options: ZavorthMutationPlanListOptions): ZavorthMutationPlan[];
  approvePlan(
    planId: string,
    input: { permissionId?: string | null; approvedBy?: string | null; scope?: ZavorthApprovalDescriptor['defaultScope'] },
  ): ZavorthMutationPlan;
  attachApproval(
    planId: string,
    input: { permissionId?: string | null; status?: ZavorthApprovalDescriptor['status']; reason?: string | null },
  ): ZavorthMutationPlan;
  markApplied(planId: string, summary: string, appliedActions: string[]): ZavorthMutationPlan;
  markBlocked(planId: string, reason: string): ZavorthMutationPlan;
  rejectPlan(planId: string, reason: string, rejectedBy?: string | null): ZavorthMutationPlan;
  deferPlan(planId: string, reason: string, deferredBy?: string | null): ZavorthMutationPlan;
  pruneExpired(nowMs: number): number;
}
