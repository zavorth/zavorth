import type { InstantMs } from '../../contracts';
import type { ApprovalRiskLevel } from './approval-types';
import { computePendingApprovalExpiry } from './ttl';

/** An approval request waiting for an operator. */
export interface PendingApprovalRequest {
  readonly id: string;
  readonly subject: string;
  readonly riskLevel: ApprovalRiskLevel;
  readonly requestedAt: InstantMs;
}

/** Whether a pending request is still answerable. */
export type PendingApprovalState = 'pending' | 'expired';

/** The verdict on a pending approval request at a given instant. */
export interface PendingApprovalResolution {
  readonly requestId: string;
  readonly riskLevel: ApprovalRiskLevel;
  readonly state: PendingApprovalState;
  readonly expiresAt: InstantMs;
  readonly remainingMs: number;
  readonly expired: boolean;
  /** Fail-closed: only a live request may still turn into an approval. */
  readonly mayStillBeGranted: boolean;
}

/**
 * Resolves a pending approval request at a given instant.
 *
 * The resolution is fail-closed: once the answer window has passed the
 * request is expired and can no longer become an approval. The operator has
 * to raise a new request.
 *
 * @param request - The pending request to resolve.
 * @param now - The instant the request is resolved at.
 * @returns The verdict describing the state of the request.
 */
export function resolvePendingApproval(
  request: PendingApprovalRequest,
  now: InstantMs,
): PendingApprovalResolution {
  const expiresAt = computePendingApprovalExpiry(request.riskLevel, request.requestedAt);
  const expired = now >= expiresAt;

  return {
    requestId: request.id,
    riskLevel: request.riskLevel,
    state: expired ? 'expired' : 'pending',
    expiresAt,
    remainingMs: Math.max(0, expiresAt - now),
    expired,
    mayStillBeGranted: !expired,
  };
}
