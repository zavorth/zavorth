/**
 * Inquiry lease bridge (Fase 31, F31.2).
 *
 * Converts the operator's inquiry decision into a real approval lease in
 * the canonical SQLite vault (Fase 30) with a cryptographic receipt in the
 * unified harness (Fase 29). When the option carries a
 * `suggestedDurationMinutes`, the bridge uses it; when the operator writes
 * a custom duration in the write-in field, a deterministic parser resolves
 * it. Posture ceilings act as a warning, never a block (rule 21) —
 * except in the `conservative` autonomy level, which is the safe mode.
 */

import { randomUUID } from 'node:crypto';
import type { InquiryDecisionResult, InquiryOption } from '../../domain/interaction/index.js';
import type { ApprovalLease } from '../../approval-leases/ApprovalLeaseTypes.js';
import type { GrantVaultSqliteStore } from '../../services/approval/GrantVaultSqliteStore.js';
import type { UnifiedApprovalHarnessService } from '../../services/approval/UnifiedApprovalHarnessService.js';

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
  reason: string;
};

const CONSERVATIVE_MAX_DURATION_MINUTES = 60;

const DURATION_UNITS: Readonly<Record<string, number>> = {
  minute: 1,
  minutes: 1,
  min: 1,
  mins: 1,
  m: 1,
  hour: 60,
  hours: 60,
  h: 60,
  hr: 60,
  day: 1440,
  days: 1440,
  d: 1440,
  week: 10080,
  weeks: 10080,
  w: 10080,
};

function parseDurationText(text: string): number | null {
  const normalized = text.trim().toLowerCase();
  if (normalized === 'meia hora' || normalized === 'half hour' || normalized === '30') {
    return 30;
  }
  const match = /^(\d+(?:[.,]\d+)?)\s*(.+?)\b/.exec(normalized);
  if (!match) {
    return null;
  }
  const value = Number(match[1].replace(',', '.'));
  if (Number.isNaN(value) || value <= 0) {
    return null;
  }
  const unit = match[2].trim();
  const multiplier = DURATION_UNITS[unit];
  if (multiplier === undefined) {
    return null;
  }
  const minutes = value * multiplier;
  return Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null;
}

function resolveDurationMinutes(option: InquiryOption | null, writeInText: string | null): number | null {
  if (writeInText) {
    const parsed = parseDurationText(writeInText);
    if (parsed !== null) {
      return parsed;
    }
  }
  return option?.actionPayload?.suggestedDurationMinutes ?? null;
}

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
    const durationMinutes = resolveDurationMinutes(params.option, params.writeInText);
    const receiptId = `receipt-${randomUUID()}`;
    const actionName = params.option?.actionPayload?.toolName ?? 'inquiry.decision';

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
      now: this.deps.now ?? (() => new Date()),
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
      reason: `Lease granted for ${effectiveDuration} minute(s).`,
    };
  }
}
