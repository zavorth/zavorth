/**
 * Central policy for operator-choosable approval scopes. One decision table
 * shared by every surface — the Telegram permission keyboard and the
 * approval-card engine consume the same scopes, so no surface can offer a
 * wider or narrower choice than the domain allows.
 */

import type { PermissionRequest, PermissionScope } from '../../../../contracts/core/PermissionRequest.js';

export type PermissionScopeContext = 'binding' | 'readonly' | 'ui' | 'standard';

export type ApprovalScopeChoice = {
  scopes: PermissionScope[];
  context: PermissionScopeContext;
};

const SCOPE_WORDS = new Set<PermissionScope>(['once', 'session', 'workspace', 'persistent']);

export function resolveApprovalScopes(
  permission: Pick<PermissionRequest, 'executor' | 'kind'>,
): ApprovalScopeChoice {
  if (permission.executor === 'external_executor' && permission.kind === 'agent_binding') {
    return { scopes: ['workspace', 'persistent'], context: 'binding' };
  }
  const readonlyCases =
    (permission.executor === 'external_executor' || permission.executor === 'file_delivery') &&
    permission.kind === 'workspace_access';
  const toolAccessCases =
    permission.executor === 'aistudio' &&
    (permission.kind === 'builtin_tool_access' || permission.kind === 'service_access');
  if (readonlyCases || toolAccessCases) {
    return { scopes: ['once', 'workspace'], context: 'readonly' };
  }
  if (permission.executor === 'zavorthBridge' && permission.kind === 'ui_permission') {
    return { scopes: ['session', 'once'], context: 'ui' };
  }
  return { scopes: ['once', 'session', 'persistent'], context: 'standard' };
}

/** Exact scope word or null — anything else is decision-note material. */
export function parseApprovalScopeWord(word: string): PermissionScope | null {
  const normalized = String(word || '')
    .trim()
    .toLowerCase();
  return SCOPE_WORDS.has(normalized as PermissionScope) ? (normalized as PermissionScope) : null;
}
