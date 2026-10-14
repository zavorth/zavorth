/**
 * Selfmod approval-card spec: the selfmod feature's content contract with the
 * unified approval-card engine. The feature decides content (subject, reason,
 * diff line, approval target, metadata); the engine decides presentation
 * (envelope, affordance, ordinals, i18n). Mutations are once-only by policy —
 * the spec never widens the approval scope.
 */

import type { ApprovalCardSpec } from '../../../surface/application/approval-card/index.js';
import { tService } from '../../../../i18n/services.js';

export type SelfmodApprovalCardInput = {
  /** Humanized reason the surface prepared for this preview result. */
  reason: string;
  /** Preview outcome — only successful previews open a central approval. */
  success: boolean;
  /** Central approval id; absent when no registry is wired. */
  approvalId?: string | null;
  mode?: string | null;
  previewId?: string | null;
  changeCount?: number | null;
  resourceImpact?: string | null;
  diffSummary?: string | null;
  channel?: string | null;
  locale?: string | null;
};

export function buildSelfmodApprovalCardSpec(input: SelfmodApprovalCardInput): ApprovalCardSpec | null {
  const approvalId = String(input.approvalId || '').trim();
  if (!input.success || !approvalId) {
    return null;
  }

  const mode = String(input.mode || 'file').trim() || 'file';
  return {
    subject: `selfmod/${mode}`,
    reason: input.reason,
    lines: input.diffSummary ? [{ kind: 'raw', text: String(input.diffSummary) }] : [],
    approval: { permissionId: approvalId },
    channel: input.channel ?? null,
    locale: input.locale ?? null,
    metadata: {
      previewId: String(input.previewId || '').trim() || null,
      mode,
      changeCount: input.changeCount ?? null,
      resourceImpact: input.resourceImpact ?? null,
    },
  };
}

export function selfmodNoRegistryNote(): string {
  return tService('selfmod.preview.no_registry');
}
