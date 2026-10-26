import type { CapabilityApprovalScope, CapabilityLifecycleService } from '../CapabilityLifecycleService.js';
import type { ZavorthMutationPlaneService } from '../../../src/domain/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import type { ZavorthMutationPlan } from '../../contracts/runtime/ZavorthMutationPlaneContract.js';
import type { PermissionService } from '../../../src/domain/domain/security/application/services/PermissionService.js';
import type { TrustDecisionService } from '../../../src/domain/domain/security/application/services/TrustDecisionService.js';
import type { StartWatchModeRunInput, WatchModeMutationPreview, WatchModeRunSnapshot, WatchModeSnapshot } from './ComputerUseWatchModeSharedTypes.js';
import { logger } from '../../logger.js';
import { decideSecurityPolicy } from '../../domain/security/SecurityPolicyBroker.js';
import {
  OperatorContinuityKernel,
  decisionFromBroker,
  resultFromToolOutcome,
} from '../../runtime/operator/OperatorContinuityEnvelope.js';

type ComputerUseWatchModeMutationSupportDeps = {
  mutationPlane: Pick<ZavorthMutationPlaneService, 'createPlan' | 'readPlan' | 'attachApproval' | 'approvePlan' | 'markApplied' | 'markBlocked'>;
  trustDecisionService: Pick<TrustDecisionService, 'evaluate'>;
  permissionService: Pick<PermissionService, 'getRequest'>;
  capabilityLifecycleService: Pick<CapabilityLifecycleService, 'shouldBootCapability' | 'registerCapabilityDemand' | 'enableCapability' | 'registerCapabilityUsage'>;
  previewSnapshot: (limit?: number) => WatchModeSnapshot;
  startRun: (input: StartWatchModeRunInput) => Promise<WatchModeRunSnapshot>;
  setStrictApprovalDefault: (value: boolean) => WatchModeSnapshot;
  allowApp: (app: string) => WatchModeSnapshot;
  allowSite: (site: string) => WatchModeSnapshot;
  resolveCapabilityScope: (plan: ZavorthMutationPlan) => CapabilityApprovalScope;
};

export class ComputerUseWatchModeMutationSupport {
  constructor(private readonly deps: ComputerUseWatchModeMutationSupportDeps) {}

  public async previewMutation(input: {
    actionId: 'start' | 'set-strict-default' | 'allow-app' | 'allow-site';
    targetWindow?: string | null;
    objective?: string | null;
    siteUrl?: string | null;
    strictApproval?: boolean | null;
    maxIterations?: number | null;
    maxDurationMs?: number | null;
    maxScreenshots?: number | null;
    maxMemoryMb?: number | null;
    idleTtlMs?: number | null;
    screenshotTtlMs?: number | null;
    maxScreenshotBytes?: number | null;
    screenshotRedactionMode?: string | null;
    sensitiveScreenPolicy?: string | null;
    app?: string | null;
    site?: string | null;
    requestedBy?: string | null;
    sourceSurface?: string | null;
  }): Promise<WatchModeMutationPreview> {
    const actionId = input.actionId;
    const payload = this.buildMutationPayload(input);
    const plan = this.deps.mutationPlane.createPlan({
      domain: 'watch',
      actionId,
      title: this.buildMutationTitle(actionId, payload),
      summary: this.buildMutationSummary(actionId, payload),
      requestedBy: input.requestedBy || null,
      sourceSurface: input.sourceSurface || 'watch-mode',
      riskLevel: actionId === 'start' ? 'high' : 'medium',
      approvalRequired: true,
      approvalReason: 'Watch Mode increases visual/mutable power and requires approval before running.',
      resourceImpact: {
        ramMb: actionId === 'start' ? 180 : 0,
        diskMb: actionId === 'start' ? Math.ceil(Number(payload.maxScreenshotBytes || 0) / (1024 * 1024)) : 1,
        processCount: actionId === 'start' ? 1 : 0,
        externalExposure: actionId === 'allow-site' || payload.siteUrl ? 'network' : 'local',
        recurring: false,
        notes: [
          `maxIterations ${Number(payload.maxIterations || 8)}`,
          `maxRuntime ${Number(payload.maxDurationMs || 600000)}ms`,
          `screenshots TTL ${Number(payload.screenshotTtlMs || 86400000)}ms`,
          `redaction ${String(payload.screenshotRedactionMode || 'redacted')}`,
        ],
      },
      retentionPolicy: {
        ttlMs: Number(payload.screenshotTtlMs || 24 * 60 * 60 * 1000),
        maxBytes: Number(payload.maxScreenshotBytes || 250 * 1024 * 1024),
        cleanupOnSuccess: false,
        cleanupOnBoot: true,
        notes: ['Screenshots and timeline are ephemeral and follow redaction/sensitive-screen policy.'],
      },
      validationPlan: [
        'Confirm watch-mode capability is active or approved on demand.',
        'Check TrustDecisionService before applying.',
        'Block start if Runtime Stability Gate has failed.',
      ],
      rollbackPlan: [
        actionId === 'start' ? 'Stop/pause remain direct safety actions.' : 'Reapply the previous Watch Mode policy.',
      ],
      payload,
    });
    const decision = await this.deps.trustDecisionService.evaluate({
      domain: 'watch',
      actionId,
      planId: plan.id,
      requestedBy: input.requestedBy || null,
      sourceSurface: input.sourceSurface || 'watch-mode',
      riskLevel: actionId === 'start' ? 'high' : 'medium',
      approvalRequired: true,
      capabilityId: actionId === 'start' ? 'watch-mode' : null,
      reason: 'Mutable Watch Mode requires approval.',
      payload,
      resourceImpact: plan.resourceImpact,
    });
    const mutationPlan = decision.permission
      ? this.deps.mutationPlane.attachApproval(plan.id, {
        permissionId: decision.permission.permission_id,
        status: decision.permission.status === 'approved' ? 'approved' : 'pending',
        reason: decision.reason,
      })
      : plan;
    return {
      generatedAt: new Date().toISOString(),
      status: decision.decision === 'blocked' ? 'blocked' : 'waiting_approval',
      ok: false,
      summary: decision.decision === 'blocked'
        ? decision.reason
        : `Preview created for Watch Mode ${actionId}; apply only after approval.`,
      mutationPlan,
      trustDecision: decision,
      snapshot: this.deps.previewSnapshot(8),
    };
  }

  public async applyMutationPlan(input: {
    planId: string;
    requestedBy?: string | null;
  }): Promise<{
    ok: true;
    status: 'applied';
    mutationPlan: ZavorthMutationPlan;
    snapshot: WatchModeSnapshot;
    run: WatchModeRunSnapshot | null;
    operatorContinuity?: {
      continuityId: string;
      receiptId: string | null;
      decisionAction: string | null;
      policyBrokerReceiptId: string | null;
    };
  }> {
    let plan = this.deps.mutationPlane.readPlan(input.planId);
    if (!plan || plan.domain !== 'watch') {
      throw new Error(`Watch Mode plan not found: ${input.planId || 'n/d'}.`);
    }
    if (plan.status === 'expired' || plan.status === 'blocked') {
      throw new Error(`Plan ${plan.id} cannot be applied because it is ${plan.status}.`);
    }
    if (plan.approval.required && plan.status !== 'approved' && plan.approval.status !== 'approved') {
      const permission = plan.approval.permissionId
        ? await this.deps.permissionService.getRequest(plan.approval.permissionId)
        : null;
      if (permission?.status === 'approved') {
        plan = this.deps.mutationPlane.approvePlan(plan.id, {
          permissionId: permission.permission_id,
          approvedBy: permission.decided_by || input.requestedBy || null,
          scope: permission.scope === 'persistent' ? 'host' : permission.scope === 'session' ? 'session' : 'once',
        });
      }
    }
    if (plan.approval.required && plan.status !== 'approved' && plan.approval.status !== 'approved') {
      throw new Error(`Plan ${plan.id} is still waiting for approval.`);
    }

    const brokerDecision = decideSecurityPolicy({
      surface: 'desktop-automation',
      operation: 'watch-mode.apply',
      target: plan.actionId,
      sourceTrust: 'trusted-user',
      metadata: {
        planId: plan.id,
        requestedBy: input.requestedBy || null,
        domain: 'watch',
      },
      toolDecision: {
        action: 'allow',
        allowed: true,
        risk: 'safe',
        toolName: `watch-mode.${plan.actionId}`,
        surface: 'native-tool',
        capabilities: ['desktop'],
        requiresConfirmation: false,
        reasons: [
          'Watch Mode apply already has mutation-plane approval; broker records continuity receipt.',
        ],
        rule: 'WATCH_MODE_APPLY_CONTINUITY',
      },
      reasons: [
        'Watch Mode mutation apply recorded by operator continuity kernel.',
      ],
    });
    const continuityKernel = new OperatorContinuityKernel();
    let continuity = continuityKernel.begin({
      correlation: {
        mutationPlanId: plan.id,
        policyBrokerReceiptId: brokerDecision.receipt.receiptId,
      },
    });
    continuity = continuityKernel.recordRequest(continuity, {
      surface: 'desktop-automation',
      operation: 'watch-mode.apply',
      target: plan.actionId,
      actorId: input.requestedBy || null,
      sourceSurface: 'watch-mode',
      metadata: { planId: plan.id },
    });
    continuity = continuityKernel.attachDecision(continuity, decisionFromBroker(brokerDecision));
    if (!brokerDecision.allowed) {
      continuity = continuityKernel.attachResult(continuity, resultFromToolOutcome({
        ok: false,
        status: 'blocked',
        summary: brokerDecision.reasons.join(' '),
        data: { policyBrokerReceiptId: brokerDecision.receipt.receiptId },
      }));
      continuity = continuityKernel.finalizeReceipt(continuity, {
        receiptId: brokerDecision.receipt.receiptId,
      });
      this.deps.mutationPlane.markBlocked(plan.id, `Policy blocked apply: ${brokerDecision.action}`);
      throw new Error(
        `Watch Mode apply blocked by policy (${brokerDecision.action}). Receipt: ${brokerDecision.receipt.receiptId}`,
      );
    }

    const payload = plan.payload || {};
    let run: WatchModeRunSnapshot | null = null;
    if (plan.actionId === 'start') {
      this.deps.capabilityLifecycleService.enableCapability('watch-mode', input.requestedBy || 'watch-mode', this.deps.resolveCapabilityScope(plan));
      run = await this.deps.startRun({
        targetWindow: String(payload.targetWindow || ''),
        objective: String(payload.objective || ''),
        siteUrl: this.normalizeOptional(payload.siteUrl),
        requestedBy: input.requestedBy || null,
        strictApproval: typeof payload.strictApproval === 'boolean' ? payload.strictApproval : null,
        maxIterations: Number(payload.maxIterations || 8),
        maxDurationMs: Number(payload.maxDurationMs || 10 * 60 * 1000),
        maxScreenshots: Number(payload.maxScreenshots || 24),
        maxMemoryMb: Number(payload.maxMemoryMb || 512),
        idleTtlMs: Number(payload.idleTtlMs || 2 * 60 * 1000),
        screenshotTtlMs: Number(payload.screenshotTtlMs || 24 * 60 * 60 * 1000),
        maxScreenshotBytes: Number(payload.maxScreenshotBytes || 250 * 1024 * 1024),
        screenshotRedactionMode: String(payload.screenshotRedactionMode || 'redacted'),
        sensitiveScreenPolicy: String(payload.sensitiveScreenPolicy || 'pause'),
        delayBetweenActionsMs: Number(payload.delayBetweenActionsMs || 1200),
        approvedPlanId: plan.id,
      });
      this.deps.capabilityLifecycleService.registerCapabilityUsage('watch-mode', `started from approved plan ${plan.id}`);
    } else if (plan.actionId === 'set-strict-default') {
      this.deps.setStrictApprovalDefault(payload.strictApproval !== false);
    } else if (plan.actionId === 'allow-app') {
      this.deps.allowApp(String(payload.app || ''));
    } else if (plan.actionId === 'allow-site') {
      this.deps.allowSite(String(payload.site || ''));
    } else {
      throw new Error(`Unknown Watch Mode action in plan: ${plan.actionId}.`);
    }

    const appliedPlan = this.deps.mutationPlane.markApplied(plan.id, `Watch Mode ${plan.actionId} aplicado.`, [plan.actionId]);
    continuity = continuityKernel.attachResult(continuity, resultFromToolOutcome({
      ok: true,
      status: 'applied',
      summary: `Watch Mode ${plan.actionId} applied.`,
      data: {
        policyBrokerReceiptId: brokerDecision.receipt.receiptId,
        mutationPlanId: appliedPlan.id,
      },
    }));
    continuity = continuityKernel.finalizeReceipt(continuity, {
      receiptId: brokerDecision.receipt.receiptId,
    });
    const publicView = continuityKernel.toPublicView(continuity);
    return {
      ok: true,
      status: 'applied',
      mutationPlan: appliedPlan,
      snapshot: this.deps.previewSnapshot(8),
      run,
      operatorContinuity: {
        continuityId: publicView.continuityId,
        receiptId: publicView.receiptId,
        decisionAction: publicView.decisionAction,
        policyBrokerReceiptId: publicView.policyBrokerReceiptId,
      },
    };
  }

  private buildMutationPayload(input: {
    actionId: 'start' | 'set-strict-default' | 'allow-app' | 'allow-site';
    targetWindow?: string | null;
    objective?: string | null;
    siteUrl?: string | null;
    strictApproval?: boolean | null;
    maxIterations?: number | null;
    maxDurationMs?: number | null;
    maxScreenshots?: number | null;
    maxMemoryMb?: number | null;
    idleTtlMs?: number | null;
    screenshotTtlMs?: number | null;
    maxScreenshotBytes?: number | null;
    screenshotRedactionMode?: string | null;
    sensitiveScreenPolicy?: string | null;
    app?: string | null;
    site?: string | null;
  }): Record<string, unknown> {
    if (input.actionId === 'start') {
      return {
        targetWindow: this.normalizeOptional(input.targetWindow),
        objective: this.normalizeOptional(input.objective),
        siteUrl: this.normalizeOptional(input.siteUrl),
        strictApproval: typeof input.strictApproval === 'boolean' ? input.strictApproval : null,
        maxIterations: this.positiveNumber(input.maxIterations, 8),
        maxDurationMs: this.positiveNumber(input.maxDurationMs, 10 * 60 * 1000),
        maxScreenshots: this.positiveNumber(input.maxScreenshots, 24),
        maxMemoryMb: this.positiveNumber(input.maxMemoryMb, 512),
        idleTtlMs: this.positiveNumber(input.idleTtlMs, 2 * 60 * 1000),
        screenshotTtlMs: this.positiveNumber(input.screenshotTtlMs, 24 * 60 * 60 * 1000),
        maxScreenshotBytes: this.positiveNumber(input.maxScreenshotBytes, 250 * 1024 * 1024),
        screenshotRedactionMode: this.normalizeRedactionMode(input.screenshotRedactionMode),
        sensitiveScreenPolicy: this.normalizeSensitiveScreenPolicy(input.sensitiveScreenPolicy),
        delayBetweenActionsMs: 1200,
      };
    }
    if (input.actionId === 'set-strict-default') {
      return { strictApproval: input.strictApproval !== false };
    }
    if (input.actionId === 'allow-app') {
      return { app: this.normalizeApp(input.app) };
    }
    return { site: this.normalizeSite(input.site) };
  }

  private buildMutationTitle(actionId: string, payload: Record<string, unknown>): string {
    if (actionId === 'start') {
      return `Iniciar Watch Mode em ${String(payload.targetWindow || 'window')}`;
    }
    if (actionId === 'set-strict-default') {
      return `Alterar strict approval para ${payload.strictApproval === false ? 'off' : 'on'}`;
    }
    if (actionId === 'allow-app') {
      return `enable app ${String(payload.app || 'n/d')}`;
    }
    return `enable site ${String(payload.site || 'n/d')}`;
  }

  private buildMutationSummary(actionId: string, payload: Record<string, unknown>): string {
    if (actionId === 'start') {
      return `Start visual para ${String(payload.objective || 'objetivo')} com approval e TTL de screenshots.`;
    }
    if (actionId === 'set-strict-default') {
      return payload.strictApproval === false ? 'Disabling strict approval reduces friction and increases automatic power.'
        : 'Ligar strict approval reduz risk e pode ser aplicado como hardening.';
    }
    if (actionId === 'allow-app') {
      return `Adicionar ${String(payload.app || 'app')} a allowlist do Watch Mode.`;
    }
    return `Adicionar ${String(payload.site || 'site')} a allowlist do Watch Mode.`;
  }

  private normalizeOptional(value: unknown): string | null {
    const normalized = String(value || '').trim();
    return normalized || null;
  }

  private normalizeApp(value: unknown): string {
    return String(value || '').trim().toLowerCase();
  }

  private normalizeSite(value: unknown): string {
    const raw = String(value || '').trim();
    return this.extractSiteHost(raw) || raw.trim().toLowerCase();
  }

  private extractSiteHost(siteUrl: string | null): string | null {
    const normalized = this.normalizeOptional(siteUrl);
    if (!normalized) {
      return null;
    }
    try {
      const target = normalized.match(/^https?:\/\//i) ? normalized : `https://${normalized}`;
      return new URL(target).hostname.trim().toLowerCase();
    } catch (error: unknown) {logger.warn('[Computer Use Watch Mode] network request failed', error); return null; }
  }

  private positiveNumber(value: unknown, fallback: number): number {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) && numberValue > 0 ? Math.round(numberValue) : fallback;
  }

  private normalizeRedactionMode(value: unknown): string {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'metadata-only' || normalized === 'raw') {
      return normalized;
    }
    return 'redacted';
  }

  private normalizeSensitiveScreenPolicy(value: unknown): string {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'redact' || normalized === 'allow') {
      return normalized;
    }
    return 'pause';
  }
}
