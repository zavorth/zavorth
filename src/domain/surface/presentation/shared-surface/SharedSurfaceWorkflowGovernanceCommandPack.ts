import { config } from '../../../../shared/config/index.js';
import type { PermissionRequest } from '../../../../contracts/core/PermissionRequest.js';
import type { IMessageContext } from '../../../../contracts/core/IMessageBroker.js';
import { safeParseInt } from '../../../../ai-gateway/shared/utils/safeParseInt.js';
import type { Task } from '../../../../contracts/core/TaskContract.js';
import type { PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import { formatPostApprovalEffectReply } from '../../../../../src/domain/security/application/services/PermissionService.js';
import type { SelfModificationCommandService } from '../../../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type { SelfModificationPreviewResult } from '../../../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import {
  buildPermissionApprovalCardSpec,
  permissionApprovalCardEngine,
} from '../../../../domain/governance/infrastructure/approvals/PermissionApprovalCardSpec.js';
import { parseApprovalScopeWord } from '../../../../domain/governance/infrastructure/approvals/PermissionScopePolicy.js';
import {
  buildSelfmodApprovalCardSpec,
} from '../../../../domain/governance/infrastructure/self-modification/SelfmodApprovalCardSpec.js';
import { ApprovalCardEngine } from '../../application/approval-card/index.js';
import {
  formatPermissionDecisionReply,
  formatPermissionDetailsReply,
  formatPermissionListReply,
  formatSelfModificationPreviewReply,
  formatSelfModificationRollbackReply,
  renderSelfModificationUsage,
} from './workflow-governance/workflowGovernanceRenderers.js';
import { resolveRecentWorkflowRunIdFromTasks } from './workflow-governance/workflowGovernanceTaskResolution.js';

import {
  canApplySelfModification,
  parseSelfModificationArgs,
} from './workflow-governance/workflowGovernanceSelfModification.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { replyWithSharedSurfaceResponse } from '../../../../infrastructure/gateway/src/gateways/SharedSurfaceResponseSender.js';
import type { SurfaceCommandLifecycleObserver } from '../../application/command-lifecycle/index.js';
import type { SurfaceCommandLifecycleRecorder } from '../../application/command-lifecycle/index.js';

const selfmodApprovalCardEngine = new ApprovalCardEngine();

export type SharedSurfaceWorkflowGovernanceCommandPackDeps = {
  permissionService: PermissionService | null;
  selfModificationCommandService: SelfModificationCommandService | null;
  workflowController: {
    handleWorkflow: (ctx: IMessageContext, args: string) => Promise<void>;
  } | null;
  taskManager: {
    getRecentTasks?: (limit?: number, userId?: string) => Task[];
  } | null;
  /** Optional command lifecycle listener (task materialization, audit trails). */
  commandLifecycleObserver?: SurfaceCommandLifecycleObserver;
};

export class SharedSurfaceWorkflowGovernanceCommandPack {
  public constructor(private readonly deps: SharedSurfaceWorkflowGovernanceCommandPackDeps) {}

  public async maybeHandleCommand(ctx: IMessageContext, commandType: string, args: string): Promise<boolean> {
    switch (
      String(commandType || '')
        .trim()
        .toLowerCase()
    ) {
      case '/workflow':
        await this.handleWorkflowCommand(ctx, args);
        return true;
      case '/perm':
        await this.handlePermissionPlane(ctx, args);
        return true;
      case '/selfmod':
        await this.handleSelfModificationPlane(ctx, args);
        return true;
      default:
        return false;
    }
  }

  private async handlePermissionPlane(ctx: IMessageContext, args: string): Promise<void> {
    if (!this.deps.permissionService) {
      await ctx.reply('Permission plane unavailable in this shared runtime.');
      return;
    }

    const normalized = String(args || '').trim();
    const tokens = normalized.split(/\s+/).filter(Boolean);
    const action = String(tokens[0] || 'list')
      .trim()
      .toLowerCase();

    try {
      if (action === 'show') {
        const resolved = await this.resolvePermissionReferenceWithOrdinal(tokens[1] || '');
        if (resolved.permission.status === 'pending') {
          await this.replyPermissionOpener(ctx, resolved.permission, resolved.ordinal);
          return;
        }
        await ctx.reply(formatPermissionDetailsReply(resolved.permission));
        return;
      }

      if (action === 'approve') {
        const { permission } = await this.resolvePermissionReferenceWithOrdinal(tokens[1] || '');
        // A leading exact scope word ("once", "session", "workspace",
        // "persistent") selects the approval scope; the remaining tokens are
        // the operator's decision note.
        const scope = parseApprovalScopeWord(tokens[2] || '');
        const note = (scope ? tokens.slice(3) : tokens.slice(2)).join(' ').trim() || null;
        const updated = await this.deps.permissionService.approveRequest(
          permission.permission_id,
          String(ctx.userId || '').trim() || null,
          {
            ...(scope ? { scope } : {}),
            ...(note ? { decision_note: note } : {}),
          },
        );
        // Central post-approval effects (for example selfmod apply/rollback)
        // execute right after the approve decision and report back honestly.
        const effectReply = formatPostApprovalEffectReply(
          await this.deps.permissionService.runPostApprovalEffects(updated),
        );
        await ctx.reply(
          effectReply
            ? `${formatPermissionDecisionReply(updated, 'approve')}\n\n${effectReply}`
            : formatPermissionDecisionReply(updated, 'approve'),
        );
        return;
      }

      if (action === 'reject') {
        const { permission } = await this.resolvePermissionReferenceWithOrdinal(tokens[1] || '');
        const note = tokens.slice(2).join(' ').trim() || null;
        const updated = await this.deps.permissionService.rejectRequest(
          permission.permission_id,
          String(ctx.userId || '').trim() || null,
          note,
        );
        await ctx.reply(formatPermissionDecisionReply(updated, 'reject'));
        return;
      }

      const statusToken = String(tokens[0] || 'pending')
        .trim()
        .toLowerCase();
      const status = ['pending', 'approved', 'rejected', 'expired', 'all'].includes(statusToken)
        ? (statusToken as 'pending' | 'approved' | 'rejected' | 'expired' | 'all')
        : 'pending';
      const limitCandidate = status === statusToken ? tokens[1] : tokens[0];
      const limit = safeParseInt(String(limitCandidate || '10'), 10);
      const permissions = await this.deps.permissionService.listRequests(status, Number.isFinite(limit) ? limit : 10);
      // Single pending opener: attach Approve/Reject affordances at proposal/show time.
      if (status === 'pending' && permissions.length === 1) {
        await this.replyPermissionOpener(ctx, permissions[0], 1);
        return;
      }
      // Pending queues render click-first: one entry per approval with every
      // decision action merged into a single button set — typing ordinals is
      // only the no-button fallback.
      if (status === 'pending' && permissions.length > 1) {
        await this.replyPermissionQueue(ctx, permissions);
        return;
      }
      await ctx.reply(formatPermissionListReply(permissions, status));
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const message = error instanceof Error ? err.message : 'unknown error';
      await ctx.reply(`Permission operation failed: ${message}`);
    }
  }

  private async replyPermissionOpener(
    ctx: IMessageContext,
    permission: PermissionRequest,
    ordinal: number,
  ): Promise<void> {
    const card = await permissionApprovalCardEngine.render(
      buildPermissionApprovalCardSpec({
        permission,
        ordinal,
        channel: String(ctx.platform || 'plain'),
      }),
    );
    try {
      await replyWithSharedSurfaceResponse(ctx, card.surfaceResponse, {
        trackApprovalId: permission.permission_id,
        maxActionsPerRow: 2,
      });
    } catch {
      await ctx.reply(card.text);
    }
  }

  private async replyPermissionQueue(
    ctx: IMessageContext,
    permissions: PermissionRequest[],
  ): Promise<void> {
    const card = await permissionApprovalCardEngine.renderQueue(
      permissions.map((permission, index) =>
        buildPermissionApprovalCardSpec({
          permission,
          ordinal: index + 1,
          channel: String(ctx.platform || 'plain'),
        }),
      ),
    );
    try {
      await replyWithSharedSurfaceResponse(ctx, card.surfaceResponse, {
        maxActionsPerRow: 2,
      });
    } catch {
      await ctx.reply(card.text);
    }
  }

  private async handleWorkflowCommand(ctx: IMessageContext, args: string): Promise<void> {
    if (!this.deps.workflowController) {
      await ctx.reply('Workflow plane unavailable nesta surface compartilhada.');
      return;
    }

    try {
      await this.deps.workflowController.handleWorkflow(ctx, args);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const message = error instanceof Error ? err.message : 'unknown error';
      await ctx.reply(`Could not operate the workflow right now.\n\nReason: ${message}`);
    }
  }

  private async resolvePermissionReference(ref: string): Promise<PermissionRequest> {
    const resolved = await this.resolvePermissionReferenceWithOrdinal(ref);
    return resolved.permission;
  }

  private async resolvePermissionReferenceWithOrdinal(
    ref: string,
  ): Promise<{ permission: PermissionRequest; ordinal: number }> {
    const normalized = String(ref || '').trim();
    if (!normalized || !this.deps.permissionService) {
      throw new Error('Use /perm approve 1 (from /perm list), not a long id.');
    }

    // Ordinal: /perm approve 1 against newest pending first, then all.
    const ordinalMatch = normalized.match(/^#?(\d{1,2})$/)?.[1];
    if (ordinalMatch) {
      const index = Number(ordinalMatch) - 1;
      const pending = await this.deps.permissionService.listRequests('pending', 40);
      if (Number.isFinite(index) && index >= 0 && index < pending.length) {
        return { permission: pending[index], ordinal: index + 1 };
      }
      const all = await this.deps.permissionService.listRequests('all', 40);
      if (Number.isFinite(index) && index >= 0 && index < all.length) {
        return { permission: all[index], ordinal: index + 1 };
      }
      throw new Error('Use /perm list then /perm approve 1 (number out of range).');
    }

    const exact = await this.deps.permissionService.getRequest(normalized);
    if (exact) {
      return {
        permission: exact,
        ordinal: await this.findPermissionOrdinal(exact.permission_id),
      };
    }

    const requests = await this.deps.permissionService.listRequests('all', 200);
    const matches = requests.filter((entry) => String(entry.permission_id || '').startsWith(normalized));
    if (matches.length === 1) {
      return {
        permission: matches[0],
        ordinal: await this.findPermissionOrdinal(matches[0].permission_id),
      };
    }
    if (matches.length > 1) {
      throw new Error(
        `Ambiguous short ref. Use /perm list then /perm approve 1. Matches: ${matches
          .slice(0, 5)
          .map((entry) => String(entry.permission_id || '').slice(0, 8))
          .join(', ')}`,
      );
    }
    throw new Error('Use /perm approve 1 (from /perm list), not a long id.');
  }

  private async findPermissionOrdinal(permissionId: string): Promise<number> {
    if (!this.deps.permissionService) return 1;
    const pending = await this.deps.permissionService.listRequests('pending', 40);
    const index = pending.findIndex((entry) => entry.permission_id === permissionId);
    return index >= 0 ? index + 1 : 1;
  }

  private resolveRecentWorkflowRunId(ctx: Pick<IMessageContext, 'userId'>, keywords: string[]): string | null {
    if (!this.deps.taskManager?.getRecentTasks) {
      return null;
    }

    const requestedBy = String(ctx.userId || '').trim() || undefined;
    const recentTasks = this.deps.taskManager.getRecentTasks(50, requestedBy) || [];
    return resolveRecentWorkflowRunIdFromTasks(recentTasks, keywords);
  }

  private async handleSelfModificationPlane(ctx: IMessageContext, rawArgs: string): Promise<void> {
    if (!this.deps.selfModificationCommandService) {
      await ctx.reply('Selfmod unavailable in this shared runtime.');
      return;
    }

    if (ctx.isGroup) {
      await ctx.reply('The selfmod flow can only be used in a private/direct context.');
      return;
    }

    const parsed = parseSelfModificationArgs(rawArgs);
    if (!parsed) {
      await ctx.reply(renderSelfModificationUsage());
      return;
    }

    const requestedBy = String(ctx.userId || '').trim() || 'unknown';
    if (parsed.mode === 'rollback' && !this.canApplySelfModification(ctx)) {
      await ctx.reply(
        'You can generate selfmod previews, but reverting real changes requires owner/trusted or an authenticated operator surface.',
      );
      return;
    }

    // Channel-attested authority (BUILD mode + owner/trusted) releases core
    // paths such as src/**; without a provider the plane stays fail-closed.
    const policyContext = ctx.policyContextProvider?.() ?? {};

    const lifecycle = this.deps.commandLifecycleObserver?.({
      command: '/selfmod',
      surface: String(ctx.platform || 'unknown'),
      requestedBy,
      chatId: String(ctx.chatId || ''),
      rawInput: `/selfmod ${rawArgs}`.trim(),
    }) ?? null;

    lifecycle?.recordAccepted({
      commandType: '/selfmod',
      intent: 'self_modification',
      workspace: config.defaultWorkspace,
      executor: 'selfmod',
      requiresPlanning: false,
      requiresApproval: false,
      riskLevel: parsed.mode === 'preview' ? 1 : 2,
      metadata: {
        selfmod_mode: parsed.mode,
        ...(parsed.mode === 'preview'
          ? { target_file: parsed.filePath }
          : parsed.mode === 'goal'
            ? { selfmod_goal: parsed.goal }
            : { change_id: parsed.changeId }),
      },
    });

    const previewFileLabel = parsed.mode === 'preview' ? parsed.filePath : parsed.mode === 'goal' ? parsed.goal : '';

    try {
      if (parsed.mode === 'preview') {
        lifecycle?.recordRunning();
        const hasPolicyContext = Object.keys(policyContext).length > 0;
        const result = await (hasPolicyContext
          ? this.deps.selfModificationCommandService.createPreview(parsed.filePath, parsed.instruction, requestedBy, policyContext)
          : this.deps.selfModificationCommandService.createPreview(parsed.filePath, parsed.instruction, requestedBy));
        this.recordPreviewSettled(lifecycle, result, previewFileLabel);
        await this.replySelfmodProposalOpener(ctx, result);
        return;
      }

      if (parsed.mode === 'goal') {
        lifecycle?.recordRunning();
        const hasPolicyContext = Object.keys(policyContext).length > 0;
        const result = await (hasPolicyContext
          ? this.deps.selfModificationCommandService.createGoalPreview(parsed.goal, requestedBy, policyContext)
          : this.deps.selfModificationCommandService.createGoalPreview(parsed.goal, requestedBy));
        this.recordPreviewSettled(lifecycle, result, previewFileLabel);
        await this.replySelfmodProposalOpener(ctx, result);
        return;
      }

      lifecycle?.recordRunning();
      const result = await this.deps.selfModificationCommandService.rollbackChangeSet(parsed.changeId, requestedBy);
      lifecycle?.recordSettled({
        success: result.success,
        metadata: {
          change_id: parsed.changeId,
          restored_files: result.restoredFiles,
        },
        resultSummary: result.summary,
        errorSummary: result.success ? null : result.summary,
      });
      await ctx.reply(formatSelfModificationRollbackReply(result));
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const message = error instanceof Error ? err.message : 'unknown error';
      lifecycle?.recordSettled({
        success: false,
        metadata: {},
        resultSummary: message,
        errorSummary: message,
      });
      await ctx.reply(`Could not operate selfmod right now.\n\nReason: ${message}`);
    }
  }

  private recordPreviewSettled(
    lifecycle: SurfaceCommandLifecycleRecorder | null,
    result: Pick<
      SelfModificationPreviewResult,
      'success' | 'mode' | 'previewId' | 'summary' | 'diffSummary' | 'changeCount' | 'relativePath'
    >,
    previewFileLabel: string,
  ): void {
    lifecycle?.recordSettled({
      success: result.success,
      metadata: {
        preview_id: result.previewId,
        target_file: result.relativePath || previewFileLabel,
        selfmod_preview_mode: result.mode,
        selfmod_change_count: result.changeCount || null,
      },
      targetFiles: result.relativePath
        ? [result.relativePath]
        : result.mode === 'goal'
          ? []
          : [previewFileLabel],
      diffSummary: result.diffSummary || null,
      resultSummary: result.summary,
      errorSummary: result.success ? null : result.summary,
    });
  }

  private async replySelfmodProposalOpener(
    ctx: IMessageContext,
    result: {
      success: boolean;
      mode: 'file' | 'goal' | 'multi';
      previewId?: string;
      approvalId?: string | null;
      relativePath?: string;
      relativePaths?: string[];
      summary: string;
      diffSummary?: string;
      changeCount?: number;
      resourceImpact?: string;
      validationPlan?: string[];
      optimizationAnalysis?: Parameters<typeof formatSelfModificationPreviewReply>[0]['optimizationAnalysis'];
    },
  ): Promise<void> {
    const previewText = formatSelfModificationPreviewReply(result);
    // Proposal-time card with Approve/Reject when surface supports buttons.
    if (result.previewId) {
      const spec = buildSelfmodApprovalCardSpec({
        reason: result.summary,
        success: result.success,
        approvalId: result.approvalId ?? null,
        mode: result.mode === 'multi' ? 'goal' : result.mode,
        previewId: result.previewId,
        changeCount: result.changeCount,
        resourceImpact: result.resourceImpact,
        diffSummary: result.diffSummary,
        channel: String(ctx.platform || 'plain'),
      });
      if (spec) {
        const card = await selfmodApprovalCardEngine.render(spec);
        try {
          await replyWithSharedSurfaceResponse(
            ctx,
            {
              ...card.surfaceResponse,
              blocks: [
                { kind: 'text', text: previewText },
                ...(card.surfaceResponse.blocks || []).filter((b) => b.kind === 'actions'),
              ],
            },
            {
              maxActionsPerRow: 2,
            },
          );
          return;
        } catch {
          await ctx.reply(previewText);
          return;
        }
      }
      // Registry-less runtime: the renderer text already reports there is nothing to decide.
      await ctx.reply(previewText);
      return;
    }
    await ctx.reply(previewText);
  }

  private canApplySelfModification(
    ctx: Pick<IMessageContext, 'platform' | 'userId' | 'isGroup' | 'policyContextProvider'>,
  ): boolean {
    if (ctx.isGroup) {
      return false;
    }

    // Role source is the channel-attested policy context (owner/trusted);
    // no provider means no role evidence, and the gate stays fail-closed.
    const roles = ctx.policyContextProvider?.().ownerOrTrusted === true ? ['trusted'] : [];
    return canApplySelfModification(ctx, roles);
  }
}
