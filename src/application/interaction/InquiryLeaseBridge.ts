/**
 * Inquiry lease bridge.
 *
 * Converts the operator's inquiry decision into a real approval lease in
 * the canonical SQLite vault with a cryptographic receipt in the
 * unified harness. When the option carries a
 * `suggestedDurationMinutes`, the bridge uses it. When the operator writes
 * a custom answer in the write-in field, the bridge records a one-shot
 * grant and returns the raw text — the LLM interprets it (any language,
 * any phrasing) and grants the structured lease in its next step.
 * Posture ceilings act as a warning, never a block (rule 21) — except in
 * the `conservative` autonomy level, which is the safe mode.
 */

import { randomUUID } from 'node:crypto';
import type { InquiryDecisionResult, InquiryOption } from '../../domain/surface/interaction/index.js';
import type { ApprovalLease } from '../../domain/governance/approval-leases/ApprovalLeaseTypes.js';
import type { GrantVaultSqliteStore } from '../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import type { UnifiedApprovalHarnessService } from '../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';

export interface InquiryLeaseBridgeDeps {
  vault: Pick<GrantVaultSqliteStore, 'createLease'>;
  harness: Pick<UnifiedApprovalHarnessService, 'recordDecisionReceipt'>;
  now?: () => Date;
}

export type InquiryLeaseOutcome = {
  leaseId: string | null;
  receiptId: string;
  durationMinutes: number | null;
  postureWarning: string | null;
  writeInText: string | null;
  reason: string;
};

const CONSERVATIVE_MAX_DURATION_MINUTES = 60;

function buildLease(params: {
  subjectId: string;
  workspaceId: string;
  toolQualifiedName: string;
  riskClass: ApprovalLease['riskClassAtGrant'];
  durationMinutes: number;
  grantReason: string;
  now: () => Date;
}): ApprovalLease {
  const nowIso = params.now().toISOString();
  const expiresAt = new Date(params.now().getTime() + params.durationMinutes * 60_000).toISOString();
  return {
    leaseId: `lease-${randomUUID()}`,
    subjectId: params.subjectId,
    workspaceId: params.workspaceId,
    toolQualifiedName: params.toolQualifiedName,
    toolFingerprint: `${params.toolQualifiedName}#${params.riskClass}`,
    riskClassAtGrant: params.riskClass,
    allowedOperations: [params.toolQualifiedName],
    createdAt: nowIso,
    expiresAt,
    grantReason: params.grantReason,
    grantSource: 'user_confirmed',
    auditCorrelationId: `inquiry-${randomUUID()}`,
  };
}

export class InquiryLeaseBridge {
  private readonly deps: InquiryLeaseBridgeDeps;

  constructor(deps: InquiryLeaseBridgeDeps) {
    this.deps = deps;
  }

  public processDecision(params: {
    decision: InquiryDecisionResult;
    option: InquiryOption | null;
    writeInText: string | null;
    subjectId: string;
    workspaceId: string;
    autonomyLevel: string;
    postureCeilingMinutes: number | null;
  }): InquiryLeaseOutcome {
    const receiptId = `receipt-${randomUUID()}`;
    const actionName = params.option?.actionPayload?.toolName ?? 'inquiry.decision';
    const now = this.deps.now ?? (() => new Date());

    if (params.writeInText) {
      this.deps.harness.recordDecisionReceipt({
        approvalId: params.decision.promptId,
        actionName,
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'operator',
        reason: params.writeInText,
      });
      return {
        leaseId: null,
        receiptId,
        durationMinutes: null,
        postureWarning: null,
        writeInText: params.writeInText,
        reason: `Operator wrote a custom answer: "${params.writeInText}". The agent interprets it and grants the structured lease.`,
      };
    }

    const durationMinutes = params.option?.actionPayload?.suggestedDurationMinutes ?? null;

    if (durationMinutes === null) {
      this.deps.harness.recordDecisionReceipt({
        approvalId: params.decision.promptId,
        actionName,
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'operator',
        reason: params.option?.label ?? 'Inquiry resolved without a temporal lease.',
      });
      return {
        leaseId: null,
        receiptId,
        durationMinutes: null,
        postureWarning: null,
        writeInText: null,
        reason: 'Decision recorded as a one-shot grant without a temporal lease.',
      };
    }

    let postureWarning: string | null = null;
    if (params.autonomyLevel === 'conservative' && durationMinutes > CONSERVATIVE_MAX_DURATION_MINUTES) {
      postureWarning = `Conservative level caps leases at ${CONSERVATIVE_MAX_DURATION_MINUTES} minutes; requested ${durationMinutes} minutes was clamped.`;
    } else if (params.postureCeilingMinutes !== null && durationMinutes > params.postureCeilingMinutes) {
      postureWarning = `Duration ${durationMinutes} minutes exceeds the standard posture ceiling of ${params.postureCeilingMinutes} minutes.`;
    }

    const effectiveDuration =
      params.autonomyLevel === 'conservative' && durationMinutes > CONSERVATIVE_MAX_DURATION_MINUTES
        ? CONSERVATIVE_MAX_DURATION_MINUTES
        : durationMinutes;

    const lease = buildLease({
      subjectId: params.subjectId,
      workspaceId: params.workspaceId,
      toolQualifiedName: actionName,
      riskClass: params.option?.actionPayload?.riskLevel ?? 'unknown',
      durationMinutes: effectiveDuration,
      grantReason: params.option?.label ?? 'Inquiry decision with temporal scope.',
      now,
    });

    this.deps.vault.createLease(lease);

    this.deps.harness.recordDecisionReceipt({
      approvalId: params.decision.promptId,
      actionName,
      choice: 'allow',
      scope: 'duration',
      durationMinutes: effectiveDuration,
      resolvedBy: 'operator',
      reason: params.option?.label ?? 'Inquiry decision with temporal scope.',
      grantId: lease.leaseId,
    });

    return {
      leaseId: lease.leaseId,
      receiptId,
      durationMinutes: effectiveDuration,
      postureWarning,
      writeInText: null,
      reason: `Lease granted for ${effectiveDuration} minute(s).`,
    };
  }
}
