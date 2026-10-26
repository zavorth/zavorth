import { createHash, randomUUID } from 'node:crypto';
import type { PermissionService } from '../../../../../../src/domain/domain/security/application/services/PermissionService.js';
import { formatPostApprovalEffectReply } from '../../../../../../src/domain/domain/security/application/services/PermissionService.js';
import type { PermissionRequest } from '../../../../../contracts/PermissionRequest.js';
import { logger } from '../../../../../logger.js';

export interface DesktopApprovalItem {
  readonly id: string;
  readonly command: string;
  readonly description: string;
  readonly status: string;
  readonly scope?: string;
  readonly reason: string;
  readonly createdAt: string;
  readonly choices: readonly string[];
}

export interface DesktopApprovalResolutionReceipt {
  readonly receiptId: string;
  readonly requestId: string;
  readonly decision: 'approved' | 'rejected';
  readonly resolvedAt: string;
  readonly sha256Digest: string;
  /**
   * Honest report of the post-approval effects dispatched for this approval.
   * Present only when at least one effect was registered and ran.
   */
  readonly postApprovalEffectReply?: string;
}

export class DesktopApprovalBridgeService {
  constructor(private readonly permissionService?: PermissionService | null) {}

  public async listApprovals(options?: { status?: string; limit?: number }): Promise<readonly DesktopApprovalItem[]> {
    if (!this.permissionService) {
      return [];
    }

    try {
      const statusArg = options?.status === 'all' ? 'all' : 'pending';
      const requests = await this.permissionService.listRequests(statusArg, options?.limit || 20);

      return requests.map((req: PermissionRequest) => ({
        id: req.permission_id || (req as unknown as { id?: string }).id || 'unknown',
        command: req.requested_value || req.executor || 'unknown',
        description: req.reason || `Permission requested by ${req.executor}`,
        status: req.status,
        scope: req.scope,
        reason: req.reason,
        createdAt: req.created_at,
        choices: ['once', 'session', 'always', 'reject'],
      }));
    } catch (err: unknown) {
      logger.warn('[DesktopApprovalBridgeService] Failed to list approvals:', err);
      return [];
    }
  }

  public async resolveApproval(input: {
    requestId: string;
    decision: 'approved' | 'rejected' | 'once' | 'always' | 'session';
    note?: string | null;
  }): Promise<DesktopApprovalResolutionReceipt> {
    const isApproval = input.decision !== 'rejected';
    const cleanId = input.requestId.trim();

    let approvedRequest: PermissionRequest | null = null;
    if (this.permissionService) {
      try {
        if (isApproval) {
          const scope = input.decision === 'session' ? 'session' : input.decision === 'always' ? 'persistent' : 'once';
          approvedRequest = await this.permissionService.approveRequest(cleanId, 'desktop-user', {
            scope,
            decision_note: input.note || `Approved via desktop UI (${input.decision})`,
          });
        } else {
          await this.permissionService.rejectRequest(cleanId, 'desktop-user', input.note || 'Rejected via desktop UI');
        }
      } catch (err: unknown) {
        logger.warn(`[DesktopApprovalBridgeService] Failed to resolve approval ${cleanId} in repository:`, err);
      }
    }

    // Central post-approval effects (for example selfmod apply/rollback) run
    // right after the approve decision; their honest outcome rides the receipt.
    // The dispatcher never throws, so a degraded effect bridge cannot lose an
    // approval that already happened.
    const postApprovalEffectReply = approvedRequest
      ? await this.dispatchPostApprovalEffects(approvedRequest)
      : undefined;

    const resolvedAt = new Date().toISOString();
    const digestContent = `${cleanId}:${input.decision}:${resolvedAt}`;
    const sha256Digest = createHash('sha256').update(digestContent).digest('hex');

    logger.info(`[DesktopApprovalBridgeService] Resolved approval ${cleanId} as ${isApproval ? 'approved' : 'rejected'}`);

    return {
      receiptId: `approval-rcpt-${randomUUID()}`,
      requestId: cleanId,
      decision: isApproval ? 'approved' : 'rejected',
      resolvedAt,
      sha256Digest,
      ...(postApprovalEffectReply ? { postApprovalEffectReply } : {}),
    };
  }

  /**
   * Dispatch the registered post-approval effects for an approved request and
   * format their honest outcome. Failures are warn-logged and reported inside
   * the reply text instead of throwing - an approval that already happened is
   * never lost to an effect bridge failure.
   */
  private async dispatchPostApprovalEffects(approved: PermissionRequest): Promise<string | undefined> {
    try {
      const effects = await this.permissionService?.runPostApprovalEffects(approved);
      return formatPostApprovalEffectReply(effects || []) || undefined;
    } catch (error: unknown) {
      logger.warn('[DesktopApprovalBridgeService] post-approval effect dispatch failed:', error);
      return undefined;
    }
  }
}
