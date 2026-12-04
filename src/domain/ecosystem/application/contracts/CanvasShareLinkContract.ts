import { CONTRACTS } from '../../../../contracts/registry.js';
export const ZAVORTH_SHARE_LINK_CONTRACT_VERSION = CONTRACTS.ZAVORTH_SHARE_LINK;

export type CanvasSharePermission = 'view' | 'comment';

export interface CanvasShareLink {
  readonly token: string;
  readonly sessionId: string;
  readonly attemptId: string;
  readonly variantId?: string;
  readonly permission: CanvasSharePermission;
  readonly shareableUrl: string;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly revoked: boolean;
  readonly accessCount: number;
  readonly lastAccessedAt?: string;
}

export interface CreateShareLinkInput {
  readonly sessionId: string;
  readonly attemptId?: string;
  readonly variantId?: string;
  readonly permission?: CanvasSharePermission;
  readonly ttlMs?: number; // default: 30 minutes
  readonly createdBy?: string;
}

export interface ShareAccessValidationResult {
  readonly allowed: boolean;
  readonly link?: CanvasShareLink;
  readonly reason?: string;
}
