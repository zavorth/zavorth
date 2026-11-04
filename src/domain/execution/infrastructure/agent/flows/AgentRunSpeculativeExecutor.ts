import type { ToolCall } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { UniversalAgentRun } from '../UniversalAgentRuntimeTypes.js';
import type { UniversalAgentToolRuntime } from './AgentRunEchoHandsExecutor.js';
import type { CreateZavorthMutationPlanInput } from '../../../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import { ZavorthMutationPlaneService } from '../../../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import type { ZavorthMutationPlan } from '../../../../../contracts/runtime/ZavorthMutationPlaneContract.js';
import type { ToolEffectMapping } from '../../../../governance/evaluation/index.js';
import { buildEffectRehearsalEnvelope } from '../../../../../shared/runtime/rehearsal/EffectRehearsalEnvelope.js';
import {
  buildSpeculativeAutonomyReceipt,
  ZavorthSpeculativeAutonomyService,
  type PrepareZavorthSpeculativeAutonomyInput,
  type ZavorthSpeculativeAutonomyResult,
} from '../../../../../domain/execution/autonomy/ZavorthSpeculativeAutonomyService.js';
import { Type2SpeculativeReflectionService } from '../../../../../domain/execution/autonomy/Type2SpeculativeReflectionService.js';
import {
  syncSpeculativeAutonomyToCanvas,
  type CanvasSpeculativeAutonomySyncService,
  type CanvasSpeculativeAutonomySyncSnapshot,
} from '../../../../surface/application/CanvasRuntimeSyncService.js';
import { ZavorthTerminalBackendsService } from '../../../../../../src/domain/surface/infrastructure/terminal/ZavorthTerminalBackendsService.js';
import type { DecisionCausalityService } from '../../../../memory/application/DecisionCausalityService.js';
import { normalizeText } from './AgentRunNativeToolLoopUtils.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';
import { logger } from '../../../../../logger.js';
import {
  OperatorContinuityKernel,
  decisionFromEffectBoundary,
  resultFromToolOutcome,
} from '../../../../../shared/runtime/operator/OperatorContinuityEnvelope.js';
import {
  buildToolEffectBoundaryMetadata,
  extractCommandsFromToolArgs,
  extractWorkspaceWritesFromToolArgs,
  resolveMutationDomain,
  resolveSpeculativeSandboxIsolation,
  resolveTerminalBackend,
} from './AgentRunNativeToolLoopHelpers.js';

export type DeferredEffectPlanResult = {
  mutationPlan: ZavorthMutationPlan | null;
  speculativeAutonomy: ZavorthSpeculativeAutonomyResult | null;
  zCanvasSession: CanvasSpeculativeAutonomySyncSnapshot | null;
  terminalBackendPlan: Record<string, unknown> | null;
};

export class AgentRunSpeculativeExecutor {
  private readonly mutationPlane: Pick<ZavorthMutationPlaneService, 'createPlan'> | null;
  private readonly speculativeAutonomy: Pick<
    ZavorthSpeculativeAutonomyService,
    'prepare' | 'reflectIrreversibleAction'
  > | null;
  private readonly canvasSessions: CanvasSpeculativeAutonomySyncService | null;
  private readonly terminalBackends: Pick<ZavorthTerminalBackendsService, 'execute'> | null;
  private readonly continuityKernel: OperatorContinuityKernel;
  private readonly toolRuntime: UniversalAgentToolRuntime | null;
  private readonly causality: Pick<DecisionCausalityService, 'recordDecision'> | null;

  constructor(options: {
    mutationPlane: Pick<ZavorthMutationPlaneService, 'createPlan'> | null;
    speculativeAutonomy: Pick<ZavorthSpeculativeAutonomyService, 'prepare' | 'reflectIrreversibleAction'> | null;
    canvasSessions: CanvasSpeculativeAutonomySyncService | null;
    terminalBackends: Pick<ZavorthTerminalBackendsService, 'execute'> | null;
    continuityKernel: OperatorContinuityKernel;
    toolRuntime: UniversalAgentToolRuntime | null;
    causality?: Pick<DecisionCausalityService, 'recordDecision'> | null;
  }) {
    this.mutationPlane = options.mutationPlane;
    this.speculativeAutonomy = options.speculativeAutonomy;
    this.canvasSessions = options.canvasSessions;
    this.terminalBackends = options.terminalBackends;
    this.continuityKernel = options.continuityKernel;
    this.causality = options.causality ?? null;
    this.toolRuntime = options.toolRuntime;
  }

  public async createPlanForDeferredEffect(input: {
    run: UniversalAgentRun;
    toolName: string;
    mapping: ToolEffectMapping;
    rehearsalEnvelope: ReturnType<typeof buildEffectRehearsalEnvelope>;
  }): Promise<DeferredEffectPlanResult> {
    const args = input.mapping.actionIntent.args || {};
    const workspaceWrites = extractWorkspaceWritesFromToolArgs(args);
    const commands = extractCommandsFromToolArgs(args);
    const speculativeAutonomy = await this.prepareSpeculativeAutonomyForDeferredWrite({
      run: input.run,
      toolName: input.toolName,
      mapping: input.mapping,
      workspaceWrites,
    });
    const zCanvasSession = await syncSpeculativeAutonomyToCanvas({
      service: this.canvasSessions,
      result: speculativeAutonomy,
      engineId: 'shield',
    });
    const terminalBackendPlan = this.buildTerminalBackendPlan({
      run: input.run,
      mapping: input.mapping,
      commands,
    });
    if (speculativeAutonomy?.mutationPlan) {
      return {
        mutationPlan: speculativeAutonomy.mutationPlan,
        speculativeAutonomy,
        zCanvasSession,
        terminalBackendPlan,
      };
    }
    if (!this.mutationPlane || !input.mapping.analysis.hasRealSideEffect) {
      return {
        mutationPlan: null,
        speculativeAutonomy,
        zCanvasSession,
        terminalBackendPlan,
      };
    }
    const effect = input.mapping.analysis.effect;
    const hasProcessEffect =
      effect.processSpawn.length > 0 ||
      effect.deletes.some((resource) => resource.kind === 'process') ||
      commands.length > 0;
    const rollbackSteps = input.rehearsalEnvelope.rehearsal.rollbackPlan.steps
      .map((step) => step.summary)
      .filter(Boolean);
    const payload: Record<string, unknown> = {
      source: 'effect-boundary',
      toolName: input.toolName,
      actionIntent: input.mapping.actionIntent,
      effectBoundary: buildToolEffectBoundaryMetadata(input.mapping),
      effectRehearsal: input.rehearsalEnvelope,
      workspaceWrites,
      commands,
      affectedResources: {
        reads: effect.reads,
        writes: effect.writes,
        deletes: effect.deletes,
        networkEgress: effect.networkEgress,
        processSpawn: effect.processSpawn,
        persistence: effect.persistence,
        humanVisibleSend: effect.humanVisibleSend,
      },
    };
    let type2ApprovalCard: unknown = null;
    if (workspaceWrites.length > 0 || commands.length > 0) {
      try {
        const reflectionService = new Type2SpeculativeReflectionService();
        const reflectionResult = await reflectionService.evaluate({
          workspaceRoot: normalizeText(input.run.workspace || input.run.metadata.workspaceRoot || process.cwd()),
          task: `LLM native tool ${input.toolName}: ${input.mapping.analysis.summary}`,
          candidates: [
            {
              planId: `plan-surgical-${input.mapping.toolCallId}`,
              label: `Surgical plan for ${input.toolName}`,
              strategy: 'minimal-surgical',
              description: input.mapping.analysis.summary,
              writes: workspaceWrites,
              validationCommands: commands,
            },
          ],
        });
        type2ApprovalCard = reflectionResult.approvalCard;
      } catch (err: unknown) {
        logger.warn('[AgentRunSpeculativeExecutor] Type-2 speculative reflection evaluation degraded', {
          error: asErrorLike(err).message,
        });
        type2ApprovalCard = null;
      }
    }
    const planInput: CreateZavorthMutationPlanInput = {
      domain: resolveMutationDomain(input.mapping),
      actionId: `effect-boundary:${input.run.id}:${input.mapping.toolCallId}`,
      title: `Effect Boundary: ${input.toolName}`,
      summary: `Side effect deferred by Effect Boundary for ${input.toolName}. Review sandbox/rehearsal before applying.`,
      requestedBy: input.run.userId,
      sourceSurface: `agent-run:${input.run.channel}`,
      riskLevel: input.mapping.decision.risk === 'danger' ? 'high' : 'medium',
      approvalRequired: true,
      approvalReason: 'Effect Boundary deferred this side effect until sandbox/rehearsal approval.',
      resourceImpact: {
        diskMb: Math.max(1, workspaceWrites.length),
        processCount: hasProcessEffect ? 1 : 0,
        externalExposure:
          effect.humanVisibleSend.length > 0
            ? 'public'
            : effect.networkEgress.length > 0
              ? 'network'
              : hasProcessEffect
                ? 'local'
                : 'none',
        recurring: false,
        notes: [
          'Created from deferred LLM native tool side effect.',
          `Effect policy rule: ${input.mapping.decision.rule}`,
        ],
      },
      readinessGates: [
        {
          id: `${input.rehearsalEnvelope.id}:readiness`,
          status:
            input.mapping.decision.action === 'require_admin_policy'
              ? 'blocked'
              : input.rehearsalEnvelope.rehearsal.status === 'prepared'
                ? 'warning'
                : 'blocked',
          canProceed:
            input.mapping.decision.action !== 'require_admin_policy' &&
            input.rehearsalEnvelope.rehearsal.status === 'prepared',
          scope: 'effect-boundary-rehearsal',
          reasons: input.mapping.decision.reasons,
          warnings: ['Mutation plan requires sandbox/rehearsal validation before apply.'],
          blockers: input.rehearsalEnvelope.rehearsal.blockers,
          checkedAt: new Date().toISOString(),
          nextActions: ['Review mutation plan', 'Run sandbox validation', 'Approve only after preview matches intent'],
        },
      ],
      validationPlan: ['Run sandbox validation before applying this mutation plan.'],
      rollbackPlan: rollbackSteps.length > 0 ? rollbackSteps : ['Review rollback evidence before commit.'],
      payload: {
        ...payload,
        ...(type2ApprovalCard ? { diffApprovalCard: type2ApprovalCard } : {}),
        ...(speculativeAutonomy
          ? { superZavorthSpeculativeAutonomy: buildSpeculativeAutonomyReceipt(speculativeAutonomy) }
          : {}),
        ...(zCanvasSession ? { zCanvasSession } : {}),
        ...(terminalBackendPlan ? { terminalBackendPlan } : {}),
      },
    };

    const plan = this.mutationPlane.createPlan(planInput);
    this.causality?.recordDecision({
      planId: plan.id,
      premise: input.mapping.analysis.summary,
      intent: planInput.summary,
      artifacts: workspaceWrites.map((write) => write.path),
      riskLevel: input.mapping.decision.risk === 'danger' ? 'high' : 'medium',
      sessionId: typeof input.run.sessionId === 'string' ? input.run.sessionId : null,
    });

    return {
      mutationPlan: plan,
      speculativeAutonomy,
      zCanvasSession,
      terminalBackendPlan,
    };
  }

  public async prepareSpeculativeAutonomyForDeferredWrite(input: {
    run: UniversalAgentRun;
    toolName: string;
    mapping: ToolEffectMapping;
    workspaceWrites: Array<{ path: string; content: string }>;
  }): Promise<ZavorthSpeculativeAutonomyResult | null> {
    if (!this.speculativeAutonomy || input.workspaceWrites.length === 0) {
      return null;
    }
    const workspaceRoot = normalizeText(input.run.workspace || input.run.metadata.workspaceRoot);
    if (!workspaceRoot) {
      return null;
    }
    const preparedInput: PrepareZavorthSpeculativeAutonomyInput = {
      workspaceRoot,
      task: `LLM native tool ${input.toolName}: ${input.mapping.analysis.summary}`,
      writes: input.workspaceWrites,
      patches: [],
      validationMode: 'auto',
      runId: input.run.id,
      traceId: input.run.traceId,
      requestedBy: input.run.userId,
      sourceSurface: `agent-run:${input.run.channel}:native-tool-loop`,
      createMutationPlan: true,
      approvalRequired: true,
      maxCorrectionRounds: 1,
      sandboxIsolation: resolveSpeculativeSandboxIsolation(input.run, workspaceRoot),
    };
    try {
      return await this.speculativeAutonomy.prepare(preparedInput);
    } catch {
      return null;
    }
  }

  public buildTerminalBackendPlan(input: {
    run: UniversalAgentRun;
    mapping: ToolEffectMapping;
    commands: string[];
  }): Record<string, unknown> | null {
    if (!this.terminalBackends || input.commands.length === 0) {
      return null;
    }
    try {
      const snapshot = this.terminalBackends.execute({
        action: 'terminal.plan',
        backend: resolveTerminalBackend(input.run),
        command: input.commands[0],
        workspace: normalizeText(input.run.workspace || input.run.metadata.workspaceRoot || process.cwd()),
        live: false,
        sourceSurface: `agent-run:${input.run.channel}:native-tool-loop`,
        actorId: input.run.userId,
      });
      return {
        contractVersion: snapshot.contractVersion,
        status: snapshot.status,
        selectedBackend: snapshot.selectedBackend,
        risk: snapshot.command.risk,
        approvalRequired: snapshot.command.approvalRequired,
        planMode: snapshot.plan.mode,
        willExecute: snapshot.plan.willExecute,
        reason: snapshot.plan.reason,
        nextSafeAction: snapshot.nextSafeAction,
      };
    } catch {
      return null;
    }
  }

  public buildAppliedToolContinuityView(input: {
    seed: ReturnType<OperatorContinuityKernel['begin']>;
    toolName: string;
    ok: boolean;
    summary: string;
  }) {
    const child = this.toolRuntime?.getLastContinuityEnvelope?.() || null;
    let continuity = this.continuityKernel.correlate(input.seed, {
      parentContinuityId: input.seed.ids.continuityId,
      policyBrokerReceiptId:
        child?.ids.correlation?.policyBrokerReceiptId || child?.decision?.brokerReceipt?.receiptId || null,
      toolCallId: input.seed.ids.correlation?.toolCallId || null,
      runId: input.seed.ids.correlation?.runId || null,
      sessionId: input.seed.ids.correlation?.sessionId || null,
    });
    if (!continuity.request) {
      continuity = this.continuityKernel.recordRequest(continuity, {
        surface: 'agent-native-tool-loop',
        operation: 'tool.execute',
        target: input.toolName,
        sourceSurface: 'agent-native-tool-loop',
      });
    }
    if (child?.decision) {
      continuity = this.continuityKernel.attachDecision(continuity, {
        ...child.decision,
        reasons: [...(child.decision.reasons || [])],
      });
    } else if (!continuity.decision) {
      continuity = this.continuityKernel.attachDecision(continuity, {
        source: 'effect-boundary',
        action: input.ok ? 'allow' : 'deny',
        allowed: input.ok,
        rule: input.ok ? 'native-loop:applied' : 'native-loop:failed',
        reasons: [input.summary],
      });
    }
    if (child?.result) {
      continuity = this.continuityKernel.attachResult(continuity, { ...child.result });
    } else {
      continuity = this.continuityKernel.attachResult(
        continuity,
        resultFromToolOutcome({
          ok: input.ok,
          status: input.ok ? 'applied' : 'failed',
          summary: input.summary,
        }),
      );
    }
    continuity = this.continuityKernel.finalizeReceipt(continuity, {
      receiptId: child?.receipt?.receiptId || child?.ids.receiptId || undefined,
    });
    return this.continuityKernel.toPublicView(continuity);
  }

  public finalizeEffectBoundaryContinuity(input: {
    run: UniversalAgentRun;
    toolCall: ToolCall;
    mapping: ToolEffectMapping;
    status: 'blocked' | 'deferred';
    summary: string;
    mutationPlanId?: string | null;
  }) {
    let continuity = this.continuityKernel.begin({
      correlation: {
        runId: input.run.id,
        sessionId: String(input.run.sessionId || input.run.metadata?.sessionId || '').trim() || null,
        toolCallId: input.toolCall.id,
        mutationPlanId: input.mutationPlanId || null,
      },
    });
    continuity = this.continuityKernel.recordRequest(continuity, {
      surface: 'agent-native-tool-loop',
      operation: 'effect-boundary',
      target: input.toolCall.name,
      sourceSurface: 'agent-native-tool-loop',
      metadata: {
        status: input.status,
      },
    });
    continuity = this.continuityKernel.attachDecision(
      continuity,
      decisionFromEffectBoundary({
        action: input.mapping.decision.action,
        allowed: input.mapping.decision.allowed,
        rule: input.mapping.decision.rule,
        reasons: input.mapping.decision.reasons,
        risk: input.mapping.decision.risk,
        requiresApproval: input.mapping.decision.approvalRequired,
        mutationPlanId: input.mutationPlanId || null,
      }),
    );
    continuity = this.continuityKernel.attachResult(
      continuity,
      resultFromToolOutcome({
        ok: false,
        status: input.status,
        summary: input.summary,
        data: {
          ...(input.mutationPlanId ? { mutationPlanId: input.mutationPlanId } : {}),
        },
      }),
    );
    return this.continuityKernel.finalizeReceipt(continuity);
  }
}
