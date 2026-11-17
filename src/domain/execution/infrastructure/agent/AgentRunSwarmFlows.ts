import {
  DynamicHierarchySwarmService,
  type DynamicHierarchyLaunchResult,
} from '../DynamicHierarchySwarmService.js';
import {
  SwarmScalePlaneService,
  type SwarmScaleExecutionMode,
  type SwarmScalePlannerMode,
  type SwarmScaleSnapshot,
} from '../SwarmScalePlaneService.js';
import type { ExecutionEscalationDecision } from './ExecutionEscalationPolicy.js';
import { assessSwarmWorkload, type SwarmWorkloadAssessment } from './SwarmWorkloadAssessmentService.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
  UniversalApprovalRequest,
} from './UniversalAgentRuntimeTypes.js';
import {
  type AgentRunFlowHost,
  hasRequestedTool,
  normalizeStringList,
  normalizeText,
  recordOrNull,
} from './flows/AgentRunSpecializedFlowUtils.js';
import { decorateResultWithWaitingApprovalCard } from '../../../../shared/runtime/agent/UniversalApprovalPickerPresentation.js';

export type SwarmScalePlan = {
  enabled: boolean;
  desiredAgents: number;
  maxAgents: number;
  maxSteps: number;
  maxConcurrency: number;
  plannerMode: SwarmScalePlannerMode;
  executionMode: SwarmScaleExecutionMode;
  rationale: string;
  assessment: SwarmWorkloadAssessment;
};

export interface IAgentRunSwarmFlows {
  createSwarmEscalationProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null;

  resolveSwarmScalePlan(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): SwarmScalePlan;

  shouldUseSwarmScalePlane(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
    assessment?: SwarmWorkloadAssessment,
  ): boolean;

  buildSwarmScaleProposalReply(
    decision: ExecutionEscalationDecision,
    approvalId: string,
    scalePlan: SwarmScalePlan,
  ): string;

  resolveSuggestedSubagents(
    metadata?: Record<string, unknown>,
  ): string[];

  buildSwarmEscalationReply(
    decision: ExecutionEscalationDecision,
    _approvalId: string,
  ): string;

  executeApprovedSwarmProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null>;

  executeApprovedSwarmScaleProposal(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    proposal: Record<string, unknown>,
  ): Promise<UniversalAgentRunResult | null>;

  serializeSwarmScaleSnapshot(
    snapshot: SwarmScaleSnapshot,
  ): Record<string, unknown>;

  buildSwarmScaleExecutionReply(
    snapshot: SwarmScaleSnapshot,
    summary: string,
  ): string;

  serializeSwarmLaunchResult(
    launchResult: DynamicHierarchyLaunchResult,
  ): Record<string, unknown>;

  buildSwarmExecutionReply(
    launchResult: DynamicHierarchyLaunchResult,
    summary: string,
  ): string;
}

export class AgentRunSwarmFlows implements IAgentRunSwarmFlows {
  private readonly host: AgentRunFlowHost;

  public constructor(host: AgentRunFlowHost) {
    this.host = host;
  }

  public createSwarmEscalationProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    if (!this.host.shouldProposeSwarmEscalation(input, run)) {
      return null;
    }

    const decision = this.host.executionEscalationPolicy.resolve({
      complexObjective: true,
      taskGoal: normalizeText(input.text, run.input),
      suggestedSubagents: this.resolveSuggestedSubagents(input.metadata),
      metadata: {
        requestedTools: input.requestedTools || [],
        responseDecision: input.metadata?.responseDecision || null,
      },
    });

    if (!decision.shouldEscalate) {
      return null;
    }

    const scalePlan = this.resolveSwarmScalePlan(input, run);
    const now = this.host.now().toISOString();
    const approval: UniversalApprovalRequest = {
      id: this.host.idFactory('approval'),
      source: 'agent',
      target: 'swarm',
      decision: 'pending',
      status: 'pending',
      description: scalePlan.enabled
        ? `Approval to scale execution via Swarm Scale Plane (${scalePlan.desiredAgents} desired agents, mode ${scalePlan.executionMode}).`
        : `Approval to delegate execution to a ${decision.subagentReceipts.length}-agent dynamic hierarchy.`,
      scope: 'single_turn',
      createdAt: now,
      metadata: {
        decision: decision.decision,
        taskGoal: decision.taskGoal,
        subagents: decision.subagentReceipts.map((subagent) => subagent.role),
        scalePlan: scalePlan.enabled ? scalePlan : null,
      },
    };

    run.status = 'waiting_approval';
    run.summary = scalePlan.enabled
      ? `Waiting for approval to launch Swarm Scale Plane (${scalePlan.desiredAgents} agent(s)).`
      : `Waiting for approval to launch a ${decision.subagentReceipts.length}-agent dynamic hierarchy.`;
    run.updatedAt = now;
    run.approvals.push(approval);
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'approval',
      title: 'Swarm escalation approval requested',
      detail: run.summary,
      status: 'waiting',
      createdAt: now,
      metadata: {
        approvalId: approval.id,
        decision: decision.decision,
        subagentCount: decision.subagentReceipts.length,
        scalePlanEnabled: scalePlan.enabled,
      },
    });

    run.metadata = {
      ...run.metadata,
      executionEscalation: decision,
      swarmEscalationProposal: {
        source: 'AgentRunService',
        target: 'swarm',
        kind: scalePlan.enabled ? 'scale-plane' : 'dynamic-hierarchy',
        approvalId: approval.id,
        decision,
        scalePlan,
        createdAt: now,
      },
    };
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'tool',
      title: scalePlan.enabled ? 'SwarmScalePlaneService' : 'DynamicHierarchySwarmService',
      detail: scalePlan.enabled
        ? `Proposal prepared: scale plane planned with ${scalePlan.desiredAgents} agents (${scalePlan.rationale}).`
        : `Proposal prepared: hierarchy planned with ${decision.subagentReceipts.length} subagents.`,
      status: 'blocked',
      createdAt: now,
      metadata: {
        source: scalePlan.enabled ? 'SwarmScalePlaneService' : 'DynamicHierarchySwarmService',
        operation: 'escalation-proposal',
        approvalId: approval.id,
        subagentCount: decision.subagentReceipts.length,
        scalePlan,
      },
    });

    this.host.applyCapabilityLoopGovernance(run, input);
    const narrative = this.host.applySafetyNarrative(run, now);
    const result =
      this.host.replyPipeline.buildResult({
        run,
        text: [
          narrative,
          scalePlan.enabled
            ? this.buildSwarmScaleProposalReply(decision, approval.id, scalePlan)
            : this.buildSwarmEscalationReply(decision, approval.id),
        ]
          .filter(Boolean)
          .join('\n\n'),
      }) || {
        text: '',
        run,
      };

    return decorateResultWithWaitingApprovalCard(result, run, approval);
  }

  public resolveSwarmScalePlan(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): SwarmScalePlan {
    const responseDecision = recordOrNull(input.metadata?.responseDecision);
    const metaScale = recordOrNull(input.metadata?.swarmScale)
      || recordOrNull(input.metadata?.scalePlane)
      || recordOrNull(responseDecision?.swarmScale)
      || recordOrNull(responseDecision?.scalePlane);
    const explicitDesired = firstFiniteNumber(
      input.metadata?.desiredAgents,
      metaScale?.desiredAgents,
      metaScale?.agents,
      responseDecision?.desiredAgents,
    );
    const explicitMax = firstFiniteNumber(
      input.metadata?.maxAgents,
      metaScale?.maxAgents,
      responseDecision?.maxAgents,
    );
    const explicitSteps = firstFiniteNumber(
      input.metadata?.maxSteps,
      metaScale?.maxSteps,
      responseDecision?.maxSteps,
    );
    const explicitConcurrency = firstFiniteNumber(
      input.metadata?.maxConcurrency,
      metaScale?.maxConcurrency,
      responseDecision?.maxConcurrency,
    );
    const assessment = assessSwarmWorkload({
      text: normalizeText(input.text, run?.input),
      metadata: {
        ...(run?.metadata || {}),
        ...(input.metadata || {}),
      },
    });
    const explicitScale = this.shouldUseSwarmScalePlane(input, run, assessment);
    const enabled = explicitScale || assessment.shouldScale;
    const desiredAgents = explicitDesired
      || (enabled ? assessment.recommendedAgents : 1);
    const maxAgents = explicitMax
      || Math.max(desiredAgents, enabled ? Math.min(4000, desiredAgents * 2) : 20);
    const maxSteps = explicitSteps || Math.max(100, desiredAgents * 10);
    const maxConcurrency = explicitConcurrency || Math.min(30, desiredAgents);
    const plannerMode: SwarmScalePlannerMode =
      normalizeScalePlannerMode(metaScale?.plannerMode)
      || (assessment.score >= 5 ? 'heuristic' : 'heuristic');
    const hasLlm = Boolean(this.host.llmRuntimeExecutor?.isAvailable?.());
    const executionMode: SwarmScaleExecutionMode =
      normalizeScaleExecutionMode(metaScale?.executionMode)
      || (hasLlm ? 'deterministic' : 'deterministic');

    return {
      enabled,
      desiredAgents: clampInteger(desiredAgents, 1, 4000, 20),
      maxAgents: clampInteger(maxAgents, 1, 4000, 4000),
      maxSteps: clampInteger(maxSteps, 1, 4000, 4000),
      maxConcurrency: clampInteger(maxConcurrency, 1, 4000, 30),
      plannerMode,
      executionMode,
      rationale: assessment.reasons.join('; ') || 'Scale workload heuristic.',
      assessment,
    };
  }

  public shouldUseSwarmScalePlane(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
    assessment?: SwarmWorkloadAssessment,
  ): boolean {
    const responseDecision = recordOrNull(input.metadata?.responseDecision);
    const metaScale = recordOrNull(input.metadata?.swarmScale)
      || recordOrNull(input.metadata?.scalePlane)
      || recordOrNull(responseDecision?.swarmScale)
      || recordOrNull(responseDecision?.scalePlane);
    if (metaScale?.enabled === true) {
      return true;
    }
    if (hasRequestedTool(input, 'swarm.scale') || hasRequestedTool(input, 'swarm_scale')) {
      return true;
    }
    const combinedText = [
      input.text,
      run?.input,
      input.metadata?.title,
      run?.title,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (combinedText.includes('scale-plane') || combinedText.includes('scale plane')) {
      return true;
    }
    return Boolean(assessment?.shouldScale);
  }

  public buildSwarmScaleProposalReply(
    decision: ExecutionEscalationDecision,
    approvalId: string,
    scalePlan: SwarmScalePlan,
  ): string {
    return [
      'Swarm Scale Plane proposal prepared.',
      '',
      `Objective: ${decision.taskGoal || 'objective not provided'}`,
      `Planned scale: ${scalePlan.desiredAgents} desired agent(s) (cap ${scalePlan.maxAgents}, concurrency ${scalePlan.maxConcurrency}).`,
      `Execution mode: ${scalePlan.executionMode} | Planner: ${scalePlan.plannerMode}`,
      `Workload assessment: score ${scalePlan.assessment.score}/10 (${scalePlan.rationale}).`,
      'Waiting for approval before opening the Swarm Scale Plane.',
      `Approval: ${approvalId}`,
    ].join('\n');
  }

  public resolveSuggestedSubagents(metadata?: Record<string, unknown>): string[] {
    const responseDecision = recordOrNull(metadata?.responseDecision);
    return Array.from(
      new Set([
        ...normalizeStringList(metadata?.suggestedSubagents),
        ...normalizeStringList(metadata?.subagents),
        ...normalizeStringList(responseDecision?.suggestedSubagents),
      ]),
    ).slice(0, 8);
  }

  public buildSwarmEscalationReply(
    decision: ExecutionEscalationDecision,
    _approvalId: string,
  ): string {
    return [
      'Structured swarm proposal prepared.',
      '',
      `Objective: ${decision.taskGoal || 'objective not provided'}`,
      `Planned subagents: ${decision.subagentReceipts.length}.`,
      'Waiting for approval before running subagents or opening the Swarm.',
      'Approval: waiting — tap Approve/Reject or /approve / /reject',
    ].join('\n');
  }

  public async executeApprovedSwarmProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null> {
    const proposal = recordOrNull(run.metadata?.swarmEscalationProposal);
    const escalation = recordOrNull(run.metadata?.executionEscalation);
    const target = normalizeText(proposal?.target, normalizeText(escalation?.target));
    if (target !== 'swarm' && !this.host.shouldProposeSwarmEscalation(request, run)) {
      return null;
    }
    if (normalizeText(proposal?.kind) === 'scale-plane' && proposal) {
      return this.executeApprovedSwarmScaleProposal(run, request, proposal);
    }

    const swarmHierarchyService = this.host.swarmHierarchyService || new DynamicHierarchySwarmService();
    const launchInput = {
      hierarchyId: run.id,
      objective: normalizeText(request.text, run.input),
      requestedBy: normalizeText(request.userId, run.userId),
      surface: request.channel || run.channel,
      subagentBudget: recordOrNull(proposal?.subagentBudget) || null,
    };
    const launchHierarchyAndWait = swarmHierarchyService.launchHierarchyAndWait;
    const asyncCompletionReturned = typeof launchHierarchyAndWait === 'function';
    const launchResult = await Promise.resolve(
      asyncCompletionReturned
        ? launchHierarchyAndWait(launchInput)
        : swarmHierarchyService.launchHierarchy(launchInput),
    );
    const now = this.host.now().toISOString();
    const snapshot = launchResult.snapshot;
    const completed = snapshot.status === 'completed';
    const failed = snapshot.status === 'failed' || snapshot.status === 'cancelled' || snapshot.status === 'timed_out';
    const statusText = completed ? 'completed'
      : failed ? `finished with status ${snapshot.status}`
        : `started with status ${snapshot.status}`;
    const summary = `Swarm approved and ${statusText} by the existing runtime.`;

    run.status = failed ? 'failed' : 'completed';
    run.summary = summary;
    run.updatedAt = now;
    run.metadata = {
      ...run.metadata,
      swarmEscalationProposal: {
        ...(proposal || {}),
        launchServiceCalled: true,
        asyncCompletionReturned,
        approvedAt: now,
      },
      swarmExecutionResult: {
        ...this.serializeSwarmLaunchResult(launchResult),
        asyncCompletionReturned,
      },
    };
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'tool',
      title: 'DynamicHierarchySwarmService',
      detail: summary,
      status: failed ? 'failed' : 'done',
      createdAt: now,
      metadata: {
        source: 'DynamicHierarchySwarmService',
        swarmId: snapshot.swarmId,
        swarmStatus: snapshot.status,
        subagentReceiptCount: snapshot.subagentReceipts?.length || launchResult.plan.subagentReceipts.length,
        replyPipelineReturn: true,
        asyncCompletionReturned,
      },
    });

    this.host.applyCapabilityLoopGovernance(run, request);
    return this.host.replyPipeline.buildResult({
      run,
      text: this.buildSwarmExecutionReply(launchResult, summary),
    });
  }

  public async executeApprovedSwarmScaleProposal(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    proposal: Record<string, unknown>,
  ): Promise<UniversalAgentRunResult | null> {
    const scalePlan = recordOrNull(proposal.scalePlan) || this.resolveSwarmScalePlan(request, run);
    const service = this.host.swarmScalePlaneService;
    if (!service?.launch) {
      throw new Error('Swarm Scale Plane runtime unavailable.');
    }
    const launchResult: SwarmScaleSnapshot = await service.launch({
      runId: `agent-run:${run.id}:scale`,
      objective: normalizeText(request.text, run.input),
      desiredAgents: clampInteger(scalePlan.desiredAgents, 1, 4000, 20),
      maxAgents: clampInteger(scalePlan.maxAgents, 1, 4000, 4000),
      maxSteps: clampInteger(scalePlan.maxSteps, 1, 4000, 4000),
      maxConcurrency: clampInteger(scalePlan.maxConcurrency, 1, 4000, 30),
      plannerMode: normalizeScalePlannerMode(scalePlan.plannerMode) || 'heuristic',
      executionMode: normalizeScaleExecutionMode(scalePlan.executionMode) || 'deterministic',
      persistState: true,
      approvalId: normalizeText(proposal.approvalId),
    });
    const now = this.host.now().toISOString();
    const failed = launchResult.status === 'failed' || launchResult.status === 'cancelled';
    const completed = launchResult.status === 'completed';
    const summary = completed ? `Swarm Scale Plane approved and completed with ${launchResult.metrics.completedAgents}/${launchResult.planner.plannedAgents} agent(s).`
      : `Swarm Scale Plane approved and returned status ${launchResult.status}.`;

    run.status = failed ? 'failed' : completed ? 'completed' : 'running';
    run.summary = summary;
    run.updatedAt = now;
    run.metadata = {
      ...run.metadata,
      swarmEscalationProposal: {
        ...(proposal || {}),
        launchServiceCalled: true,
        approvedAt: now,
      },
      swarmScaleExecutionResult: this.serializeSwarmScaleSnapshot(launchResult),
    };
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'tool',
      title: 'SwarmScalePlaneService',
      detail: summary,
      status: failed ? 'failed' : completed ? 'done' : 'running',
      createdAt: now,
      metadata: {
        source: 'SwarmScalePlaneService',
        runId: launchResult.runId,
        status: launchResult.status,
        plannedAgents: launchResult.planner.plannedAgents,
        completedAgents: launchResult.metrics.completedAgents,
        usedSteps: launchResult.ledger.usedSteps,
        maxSteps: launchResult.ledger.maxSteps,
        actualMaxConcurrency: launchResult.workerPool.actualMaxConcurrency,
        executionMode: launchResult.workerPool.mode,
        replyPipelineReturn: true,
      },
    });

    this.host.applyCapabilityLoopGovernance(run, request);
    return this.host.replyPipeline.buildResult({
      run,
      text: this.buildSwarmScaleExecutionReply(launchResult, summary),
    });
  }

  public serializeSwarmScaleSnapshot(
    snapshot: SwarmScaleSnapshot,
  ): Record<string, unknown> {
    return {
      source: 'SwarmScalePlaneService',
      contractVersion: snapshot.contractVersion,
      runId: snapshot.runId,
      status: snapshot.status,
      objective: snapshot.objective,
      planner: snapshot.planner,
      workerPool: snapshot.workerPool,
      metrics: snapshot.metrics,
      ledger: {
        maxSteps: snapshot.ledger.maxSteps,
        usedSteps: snapshot.ledger.usedSteps,
        remainingSteps: snapshot.ledger.remainingSteps,
      },
      reducer: snapshot.reducer,
      agentPreview: snapshot.agents.slice(0, 12).map((agent) => ({
        agentId: agent.agentId,
        lane: agent.lane,
        status: agent.status,
        summary: agent.summary,
      })),
    };
  }

  public buildSwarmScaleExecutionReply(
    snapshot: SwarmScaleSnapshot,
    summary: string,
  ): string {
    return [
      summary,
      '',
      `Scale run: ${snapshot.runId}`,
      `Status: ${snapshot.status}`,
      `Agentes: ${snapshot.metrics.completedAgents}/${snapshot.planner.plannedAgents}`,
      `Steps: ${snapshot.ledger.usedSteps}/${snapshot.ledger.maxSteps}`,
      `Concorrencia real: ${snapshot.workerPool.actualMaxConcurrency}/${snapshot.workerPool.maxConcurrency}`,
      `Reducer: ${snapshot.reducer.status} (${snapshot.reducer.conflictCount} conflito(s))`,
      snapshot.reducer.synthesis ? ['', snapshot.reducer.synthesis].join('\n') : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  public serializeSwarmLaunchResult(
    launchResult: DynamicHierarchyLaunchResult,
  ): Record<string, unknown> {
    return {
      source: 'DynamicHierarchySwarmService',
      launchServiceCalled: true,
      hierarchyId: launchResult.plan.hierarchyId,
      swarmId: launchResult.snapshot.swarmId,
      status: launchResult.snapshot.status,
      objective: launchResult.plan.objective,
      complexity: launchResult.plan.complexity,
      leafRoleCount: launchResult.plan.leafRoles.length,
      subagentReceiptCount: launchResult.snapshot.subagentReceipts?.length || launchResult.plan.subagentReceipts.length,
      traceId: launchResult.snapshot.traceId || launchResult.plan.traceId,
      runId: launchResult.snapshot.runId || launchResult.plan.runId,
    };
  }

  public buildSwarmExecutionReply(
    launchResult: DynamicHierarchyLaunchResult,
    summary: string,
  ): string {
    const snapshot = launchResult.snapshot;
    const synthesizedOutput = normalizeText(snapshot.synthesizedOutput);
    return [
      summary,
      '',
      `Swarm: ${snapshot.swarmId}`,
      `Status: ${snapshot.status}`,
      `Subagents: ${snapshot.subagentReceipts?.length || launchResult.plan.subagentReceipts.length}`,
      synthesizedOutput ? ['', synthesizedOutput].join('\n') : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
}

function firstFiniteNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.trunc(parsed);
    }
  }
  return null;
}

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function normalizeScaleExecutionMode(value: unknown): SwarmScaleExecutionMode | null {
  const normalized = normalizeText(value).toLowerCase();
  if (normalized === 'deterministic' || normalized === 'llm-live' || normalized === 'custom') {
    return normalized;
  }
  return null;
}

function normalizeScalePlannerMode(value: unknown): SwarmScalePlannerMode | null {
  const normalized = normalizeText(value).toLowerCase();
  if (normalized === 'heuristic' || normalized === 'llm' || normalized === 'custom') {
    return normalized;
  }
  return null;
}
