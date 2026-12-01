import type { ApprovalResult, ClarifyResult } from '@zavorth/gateway-client-core';

interface PendingSurfaceRequest {
  readonly method: 'approval' | 'clarify';
  readonly resolve: (result: ApprovalResult | ClarifyResult) => void;
}

const pendingRequests = new Map<string, PendingSurfaceRequest>();

export function registerSurfaceServerRequest(
  requestId: string,
  method: 'approval' | 'clarify',
): Promise<ApprovalResult | ClarifyResult> {
  if (pendingRequests.has(requestId)) return Promise.reject(new Error('Duplicate surface request'));
  return new Promise((resolve) => pendingRequests.set(requestId, { method, resolve }));
}

export function resolveSurfaceServerRequest(
  requestId: string,
  method: 'approval' | 'clarify',
  result: ApprovalResult | ClarifyResult,
): boolean {
  const pending = pendingRequests.get(requestId);
  if (!pending || pending.method !== method) return false;
  pendingRequests.delete(requestId);
  pending.resolve(result);
  return true;
}

export function hasSurfaceServerRequest(requestId: string, method: 'approval' | 'clarify'): boolean {
  return pendingRequests.get(requestId)?.method === method;
}
