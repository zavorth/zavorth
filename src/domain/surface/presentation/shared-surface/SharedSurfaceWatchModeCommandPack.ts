import type { IMessageContext } from '../../../../contracts/core/IMessageBroker.js';
import type { ZavorthMutationPlan } from '../../../../contracts/runtime/ZavorthMutationPlaneContract.js';
import type { ZavorthWatchModeControlPlaneService } from '../../../../application/services/ZavorthWatchModeControlPlaneService.js';
import { ZavorthMutationPlaneService } from '../../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import type { ComputerUseWatchModePolicyFileService } from '../../../workspace/application/ComputerUseWatchModePolicyFileService.js';
import { PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import { TrustDecisionService } from '../../../../domain/security/application/services/TrustDecisionService.js';
import { tSurface } from '../../../../i18n/surface.js';
import { tService } from '../../../../i18n/services.js';

type WatchModeActionId = 'set-strict-default' | 'allow-app' | 'allow-site';

type SharedSurfaceWatchModeCommandPackDeps = {
  watchModeControlPlaneService: Pick<ZavorthWatchModeControlPlaneService, 'renderReport'>;
  watchModePolicyFileService: Pick<
    ComputerUseWatchModePolicyFileService,
    'setStrictApprovalDefault' | 'allowApp' | 'allowSite'
  >;
  permissionService?: PermissionService | null;
};

const WATCHMODE_FALLBACKS: Record<string, string> = {
  'watchmode.policy_updated': 'Watch Mode policy updated.',
  'watchmode.policy_adjustment_summary': 'Watch Mode policy adjustment requires explicit approval before applying.',
  'watchmode.resource_impact_note': 'Updates the local Watch Mode policy file without spawning background processes.',
  'watchmode.retention_note': 'Retains mutation plan receipt for audit and rollback.',
  'watchmode.validation_step_1': 'Validate Watch Mode policy schema before write.',
  'watchmode.validation_step_2': 'Verify approval status on the mutation plane.',
  'watchmode.validation_step_3': 'Confirm updated Watch Mode control plane report.',
  'watchmode.rollback_note': 'Restore previous Watch Mode policy settings via /watchmode strict on.',
  'watchmode.plan_not_found': 'Watch Mode mutation plan not found: {planId}.',
  'watchmode.plan_requires_dedicated_route': 'This Watch Mode mutation plan requires a dedicated execution route.',
  'watchmode.approval_rejected': 'Watch Mode policy approval was rejected.',
  'watchmode.plan_awaiting_approval': 'Watch Mode mutation plan is still awaiting approval.',
  'watchmode.allow_app_no_window': 'Watch Mode allow-app plan does not specify a target window or application.',
  'watchmode.allow_site_no_host': 'Watch Mode allow-site plan does not specify a target host.',
  'watchmode.policy_applied_summary': 'Watch Mode policy mutation applied.',
  'watchmode.applied_title': 'Watch Mode applied',
  'watchmode.plan_label': 'Plan',
  'watchmode.policy_changed_from_payload': 'Watch Mode policy updated from approved mutation payload.',
  'watchmode.blocked_title': 'Watch Mode blocked',
  'watchmode.preview_title': 'Watch Mode preview',
  'watchmode.apply_after_approval': 'Apply after approval',
};

function tWatchMode(key: string, vars?: Record<string, string | number>): string {
  const resolved = tService(key, vars);
  if (resolved && resolved !== key) {
    return resolved;
  }
  let template = WATCHMODE_FALLBACKS[key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      template = template.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return template;
}

export class SharedSurfaceWatchModeCommandPack {
  constructor(private readonly deps: SharedSurfaceWatchModeCommandPackDeps) {}

  public async maybeHandle(ctx: IMessageContext, commandType: string, args: string): Promise<boolean> {
    if (commandType !== '/watchmode') {
      return false;
    }

    await this.handleWatchMode(ctx, args);
    return true;
  }

  private async handleWatchMode(ctx: IMessageContext, args: string): Promise<void> {
    const normalizedArgs = String(args || '').trim();
    const lower = normalizedArgs.toLowerCase();

    if (!normalizedArgs || lower === 'status' || lower === 'show' || lower === 'open') {
      await ctx.reply(this.deps.watchModeControlPlaneService.renderReport());
      return;
    }

    const applyMatch = normalizedArgs.match(/^apply\s+(.+)$/i);
    if (applyMatch) {
      await ctx.reply(
        await this.applyWatchModePolicyMutationPlan(
          String(applyMatch[1] || '').trim(),
          String(ctx.userId || '').trim() || null,
        ),
      );
      return;
    }

    if (lower === 'strict on' || lower === 'strict true') {
      this.deps.watchModePolicyFileService.setStrictApprovalDefault(true);
      await ctx.reply(`${tWatchMode('watchmode.policy_updated')}\n\n${this.deps.watchModeControlPlaneService.renderReport()}`);
      return;
    }

    if (lower === 'strict off' || lower === 'strict false') {
      await ctx.reply(
        await this.createWatchModePolicyMutationPreview(ctx, 'set-strict-default', {
          strictApproval: false,
        }),
      );
      return;
    }

    const allowAppMatch = normalizedArgs.match(
      /^(?:allow-app)(?:\s+(.+))?$/i,
    );
    if (allowAppMatch) {
      const app = String(allowAppMatch[1] || '').trim();
      if (!app) {
        await ctx.reply(
          [
            'Usage:',
            '  /watchmode allow-app <window-or-application>',

          ].join('\n'),
        );
        return;
      }
      await ctx.reply(
        await this.createWatchModePolicyMutationPreview(ctx, 'allow-app', {
          app,
        }),
      );
      return;
    }

    const allowSiteMatch = normalizedArgs.match(
      /^(?:allow-site)(?:\s+(.+))?$/i,
    );
    if (allowSiteMatch) {
      const site = String(allowSiteMatch[1] || '').trim();
      if (!site) {
        await ctx.reply(
          [
            'Usage:',
            '  /watchmode allow-site <host>',

          ].join('\n'),
        );
        return;
      }
      await ctx.reply(
        await this.createWatchModePolicyMutationPreview(ctx, 'allow-site', {
          site,
        }),
      );
      return;
    }

    // Free text primary: host-like → allow-site, otherwise window name → allow-app
    if (this.looksLikeWatchModeHost(normalizedArgs)) {
      await ctx.reply(
        await this.createWatchModePolicyMutationPreview(ctx, 'allow-site', {
          site: normalizedArgs,
        }),
      );
      return;
    }

    await ctx.reply(
      await this.createWatchModePolicyMutationPreview(ctx, 'allow-app', {
        app: normalizedArgs,
      }),
    );
  }

  private looksLikeWatchModeHost(value: string): boolean {
    const trimmed = String(value || '').trim();
    if (!trimmed) return false;
    if (/^https?:\/\//i.test(trimmed)) return true;
    return /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\/\S*)?$/i.test(trimmed);
  }

  private async createWatchModePolicyMutationPreview(
    ctx: IMessageContext,
    actionId: WatchModeActionId,
    payload: Record<string, unknown>,
  ): Promise<string> {
    const mutationPlane = new ZavorthMutationPlaneService();
    const requestedBy = String(ctx.userId || '').trim() || 'operator';
    const title = this.buildWatchModePolicyMutationTitle(actionId, payload);
    const summary = tWatchMode('watchmode.policy_adjustment_summary');
    const plan = mutationPlane.createPlan({
      domain: 'watch',
      actionId,
      title,
      summary,
      requestedBy,
      sourceSurface: ctx.platform,
      riskLevel: 'medium',
      approvalRequired: true,
      approvalReason: summary,
      resourceImpact: {
        ramMb: 0,
        diskMb: 1,
        processCount: 0,
        externalExposure: 'local',
        recurring: false,
        notes: [tWatchMode('watchmode.resource_impact_note')],
      },
      retentionPolicy: {
        ttlMs: 24 * 60 * 60 * 1000,
        maxBytes: 1024 * 1024,
        cleanupOnSuccess: true,
        cleanupOnBoot: true,
        notes: [tWatchMode('watchmode.retention_note')],
      },
      validationPlan: [
        tWatchMode('watchmode.validation_step_1'),
        tWatchMode('watchmode.validation_step_2'),
        tWatchMode('watchmode.validation_step_3'),
      ],
      rollbackPlan: [tWatchMode('watchmode.rollback_note')],
      payload,
    });
    const decision = await new TrustDecisionService({
      permissionService: this.deps.permissionService || undefined,
    }).evaluate({
      domain: 'watch',
      actionId,
      planId: plan.id,
      requestedBy,
      sourceSurface: ctx.platform,
      riskLevel: 'medium',
      approvalRequired: true,
      capabilityId: 'watch-mode',
      reason: summary,
      payload,
      resourceImpact: plan.resourceImpact,
    });
    const persistedPlan = decision.permission
      ? mutationPlane.attachApproval(plan.id, {
        permissionId: decision.permission.permission_id,
        status: decision.permission.status === 'approved' ? 'approved' : 'pending',
        reason: decision.reason,
      })
      : plan;

    if (decision.decision === 'blocked') {
      const blocked = mutationPlane.markBlocked(persistedPlan.id, decision.reason);
      return this.formatWatchModePolicyMutationReply(blocked, decision.reason, true);
    }

    return this.formatWatchModePolicyMutationReply(persistedPlan, decision.reason, false);
  }

  private async applyWatchModePolicyMutationPlan(planId: string, requestedBy: string | null): Promise<string> {
    const mutationPlane = new ZavorthMutationPlaneService();
    let plan = mutationPlane.readPlan(planId);
    if (!plan || plan.domain !== 'watch') {
      throw new Error(tWatchMode('watchmode.plan_not_found', { planId: planId || 'n/d' }));
    }
    if (!['set-strict-default', 'allow-app', 'allow-site'].includes(plan.actionId)) {
      throw new Error(tWatchMode('watchmode.plan_requires_dedicated_route'));
    }
    if (plan.approval.required && plan.status !== 'approved' && plan.approval.status !== 'approved') {
      const permissionService = this.deps.permissionService || new PermissionService();
      const permission = plan.approval.permissionId
        ? await permissionService.getRequest(plan.approval.permissionId)
        : null;
      if (permission?.status === 'approved') {
        plan = mutationPlane.approvePlan(plan.id, {
          permissionId: permission.permission_id,
          approvedBy: permission.decided_by || requestedBy || null,
          scope: permission.scope === 'persistent' ? 'host' : permission.scope === 'session' ? 'session' : 'once',
        });
      }
      if (permission?.status === 'rejected') {
        const blocked = mutationPlane.markBlocked(plan.id, tWatchMode('watchmode.approval_rejected'));
        return this.formatWatchModePolicyMutationReply(blocked, tWatchMode('watchmode.approval_rejected'), true);
      }
    }
    if (plan.approval.required && plan.status !== 'approved' && plan.approval.status !== 'approved') {
      return this.formatWatchModePolicyMutationReply(plan, tWatchMode('watchmode.plan_awaiting_approval'), false);
    }

    if (plan.actionId === 'set-strict-default') {
      const strictApproval = plan.payload.strictApproval === true;
      this.deps.watchModePolicyFileService.setStrictApprovalDefault(strictApproval);
    } else if (plan.actionId === 'allow-app') {
      const app = String(plan.payload.app || '').trim();
      if (!app) {
        throw new Error(tWatchMode('watchmode.allow_app_no_window'));
      }
      this.deps.watchModePolicyFileService.allowApp(app);
    } else if (plan.actionId === 'allow-site') {
      const site = String(plan.payload.site || '').trim();
      if (!site) {
        throw new Error(tWatchMode('watchmode.allow_site_no_host'));
      }
      this.deps.watchModePolicyFileService.allowSite(site);
    }

    const applied = mutationPlane.markApplied(plan.id, tWatchMode('watchmode.policy_applied_summary'), [plan.actionId]);
    return [
      tWatchMode('watchmode.applied_title'),
      '',
      `${tWatchMode('watchmode.plan_label')}: ${applied.id}.`,
      tWatchMode('watchmode.policy_changed_from_payload'),
      '',
      this.deps.watchModeControlPlaneService.renderReport(),
    ].join('\n');
  }

  private buildWatchModePolicyMutationTitle(actionId: WatchModeActionId, payload: Record<string, unknown>): string {
    if (actionId === 'set-strict-default') {
      return `Watch Mode strict approval -> ${payload.strictApproval === true ? 'on' : 'off'}`;
    }
    if (actionId === 'allow-app') {
      return `Watch Mode allow-app ${String(payload.app || '').trim() || 'n/d'}`;
    }
    return `Watch Mode allow-site ${String(payload.site || '').trim() || 'n/d'}`;
  }

  private formatWatchModePolicyMutationReply(plan: ZavorthMutationPlan, reason: string, blocked: boolean): string {
    const lines = [
      blocked ? tWatchMode('watchmode.blocked_title') : tWatchMode('watchmode.preview_title'),
      '',
      plan.title,
      reason,
      '',
      `${tWatchMode('watchmode.plan_label')}: ${plan.id} (${plan.status}).`,
      plan.approval.permissionId ? `Approval: ${plan.approval.permissionId}.` : tSurface('approval_pending'),
    ];
    if (!blocked) {
      lines.push(`${tWatchMode('watchmode.apply_after_approval')}: /watchmode apply ${plan.id}`);
    }
    return lines.join('\n');
  }
}
