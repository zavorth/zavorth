import { createHash } from 'crypto';
import type { CapabilityAutopilotPreflightCheck } from '../../ecosystem/application/CapabilityAutopilotPreflightEntrypointService.js';
import type {
  CapabilityPreflightApplyDryRunExecution,
  CapabilityPreflightApplyDryRunExecutorSnapshot,
  CapabilityPreflightApplyDryRunInvocationKind,
} from '../../execution/application/CapabilityAutopilotPreflightApplyDryRunExecutorService.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export type CapabilityPreflightRealApplyApprovalStatus =
  | 'real_apply_ready'
  | 'blocked';

export type CapabilityPreflightRealApplyApprovalOptions = {
  finalApprovalGranted?: boolean;
  budgetApproved?: boolean;
  scopeApproved?: boolean;
  allowedSurfaces?: Array<CapabilityPreflightApplyDryRunExecution['sourceSurface']>;
  budgetLimitUnits?: number;
  estimatedBudgetUnits?: number;
  actorId?: string | null;
  finalApprovalReceiptId?: string | null;
  budgetReceiptId?: string | null;
  scopeReceiptId?: string | null;
  reason?: string | null;
};

export type CapabilityPreflightRealApplyApprovalDecision = {
  gate: 'capability-autopilot-preflight-real-apply-approval';
  realApplyGateId: string;
  generatedAt: string;
  surface: 'capability-autopilot-preflight-real-apply-approval-gate';
  status: CapabilityPreflightRealApplyApprovalStatus;
  capabilityId: string;
  sourceDryRunGate: CapabilityPreflightApplyDryRunExecution['gate'];
  sourceDryRunExecutionId: string;
  sourceSurface: CapabilityPreflightApplyDryRunExecution['sourceSurface'];
  sourceAction: CapabilityPreflightApplyDryRunExecution['sourceAction'];
  invocationKind: CapabilityPreflightApplyDryRunInvocationKind;
  applyAdapterKind: CapabilityPreflightApplyDryRunExecution['applyAdapterKind'];
  dispatchMode: CapabilityPreflightApplyDryRunExecution['dispatchMode'];
  target: CapabilityPreflightApplyDryRunExecution['target'];
  requiresExplicitUserAction: true;
  requiresFinalApproval: true;
  requiresBudgetApproval: true;
  requiresScopeApproval: true;
  finalApprovalGranted: boolean;
  budgetApproved: boolean;
  scopeApproved: boolean;
  sourceDryRunPassed: boolean;
  sourceDryRunStatus: CapabilityPreflightApplyDryRunExecution['status'];
  realApplyAuthorized: boolean;
  realApplyPrepared: boolean;
  realApplyInvoked: false;
  applyInvoked: false;
  adapterInvoked: false;
  sideEffectInvoked: false;
  dispatchExecuted: false;
  executedAgainstRealTarget: false;
  shouldRunAutomatically: false;
  sideEffectLevel: 'approval_only';
  budget: {
    estimatedUnits: number;
    limitUnits: number;
    withinBudget: boolean;
    budgetReceiptId: string | null;
  };
  scope: {
    allowedSurfaces: Array<CapabilityPreflightApplyDryRunExecution['sourceSurface']>;
    sourceSurfaceAllowed: boolean;
    scopeReceiptId: string | null;
  };
  blockers: string[];
  evidence: string[];
  rollbackHint: string;
  safeSummary: string;
  audit: {
    sourceDryRunGeneratedAt: string;
    actorId: string | null;
    finalApprovalReceiptId: string | null;
    budgetReceiptId: string | null;
    scopeReceiptId: string | null;
    reason: string | null;
  };
  metadata: Record<string, unknown>;
};

export type CapabilityPreflightRealApplyApprovalGateSnapshot = {
  gate: 'capability-autopilot-preflight-real-apply-approval';
  surface: 'capability-autopilot-preflight-real-apply-approval-gate';
  generatedAt: string;
  capabilityId: string;
  status: 'ready' | 'blocked';
  summary: {
    ok: boolean;
    passed: number;
    warnings: number;
    failed: number;
  };
  sourceSnapshotGate: CapabilityPreflightApplyDryRunExecutorSnapshot['gate'];
  decisions: CapabilityPreflightRealApplyApprovalDecision[];
  checks: CapabilityAutopilotPreflightCheck[];
  nextRecommendedGate: {
    gate: 'capability-autopilot-preflight-controlled-real-apply';
    title: string;
    reason: string;
  };
  metadata: Record<string, unknown>;
};

export type CapabilityAutopilotPreflightRealApplyApprovalGateRuntime = {
  now?: () => Date;
};

export class CapabilityAutopilotPreflightRealApplyApprovalGateService {
  private readonly now: () => Date;

  constructor(runtime: CapabilityAutopilotPreflightRealApplyApprovalGateRuntime = {}) {
    this.now = runtime.now || (() => new Date());
  }

  public buildDecision(
    execution: CapabilityPreflightApplyDryRunExecution,
    options: CapabilityPreflightRealApplyApprovalOptions = {},
  ): CapabilityPreflightRealApplyApprovalDecision {
    const generatedAt = this.now().toISOString();
    const finalApprovalGranted = options.finalApprovalGranted === true;
    const budgetApproved = options.budgetApproved === true;
    const scopeApproved = options.scopeApproved === true;
    const budget = this.resolveBudget(execution, options);
    const scope = this.resolveScope(execution, options);
    const blockers = this.resolveBlockers(execution, {
      finalApprovalGranted,
      budgetApproved,
      scopeApproved,
      withinBudget: budget.withinBudget,
      sourceSurfaceAllowed: scope.sourceSurfaceAllowed,
    });
    const status: CapabilityPreflightRealApplyApprovalStatus = blockers.length > 0 ? 'blocked' : 'real_apply_ready';
    const realApplyAuthorized = status === 'real_apply_ready';
    const realApplyGateId = this.buildRealApplyGateId(execution, generatedAt, options.finalApprovalReceiptId || null);

    return {
      gate: 'capability-autopilot-preflight-real-apply-approval',
      realApplyGateId,
      generatedAt,
      surface: 'capability-autopilot-preflight-real-apply-approval-gate',
      status,
      capabilityId: execution.capabilityId,
      sourceDryRunGate: execution.gate,
      sourceDryRunExecutionId: execution.dryRunExecutionId,
      sourceSurface: execution.sourceSurface,
      sourceAction: execution.sourceAction,
      invocationKind: execution.invocationKind,
      applyAdapterKind: execution.applyAdapterKind,
      dispatchMode: execution.dispatchMode,
      target: execution.target,
      requiresExplicitUserAction: true,
      requiresFinalApproval: true,
      requiresBudgetApproval: true,
      requiresScopeApproval: true,
      finalApprovalGranted,
      budgetApproved,
      scopeApproved,
      sourceDryRunPassed: execution.dryRunPassed,
      sourceDryRunStatus: execution.status,
      realApplyAuthorized,
      realApplyPrepared: realApplyAuthorized,
      realApplyInvoked: false,
      applyInvoked: false,
      adapterInvoked: false,
      sideEffectInvoked: false,
      dispatchExecuted: false,
      executedAgainstRealTarget: false,
      shouldRunAutomatically: false,
      sideEffectLevel: 'approval_only',
      budget,
      scope,
      blockers,
      evidence: this.buildEvidence(execution, budget, scope, realApplyAuthorized),
      rollbackHint: this.buildRollbackHint(execution),
      safeSummary: this.buildSafeSummary(execution, status),
      audit: {
        sourceDryRunGeneratedAt: execution.generatedAt,
        actorId: options.actorId || null,
        finalApprovalReceiptId: options.finalApprovalReceiptId || null,
        budgetReceiptId: options.budgetReceiptId || null,
        scopeReceiptId: options.scopeReceiptId || null,
        reason: options.reason || null,
      },
      metadata: {
        gate: 'capability-autopilot-preflight-real-apply-approval',
        sourceDryRunStatus: execution.status,
        sourceActionKind: execution.sourceAction?.kind || null,
        autoExecute: false,
        realApplyAuthorized,
        realApplyPrepared: realApplyAuthorized,
        realApplyInvoked: false,
        applyInvoked: false,
        adapterInvoked: false,
        sideEffectInvoked: false,
        dispatchExecuted: false,
        executedAgainstRealTarget: false,
      },
    };
  }

  public buildGateSnapshot(
    source: CapabilityPreflightApplyDryRunExecutorSnapshot,
    options: CapabilityPreflightRealApplyApprovalOptions = {},
  ): CapabilityPreflightRealApplyApprovalGateSnapshot {
    const generatedAt = this.now().toISOString();
    const decisions = source.executions.map((execution) => this.buildDecision(execution, options));
    const checks = this.buildChecks(source, decisions);
    const failed = checks.filter((check) => check.status === 'fail').length;
    const warnings = checks.filter((check) => check.status === 'warn').length;
    const passed = checks.filter((check) => check.status === 'pass').length;

    return {
      gate: 'capability-autopilot-preflight-real-apply-approval',
      surface: 'capability-autopilot-preflight-real-apply-approval-gate',
      generatedAt,
      capabilityId: source.capabilityId,
      status: failed > 0 ? 'blocked' : 'ready',
      summary: {
        ok: failed === 0,
        passed,
        warnings,
        failed,
      },
      sourceSnapshotGate: source.gate,
      decisions,
      checks,
      nextRecommendedGate: {
        gate: 'capability-autopilot-preflight-controlled-real-apply',
        title: 'Preflight Controlled Real Apply Executor',
        reason:
          'After the final gate, the next step is executing real apply only with injected adapter, locked budget, audit, and rollback plan by surface.',
      },
      metadata: {
        gate: 'capability-autopilot-preflight-real-apply-approval',
        sourceSnapshotStatus: source.status,
        dryRunExecutionCount: source.executions.length,
        decisionCount: decisions.length,
        autoExecute: false,
        realApplyAuthorizedCount: decisions.filter((decision) => decision.realApplyAuthorized).length,
        realApplyInvoked: false,
        applyInvoked: false,
        adapterInvoked: false,
        sideEffectInvoked: false,
        dispatchExecuted: false,
        executedAgainstRealTarget: false,
      },
    };
  }

  public renderReport(snapshot: CapabilityPreflightRealApplyApprovalGateSnapshot): string {
    const lines: string[] = [];
    lines.push('[capability-autopilot-preflight-real-apply] Preflight Real Apply Approval Gate');
    lines.push(`status: ${snapshot.status}`);
    lines.push(`ok: ${snapshot.summary.ok ? 'yes' : 'no'} | pass=${snapshot.summary.passed} warn=${snapshot.summary.warnings} fail=${snapshot.summary.failed}`);
    lines.push(`capability: ${snapshot.capabilityId}`);
    lines.push(`decisions: ${snapshot.decisions.length}`);
    lines.push('');
    for (const item of snapshot.checks) {
      lines.push(`[${item.status}] ${item.title}`);
      lines.push(`  ${item.reason}`);
      for (const evidence of item.evidence) {
        lines.push(`  - ${evidence}`);
      }
    }
    lines.push('');
    lines.push(`next recommended step: ${snapshot.nextRecommendedGate.gate} - ${snapshot.nextRecommendedGate.title}`);
    lines.push(snapshot.nextRecommendedGate.reason);
    return lines.join('\n');
  }

  private resolveBudget(
    execution: CapabilityPreflightApplyDryRunExecution,
    options: CapabilityPreflightRealApplyApprovalOptions,
  ): CapabilityPreflightRealApplyApprovalDecision['budget'] {
    const estimatedUnits = this.normalizeBudgetValue(
      options.estimatedBudgetUnits,
      this.estimateBudgetUnits(execution.invocationKind),
    );
    const limitUnits = this.normalizeBudgetValue(options.budgetLimitUnits, 25);
    return {
      estimatedUnits,
      limitUnits,
      withinBudget: estimatedUnits <= limitUnits,
      budgetReceiptId: options.budgetReceiptId || null,
    };
  }

  private resolveScope(
    execution: CapabilityPreflightApplyDryRunExecution,
    options: CapabilityPreflightRealApplyApprovalOptions,
  ): CapabilityPreflightRealApplyApprovalDecision['scope'] {
    const defaultAllowedSurfaces: Array<CapabilityPreflightApplyDryRunExecution['sourceSurface']> = [
      'cli',
      'web',
      'chat',
      CHANNEL_IDS.telegram,
      'api',
    ];
    const allowedSurfaces = options.allowedSurfaces && options.allowedSurfaces.length > 0
      ? Array.from(new Set(options.allowedSurfaces))
      : defaultAllowedSurfaces;
    return {
      allowedSurfaces,
      sourceSurfaceAllowed: allowedSurfaces.includes(execution.sourceSurface),
      scopeReceiptId: options.scopeReceiptId || null,
    };
  }

  private resolveBlockers(
    execution: CapabilityPreflightApplyDryRunExecution,
    gates: {
      finalApprovalGranted: boolean;
      budgetApproved: boolean;
      scopeApproved: boolean;
      withinBudget: boolean;
      sourceSurfaceAllowed: boolean;
    },
  ): string[] {
    const blockers = [...execution.blockers];
    if (execution.status !== 'dry_run_passed') {
      blockers.push(`dry_run_not_passed:${execution.status}`);
    }
    if (!execution.dryRunPassed || !execution.dryRunCompleted || !execution.dryRunConfirmed) {
      blockers.push('dry_run_evidence_required');
    }
    if (!gates.finalApprovalGranted) {
      blockers.push('final_approval_required');
    }
    if (!gates.budgetApproved) {
      blockers.push('budget_approval_required');
    }
    if (!gates.withinBudget) {
      blockers.push('budget_exceeded');
    }
    if (!gates.scopeApproved) {
      blockers.push('scope_approval_required');
    }
    if (!gates.sourceSurfaceAllowed) {
      blockers.push('surface_out_of_scope');
    }
    if (
      execution.applyInvoked ||
      execution.adapterInvoked ||
      execution.sideEffectInvoked ||
      execution.dispatchExecuted ||
      execution.executedAgainstRealTarget
    ) {
      blockers.push('source_dry_run_already_invoked_real_target');
    }
    if (execution.shouldRunAutomatically !== false) {
      blockers.push('automatic_real_apply_not_allowed');
    }
    return Array.from(new Set(blockers));
  }

  private buildChecks(
    source: CapabilityPreflightApplyDryRunExecutorSnapshot,
    decisions: CapabilityPreflightRealApplyApprovalDecision[],
  ): CapabilityAutopilotPreflightCheck[] {
    const serialized = JSON.stringify({ source, decisions });
    const blocked = decisions.filter((decision) => decision.status === 'blocked');

    return [
      this.check(
        'capability-autopilot-preflight-real-apply:coverage',
        'approval decision por dry-run execution',
        decisions.length === source.executions.length && blocked.length === 0 ? 'pass' : 'fail',
        'Each dry-run execution must generate a final decision that is explicitly authorized or blocked.',
        [
          `dryRunExecutions=${source.executions.length}`,
          `decisions=${decisions.length}`,
          `blocked=${blocked.length}`,
          ...blocked.map((decision) => `${decision.sourceSurface}:${decision.blockers.join('|')}`),
        ],
      ),
      this.check(
        'capability-autopilot-preflight-real-apply:no-invocation',
        'without automatic real apply',
        decisions.every((decision) =>
          decision.realApplyInvoked === false &&
          decision.applyInvoked === false &&
          decision.adapterInvoked === false &&
          decision.sideEffectInvoked === false &&
          decision.dispatchExecuted === false &&
          decision.executedAgainstRealTarget === false &&
          decision.shouldRunAutomatically === false &&
          decision.metadata.autoExecute === false
        ) ? 'pass' : 'fail',
        'The gate authorizes the next step, but still does not invoke the real target.',
        decisions.map((decision) =>
          `${decision.sourceSurface}:${decision.invocationKind}:authorized=${decision.realApplyAuthorized}:invoked=${decision.realApplyInvoked}`,
        ),
      ),
      this.check(
        'capability-autopilot-preflight-real-apply:final-approval',
        'approval final registrado',
        decisions.every((decision) =>
          decision.finalApprovalGranted &&
          decision.requiresFinalApproval &&
          decision.realApplyAuthorized
        ) ? 'pass' : 'fail',
        'Real apply requires final approval separate from dry-run.',
        decisions.map((decision) =>
          `${decision.sourceSurface}:${decision.sourceAction?.kind || '<none>'}:finalApproval=${decision.finalApprovalGranted}:authorized=${decision.realApplyAuthorized}`,
        ),
      ),
      this.check(
        'capability-autopilot-preflight-real-apply:budget',
        'approved budget inside the limit',
        decisions.every((decision) =>
          decision.budgetApproved &&
          decision.budget.withinBudget &&
          decision.budget.estimatedUnits <= decision.budget.limitUnits
        ) ? 'pass' : 'fail',
        'Real apply requires approved budget and sufficient limit.',
        decisions.map((decision) =>
          `${decision.sourceSurface}:budget=${decision.budget.estimatedUnits}/${decision.budget.limitUnits}:approved=${decision.budgetApproved}`,
        ),
      ),
      this.check(
        'capability-autopilot-preflight-real-apply:scope',
        'approved scope by surface',
        decisions.every((decision) =>
          decision.scopeApproved &&
          decision.scope.sourceSurfaceAllowed
        ) ? 'pass' : 'fail',
        'Real apply can continue only on explicitly approved surfaces.',
        decisions.map((decision) =>
          `${decision.sourceSurface}:scopeApproved=${decision.scopeApproved}:allowed=${decision.scope.sourceSurfaceAllowed}`,
        ),
      ),
      this.check(
        'capability-autopilot-preflight-real-apply:source-dry-run',
        'valid source dry-run',
        decisions.every((decision) =>
          decision.sourceDryRunStatus === 'dry_run_passed' &&
          decision.sourceDryRunPassed
        ) ? 'pass' : 'fail',
        'Real apply can only be approved after the dry run completes.',
        decisions.map((decision) =>
          `${decision.sourceSurface}:${decision.sourceAction?.kind || '<none>'}:dryRun=${decision.sourceDryRunStatus}:passed=${decision.sourceDryRunPassed}`,
        ),
      ),
      this.check(
        'capability-autopilot-preflight-real-apply:no-raw-payload',
        'no raw serialized payload',
        !serialized.includes('rawText') && !serialized.includes('normalizedText') ? 'pass' : 'fail',
        'Public approval snapshots cannot reintroduce raw intent.',
        [
          `containsRawKeys=${String(serialized.includes('rawText') || serialized.includes('normalizedText'))}`,
        ],
      ),
    ];
  }

  private buildRealApplyGateId(
    execution: CapabilityPreflightApplyDryRunExecution,
    generatedAt: string,
    finalApprovalReceiptId: string | null,
  ): string {
    const digest = createHash('sha256')
      .update([
        execution.capabilityId,
        execution.sourceSurface,
        execution.dryRunExecutionId,
        execution.sourceAction?.id || '<none>',
        execution.invocationKind,
        generatedAt,
        finalApprovalReceiptId || '<none>',
      ].join('|'), 'utf8')
      .digest('hex')
      .slice(0, 16);
    return `${execution.capabilityId}-preflight-real-apply-${digest}`;
  }

  private normalizeBudgetValue(value: number | undefined, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
  }

  private estimateBudgetUnits(invocationKind: CapabilityPreflightApplyDryRunInvocationKind): number {
    switch (invocationKind) {
      case 'cli_command_dry_run':
        return 3;
      case 'web_navigation_dry_run':
      case 'api_request_dry_run':
        return 2;
      case 'chat_callback_dry_run':
      case 'telegram_callback_dry_run':
      case 'manual_operator_dry_run':
      default:
        return 1;
    }
  }

  private buildEvidence(
    execution: CapabilityPreflightApplyDryRunExecution,
    budget: CapabilityPreflightRealApplyApprovalDecision['budget'],
    scope: CapabilityPreflightRealApplyApprovalDecision['scope'],
    realApplyAuthorized: boolean,
  ): string[] {
    return [
      `sourceDryRunExecutionId=${execution.dryRunExecutionId}`,
      `sourceDryRunPassed=${execution.dryRunPassed}`,
      `invocationKind=${execution.invocationKind}`,
      `budget=${budget.estimatedUnits}/${budget.limitUnits}`,
      `surfaceAllowed=${scope.sourceSurfaceAllowed}`,
      `realApplyAuthorized=${realApplyAuthorized}`,
      'realInvocation=false',
    ];
  }

  private buildRollbackHint(execution: CapabilityPreflightApplyDryRunExecution): string {
    return [
      `Approval gate only for ${execution.sourceAction?.kind || '<none>'}.`,
      'Rollback is to revoke this approval decision before any real executor consumes it.',
    ].join(' ');
  }

  private buildSafeSummary(
    execution: CapabilityPreflightApplyDryRunExecution,
    status: CapabilityPreflightRealApplyApprovalStatus,
  ): string {
    if (status === 'blocked') {
      return `Real apply blocked for ${execution.sourceAction?.kind || '<no-action>'}; no real target was invoked.`;
    }
    return `Real apply authorized for ${execution.sourceAction?.kind || '<no-action>'}; waiting for controlled executor, without real invocation in this stage.`;
  }

  private check(
    id: string,
    title: string,
    status: CapabilityAutopilotPreflightCheck['status'],
    reason: string,
    evidence: string[] = [],
  ): CapabilityAutopilotPreflightCheck {
    return {
      id,
      title,
      status,
      reason,
      evidence,
    };
  }
}
