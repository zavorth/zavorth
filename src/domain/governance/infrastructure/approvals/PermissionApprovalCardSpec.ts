/**
 * Permission approval-card spec: the permission plane's content contract with
 * the unified approval-card engine. The feature decides content (subject,
 * reason, request fields, approval target); the engine decides presentation
 * (envelope, affordance, human ordinals, i18n). Decision commands stay in the
 * /perm grammar so scope-aware keyboard flows keep working unchanged.
 */

import type { PermissionRequest } from '../../../../contracts/core/PermissionRequest.js';
import {
  ApprovalCardEngine,
  type ApprovalCardActionSpec,
  type ApprovalCardSpec,
} from '../../../surface/application/approval-card/index.js';
import { resolveApprovalScopes } from './PermissionScopePolicy.js';

export type PermissionApprovalCardInput = {
  permission: Pick<
    PermissionRequest,
    'permission_id' | 'executor' | 'kind' | 'reason' | 'scope' | 'workspace' | 'requested_value' | 'resolved_value'
  >;
  /** 1-based position among the pending approvals; drives the human commands. */
  ordinal: number;
  channel?: string | null;
};

/** Shared engine instance configured with the /perm command grammar. */
export const permissionApprovalCardEngine = new ApprovalCardEngine({
  commandFormatter: ({ action, reference, scope }) =>
    scope && scope !== 'once' ? `/perm ${action} ${reference} ${scope}` : `/perm ${action} ${reference}`,
});

export function buildPermissionApprovalCardSpec(input: PermissionApprovalCardInput): ApprovalCardSpec {
  const permission = input.permission;
  const { scopes, context } = resolveApprovalScopes(permission);
  const actions: ApprovalCardActionSpec[] = [
    ...scopes.map((scope) => ({ action: 'approve' as const, scope })),
    { action: 'reject' as const },
  ];
  const lines = [
    permission.workspace ? `Workspace: ${String(permission.workspace).slice(0, 160)}` : null,
    permission.requested_value ? `Request: ${String(permission.requested_value).slice(0, 160)}` : null,
    permission.resolved_value ? `Suggestion: ${String(permission.resolved_value).slice(0, 160)}` : null,
    `Scope: ${permission.scope || 'once'}`,
  ].filter((line): line is string => line !== null);

  return {
    subject: `${permission.executor}/${permission.kind}`,
    reason: String(permission.reason || '').trim(),
    lines: lines.map((text) => ({ kind: 'raw', text })),
    actions,
    approval: {
      permissionId: permission.permission_id,
      ordinal: input.ordinal,
    },
    channel: input.channel ?? null,
    metadata: {
      permissionKind: permission.kind,
      permissionScope: permission.scope || 'once',
      scopeContext: context,
      workspace: permission.workspace ?? null,
    },
  };
}
