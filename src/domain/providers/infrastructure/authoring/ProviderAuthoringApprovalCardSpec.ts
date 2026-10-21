/**
 * Provider authoring approval-card spec: the feature's content contract with
 * the unified approval-card engine. The feature decides the content (subject,
 * reason, harness summary, approval target, metadata); the engine decides the
 * presentation (envelope, affordance, ordinals, i18n). The spec never widens
 * the approval scope.
 */

import type { ApprovalCardSpec } from '../../../surface/application/approval-card/index.js';

export type ProviderAuthoringApprovalCardInput = {
  providerId: string;
  /** Humanized reason the surface prepared for this authored provider. */
  reason: string;
  /** Central approval id; absent when no registry is wired. */
  approvalId?: string | null;
  /** Number of contract harness checks the candidate passed. */
  harnessPassedCount?: number | null;
  /** Number of contract harness checks the candidate failed. */
  harnessFailedCount?: number | null;
  /** Path of the drafted artifact awaiting the decision. */
  candidateDir?: string | null;
  channel?: string | null;
  locale?: string | null;
};

export function buildProviderAuthoringApprovalCardSpec(
  input: ProviderAuthoringApprovalCardInput,
): ApprovalCardSpec | null {
  const approvalId = String(input.approvalId || '').trim();
  if (!approvalId) {
    return null;
  }

  const providerId = String(input.providerId || '').trim() || 'provider';
  const lines: ApprovalCardSpec['lines'] = [];
  if (typeof input.harnessPassedCount === 'number') {
    const failed = typeof input.harnessFailedCount === 'number' ? input.harnessFailedCount : 0;
    lines.push({ kind: 'raw', text: `Contract harness: ${input.harnessPassedCount} passed, ${failed} failed.` });
  }
  if (input.candidateDir) {
    lines.push({ kind: 'raw', text: `Drafted artifact: ${input.candidateDir}` });
  }

  return {
    subject: `provider/author/${providerId}`,
    reason: input.reason,
    lines,
    approval: { permissionId: approvalId },
    channel: input.channel ?? null,
    locale: input.locale ?? null,
    metadata: {
      providerId,
      approvalId,
      harnessPassedCount: input.harnessPassedCount ?? null,
      harnessFailedCount: input.harnessFailedCount ?? null,
      candidateDir: input.candidateDir ?? null,
    },
  };
}
