import type { PermissionRequest } from '../../../../contracts/PermissionRequest.js';
import { formatPostApprovalEffectReply } from '../../../../services/PermissionService.js';
import type { PostApprovalEffectResult } from '../../../../services/PermissionService.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { composeSurfaceDecisionSpine } from '../../../governance/application/services/SurfaceDecisionSpineComposer.js';
import type { ComposeSurfaceDecisionSpineInput } from '../../../governance/application/services/SurfaceDecisionSpineComposer.js';
import { SurfaceDecisionSpine } from '../../../../services/approvals/SurfaceDecisionSpine.js';
import type {
  SurfaceDecisionReceipt,
} from '../../../../services/approvals/SurfaceDecisionContract.js';
import type { SurfaceDecisionResolveInput } from '../../../../services/approvals/SurfaceDecisionSpine.js';
import { surfaceChoiceToPermissionScopeWord } from '../../../../services/approvals/HeadlessPermissionDecisionService.js';
import type { HeadlessPermissionDecisionService } from '../../../../services/approvals/HeadlessPermissionDecisionService.js';
import { TaskDecisionPort } from '../../../../services/approvals/ports/TaskDecisionPort.js';
import type { TaskDecisionEngine } from '../../../../services/approvals/ports/TaskDecisionPort.js';
import { PermissionRegistryPort } from '../../../../services/approvals/ports/PermissionRegistryPort.js';
import { ServiceRegistry } from '../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../bootstrap/ServiceTokens.js';

/** Role table used by the spine access gate: userId → granted roles. */
export type OperatorDecisionRoleTable = Record<string, string[]>;

export type OperatorDecisionSpineServiceDeps = {
  /** Task decision engine bound to the caller's task store. */
  taskApproval: TaskDecisionEngine;
  /** Live pending task approval references for cross-surface pending listings. */
  listPendingTaskApprovalRefs: () => string[];
  /** Headless permission decision engine bound to the permission registry. */
  headlessPermissions: Pick<HeadlessPermissionDecisionService, 'decide'>;
  /** Live pending permission references for cross-surface pending listings. */
  listPendingPermissionRefs: () => string[];
  /** Role table for the spine access gate; defaults to config.telegramUserRoles on Telegram. */
  resolveUserRoles: () => OperatorDecisionRoleTable;
  /** Host trust status; an unauthorized host gates decisions into read-only mode. */
  hostIdentityStatus: () => { authorized: boolean } | null;
  /** Resolves a permission reference (ordinal-aware) for post-approval effects. */
  resolvePermissionReference: (ref: string) => Promise<PermissionRequest>;
  /** Runs the central post-approval effects of an approved permission. */
  runPostApprovalEffects: (permission: PermissionRequest) => Promise<PostApprovalEffectResult[]>;
  /** Opt-in spine advisor; OFF (unused) when omitted. */
  smartAdvisor?: ComposeSurfaceDecisionSpineInput['smartAdvisor'];
};

/**
 * Central assembly of the operator decision spine: the universal resolve()
 * path behind /approve, /reject and the task/permission callbacks of every
 * surface. Each channel injects its own engines (task approval, headless
 * permission decisions, role table, host trust); the spine composition, the
 * access gate and the post-approval effect dispatch live here, so any surface
 * that provides the deps gets identical decision semantics for free.
 */
export class OperatorDecisionSpineService {
  private readonly spine: SurfaceDecisionSpine;

  constructor(private readonly deps: OperatorDecisionSpineServiceDeps) {
    this.spine = this.buildSpine();
  }

  /** Injection/access seam for cross-surface resolvers reusing one spine. */
  public getSpine(): SurfaceDecisionSpine {
    return this.spine;
  }

  public async resolve(input: SurfaceDecisionResolveInput): Promise<SurfaceDecisionReceipt> {
    return this.spine.resolve(input);
  }

  private buildSpine(): SurfaceDecisionSpine {
    const spine = composeSurfaceDecisionSpine({
      accessGate: ({ userId }) => this.checkDecisionAccess(userId),
      smartAdvisor: this.deps.smartAdvisor,
    });

    spine.registerDecisionPort(
      'task',
      new TaskDecisionPort(this.deps.taskApproval, {
        pendingRefs: () => this.deps.listPendingTaskApprovalRefs(),
      }),
    );
    spine.registerDecisionPort(
      'permission',
      new PermissionRegistryPort(async ({ reference, action, scope, actorId }) => {
        const outcome = await this.deps.headlessPermissions.decide({
          reference,
          action,
          scopeWord: surfaceChoiceToPermissionScopeWord(scope),
          actorId: actorId ?? '',
        });
        if (!outcome.resolved || action !== 'approve') {
          return { resolved: outcome.resolved, receiptText: outcome.receiptText };
        }
        // Central post-approval effects (for example selfmod apply/rollback)
        // run right after the approve decision and join the receipt honestly.
        const effectReply = formatPostApprovalEffectReply(
          await this.runPostApprovalEffectsForReference(reference),
        );
        return {
          resolved: outcome.resolved,
          receiptText: effectReply ? `${outcome.receiptText}\n\n${effectReply}` : outcome.receiptText,
        };
      }, {
        pendingRefs: () => this.deps.listPendingPermissionRefs(),
      }),
    );
    if (!ServiceRegistry.has(ServiceTokens.OperatorSurfaceDecisionSpine)) {
      ServiceRegistry.register(ServiceTokens.OperatorSurfaceDecisionSpine, spine);
    }
    return spine;
  }

  /**
   * Spine-side mirror of the operator guard pair (admin role first, host
   * writability second) with the exact same rejection messages, so the
   * routed decision path and any direct methods enforce one policy.
   */
  private async checkDecisionAccess(userId: string | null): Promise<{
    allowed: boolean;
    reason?: string;
  }> {
    if (!userId) {
      return { allowed: false, reason: 'Invalid user ID.' };
    }
    const userRoles = this.deps.resolveUserRoles()?.[userId] || ['admin'];
    if (!userRoles.includes('admin')) {
      return { allowed: false, reason: 'Only administrators can decide on approvals/permissions.' };
    }
    const status = this.deps.hostIdentityStatus();
    if (status && !status.authorized) {
      return {
        allowed: false,
        reason: 'New host detected. Zavorth is in read-only mode until /hostauth trust.',
      };
    }
    return { allowed: true };
  }

  /**
   * Runs the central post-approval effects for an approved permission
   * reference. Resolution failures are warn-logged and reported as an honest
   * failed effect instead of silently vanishing behind the approval receipt.
   */
  private async runPostApprovalEffectsForReference(reference: string): Promise<PostApprovalEffectResult[]> {
    try {
      const permission = await this.deps.resolvePermissionReference(String(reference || '').trim());
      return await this.deps.runPostApprovalEffects(permission);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[OperatorDecisionSpine] post-approval effect dispatch failed', { error: err.message });
      return [
        {
          key: 'post-approval effects',
          success: false,
          summary: `could not run the approved effect: ${err.message}`,
        },
      ];
    }
  }
}
