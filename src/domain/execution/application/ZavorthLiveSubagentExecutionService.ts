
import crypto from 'crypto';
import type { ChatMessage, ToolDefinition } from '../../providers/domain/ports/ILanguageModelProvider.js';
import { LlmRuntimeService, type LlmRuntimeResult } from '../../providers/infrastructure/llm/LlmRuntimeService.js';
import { getRuntimeCompositionRoot } from '../infrastructure/agent/RuntimeCompositionRoot.js';
import type {
  ZavorthSubagentRuntimeExecutionMode,
  ZavorthSubagentRuntimeMode,
  ZavorthSubagentRuntimeWorkerResult,
} from '../../../contracts/runtime/ZavorthSubagentRuntimeContract.js';
import type { ZavorthGovernedSubagentProfile, ZavorthGovernedSubagentProfileId } from '../../../contracts/runtime/ZavorthGovernedSubagentContract.js';
import { buildUntrustedContentFirewallInstruction } from '../../security/UntrustedContent.js';
import { wrapToolOutputForLlm } from '../../security/ToolOutputTrust.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import {
decideSecurityPolicy,
  type SecurityPolicyBrokerDecision,
} from '../../security/SecurityPolicyBroker.js';
import {
  applySubagentBudgetUsage,
  createSubagentBudget,
  evaluateSubagentBudget,
  wouldExceedToolCallBudget,
  type SubagentBudget,
  type SubagentBudgetDecision,
} from '../infrastructure/agent/subagents/SubagentBudget.js';
import {
  OperatorContinuityKernel,
  resultFromToolOutcome,
  type OperatorContinuityEnvelope,
} from '../../../shared/runtime/operator/OperatorContinuityEnvelope.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { sharedSubagentStepLedger, subagentStepFromArgs, type SubagentStepLedger } from '../../governance/policy/subagentStepLedger.js';
import { evaluateDelegationLineage } from '../../governance/posture/DelegationLineagePolicy.js';
import type { ApprovalPostureAgentLineage } from '../../governance/posture/ApprovalPostureContract.js';
import { getUnifiedApprovalHarness } from '../../governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';

type LlmRuntimeLike = Pick<LlmRuntimeService, 'chatDetailed' | 'getPreferredProviderName'>;
type SubagentToolRuntimeLike = {
  getToolDefinitions(): ToolDefinition[];
  getDeferredCompactToolDefinitions?(): ToolDefinition[];
  executeTool(toolName: string, args: unknown): Promise<string>;
};

/**
 * The read-only tool surface the live subagent runtime actually delegates to
 * spawned workers. This is the attenuated leaf subset of the delegation
 * lineage: nested runs inherit it unchanged, so a child can never hold a
 * capability wider than its parent.
 */
const SUBAGENT_READ_ONLY_TOOL_NAMES: readonly string[] = [
  'read_file',
  'list_directory',
  'workspace.read',
  'workspace.list',
  'web_search',
  'get_datetime',
];

export type ZavorthLiveSubagentWorkerIdentity = {
  id: string;
  label: string;
  objective: string;
};

export type ZavorthLiveSubagentWorkerInput = {
  workerId: string;
  runId: string;
  parentRunId: string | null;
  sessionId: string;
  task: string;
  mode: ZavorthSubagentRuntimeMode;
  channel: string;
  actorId: string | null;
  profile: ZavorthGovernedSubagentProfile;
  /** Worker identity declared by the caller; overrides the preset profile in the prompt. */
  identity?: ZavorthLiveSubagentWorkerIdentity | null;
  providerName?: string | null;
  modelName?: string | null;
  maxOutputChars: number;
  maxToolCalls: number;
  maxWallClockMs?: number | null;
  maxOutputBytes?: number | null;
};

export type ZavorthLiveSubagentBackend = {
  id: string;
  externalIoPerformed: boolean;
  runWorker(input: ZavorthLiveSubagentWorkerInput): Promise<ZavorthSubagentRuntimeWorkerResult>;
};

export type ZavorthLiveSubagentDynamicRole = {
  id: string;
  label: string;
  objective: string;
  /** Preset profile that still governs this worker (budget, tools, scope). */
  profileId?: string | null;
};

export type ZavorthLiveSubagentExecutionInput = {
  executionMode: ZavorthSubagentRuntimeExecutionMode;
  runId: string;
  parentRunId?: string | null;
  sessionId: string;
  task: string;
  mode: ZavorthSubagentRuntimeMode;
  channel: string;
  actorId: string | null;
  profiles: ZavorthGovernedSubagentProfile[];
  /** Worker identities declared by the caller; one worker per role when provided. */
  dynamicRoles?: ZavorthLiveSubagentDynamicRole[] | null;
  providerName?: string | null;
  modelName?: string | null;
  /** Per-worker model overrides keyed by worker id; a worker without an entry uses the run-level model. */
  workerModels?: Array<{ profileId: string; providerName?: string | null; modelName?: string | null }> | null;
  maxWorkers: number;
  maxOutputChars: number;
  maxToolCalls: number;
  maxWallClockMs?: number | null;
  maxOutputBytes?: number | null;
};

export type ZavorthLiveSubagentExecutionResult = {
  executionMode: ZavorthSubagentRuntimeExecutionMode;
  backend: string;
  startedAt: string;
  completedAt: string;
  workerResults: ZavorthSubagentRuntimeWorkerResult[];
  summary: string;
  output: string;
  externalIoPerformed: boolean;
  upstreamRuntimeCodeExecuted: false;
};

type Runtime = {
  now?: () => Date;
  llmRuntime?: LlmRuntimeLike | null;
  toolRuntime?: SubagentToolRuntimeLike | null;
  backend?: ZavorthLiveSubagentBackend | null;
  stepLedger?: SubagentStepLedger | null;
};

export class ZavorthLiveSubagentExecutionService {
  private readonly now: () => Date;
  private readonly llmRuntime: LlmRuntimeLike;
  private readonly toolRuntime: SubagentToolRuntimeLike | null;
  private readonly backend: ZavorthLiveSubagentBackend | null;
  private readonly stepLedger: SubagentStepLedger;

  public constructor(runtime: Runtime = {}) {
    this.now = runtime.now || (() => new Date());
    this.llmRuntime = runtime.llmRuntime || getRuntimeCompositionRoot('service').getLlmRuntimeService();
    this.toolRuntime = runtime.toolRuntime || null;
    this.backend = runtime.backend || null;
    this.stepLedger = runtime.stepLedger || sharedSubagentStepLedger();
  }

  public async executeTeam(input: ZavorthLiveSubagentExecutionInput): Promise<ZavorthLiveSubagentExecutionResult> {
    const startedAt = this.now().toISOString();
    const backend = this.resolveBackend(input.executionMode);
    const workerModels = input.workerModels ?? null;
    const modelFor = (workerId: string) =>
      workerModels?.find((entry) => entry.profileId === workerId) ?? null;
    const spawn = input.dynamicRoles && input.dynamicRoles.length > 0
      ? input.dynamicRoles.slice(0, Math.max(1, input.maxWorkers)).map((role) => ({
        workerId: `subagent-worker:${stableId(input.runId, role.id)}`,
        profile: input.profiles.find((profile) => profile.id === role.profileId) ?? input.profiles[0],
        identity: { id: role.id, label: role.label, objective: role.objective },
      }))
      : input.profiles.slice(0, Math.max(1, input.maxWorkers)).map((profile) => ({
        workerId: `subagent-worker:${stableId(input.runId, profile.id)}`,
        profile,
        identity: null,
      }));
    const workerResults = await Promise.all(spawn.map(async (entry) => {
      const { workerId, profile, identity } = entry;
      const override = modelFor(identity?.id ?? profile.id);
      const providerName = override?.providerName || input.providerName || null;
      const modelName = override?.modelName || input.modelName || null;
      try {
        return await backend.runWorker({
          workerId,
          runId: input.runId,
          parentRunId: input.parentRunId ?? null,
          sessionId: input.sessionId,
          task: input.task,
          mode: input.mode,
          channel: input.channel,
          actorId: input.actorId,
          profile,
          identity,
          providerName,
          modelName,
          maxOutputChars: input.maxOutputChars,
          maxToolCalls: input.maxToolCalls,
          maxWallClockMs: input.maxWallClockMs ?? profile.budget?.maxWallClockMs ?? null,
          maxOutputBytes: input.maxOutputBytes ?? profile.budget?.maxOutputBytes ?? null,
        });
      } catch (error: unknown) {
        const err = asErrorLike(error);
        const completedAt = this.now().toISOString();
        return {
          workerId,
          roleId: (identity?.id ?? profile.id) as ZavorthGovernedSubagentProfileId,
          status: 'failed' as const,
          backend: backend.id,
          startedAt,
          completedAt,
          providerName,
          modelName,
          summary: `Worker ${identity?.id ?? profile.id} failed before producing a governed answer.`,
          output: '',
          error: error instanceof Error ? err.message : String(error),
          receiptId: null,
          metadata: {
            channel: input.channel ?? null,
            mode: input.mode ?? null,
          },
        };
      }
    }));
    const completedAt = this.now().toISOString();
    const completed = workerResults.filter((entry) => entry.status === 'completed').length;
    const failed = workerResults.length - completed;
    return {
      executionMode: input.executionMode,
      backend: backend.id,
      startedAt,
      completedAt,
      workerResults,
      summary: `Live subagent workers completed=${completed}, failed=${failed}, backend=${backend.id}.`,
      output: formatWorkerOutput(input.task, workerResults),
      externalIoPerformed: backend.externalIoPerformed,
      upstreamRuntimeCodeExecuted: false,
    };
  }

  private resolveBackend(executionMode: ZavorthSubagentRuntimeExecutionMode): ZavorthLiveSubagentBackend {
    if (executionMode === 'dry-live') {
      return createDeterministicLiveSubagentBackend({ now: this.now });
    }
      return this.backend || new LlmRuntimeSubagentBackend({
        now: this.now,
        llmRuntime: this.llmRuntime,
        toolRuntime: this.toolRuntime,
        stepLedger: this.stepLedger,
      });
  }
}

export function createDeterministicLiveSubagentBackend(runtime: { now?: () => Date } = {}): ZavorthLiveSubagentBackend {
  const now = runtime.now || (() => new Date());
  return {
    id: 'dry-live-subagent-backend',
    externalIoPerformed: false,
    async runWorker(input: ZavorthLiveSubagentWorkerInput): Promise<ZavorthSubagentRuntimeWorkerResult> {
      const startedAt = now().toISOString();
      const completedAt = now().toISOString();
      const output = [
        `${input.profile.label} result`,
        `Task: ${firstLine(input.task)}`,
        `Scope: read-only, governed, concurrent worker.`,
      ].join('\n');
      return {
        workerId: input.workerId,
        roleId: (input.identity?.id ?? input.profile.id) as ZavorthGovernedSubagentProfileId,
        status: 'completed',
        backend: 'dry-live-subagent-backend',
        startedAt,
        completedAt,
        providerName: null,
        modelName: null,
        summary: `${input.profile.label} produced a deterministic governed result.`,
        output,
        error: null,
        receiptId: null,
        metadata: {
          deterministic: true,
          channel: input.channel,
          mode: input.mode,
        },
      };
    },
  };
}

class LlmRuntimeSubagentBackend implements ZavorthLiveSubagentBackend {
  public readonly id = 'zavorth-llm-runtime-subagent-backend';
  public readonly externalIoPerformed = true;
  private readonly now: () => Date;
  private readonly llmRuntime: LlmRuntimeLike;
  private readonly toolRuntime: SubagentToolRuntimeLike | null;
  private readonly stepLedger: SubagentStepLedger;

  public constructor(runtime: {
    now: () => Date;
    llmRuntime: LlmRuntimeLike;
    toolRuntime?: SubagentToolRuntimeLike | null;
    stepLedger?: SubagentStepLedger | null;
  }) {
    this.now = runtime.now;
    this.llmRuntime = runtime.llmRuntime;
    this.toolRuntime = runtime.toolRuntime || null;
    this.stepLedger = runtime.stepLedger || sharedSubagentStepLedger();
  }

  public async runWorker(input: ZavorthLiveSubagentWorkerInput): Promise<ZavorthSubagentRuntimeWorkerResult> {
    const startedAtDate = this.now();
    const startedAt = startedAtDate.toISOString();
    const startedMs = startedAtDate.getTime();
    let budget = createLiveWorkerBudget(input);
    const messages = this.buildMessages(input);
    const tools = this.selectReadOnlyTools(input);
    const toolStats = {
      requested: 0,
      approved: 0,
      denied: 0,
      executed: 0,
      policyReceiptId: null as string | null,
    };

    const stopForBudget = (
      reason: NonNullable<SubagentBudgetDecision['exceeded']>,
      decision: SubagentBudgetDecision,
      partialOutput = '',
    ): ZavorthSubagentRuntimeWorkerResult => {
      const completedAt = this.now().toISOString();
      const continuity = buildBudgetExceededContinuity({
        input,
        budget,
        decision,
        reason,
        now: this.now,
      });
      const summary = `Worker stopped: subagent budget exceeded (${reason}).`;
      return {
        workerId: input.workerId,
        roleId: (input.identity?.id ?? input.profile.id) as ZavorthGovernedSubagentProfileId,
        status: 'failed',
        backend: this.id,
        startedAt,
        completedAt,
        providerName: input.providerName || null,
        modelName: input.modelName || null,
        summary,
        output: clampText(partialOutput || summary, input.maxOutputChars),
        error: summary,
        receiptId: continuity.receipt?.receiptId || null,
        metadata: {
          channel: input.channel,
          mode: input.mode,
          budgetExceeded: reason,
          budgetOk: false,
          usedToolCalls: budget.usedToolCalls,
          elapsedMs: budget.elapsedMs,
          outputBytes: budget.outputBytes,
          maxToolCalls: budget.maxToolCalls,
          maxWallClockMs: budget.maxWallClockMs,
          maxOutputBytes: budget.maxOutputBytes,
          continuityId: continuity.ids.continuityId,
          toolCallsRequested: toolStats.requested,
          toolCallsApproved: toolStats.approved,
          toolCallsDenied: toolStats.denied,
          toolCallsExecuted: toolStats.executed,
        },
      };
    };

    budget = applySubagentBudgetUsage(budget, { elapsedMs: Math.max(0, this.now().getTime() - startedMs) });
    const preflight = evaluateSubagentBudget(budget);
    if (!preflight.ok && preflight.exceeded) {
      return stopForBudget(preflight.exceeded, preflight);
    }

    let result = await this.llmRuntime.chatDetailed(messages, tools.length > 0 ? tools : [], {
      providerName: input.providerName || undefined,
      modelName: input.modelName || undefined,
      allowFallback: true,
      telemetry: {
        runId: input.runId,
        sessionId: input.sessionId,
        surface: `subagent:${input.channel}`,
      },
      toolPolicy: {
        requestedTools: tools.map((tool) => tool.name),
        approvedToolIds: tools.map((tool) => tool.name),
        approvalGranted: false,
        exposedTools: tools.map((tool) => ({
          id: tool.name,
          risk: tool.name === 'web_search' ? 'review' : 'safe',
          requiresApproval: false,
        })),
      },
    });

    const maxRounds = Math.max(0, input.maxToolCalls || budget.maxToolCalls || 0);
    for (let round = 0; round < maxRounds; round += 1) {
      budget = applySubagentBudgetUsage(budget, { elapsedMs: Math.max(0, this.now().getTime() - startedMs) });
      const budgetDecision = evaluateSubagentBudget(budget);
      if (!budgetDecision.ok && budgetDecision.exceeded) {
        return stopForBudget(
          budgetDecision.exceeded,
          budgetDecision,
          String(result.response.content || ''),
        );
      }

      const toolCalls = result.response.toolCalls || [];
      if (toolCalls.length === 0 || !this.toolRuntime || tools.length === 0) {
        break;
      }
      if (wouldExceedToolCallBudget(budget, 1)) {
        const blocked = evaluateSubagentBudget(applySubagentBudgetUsage(budget, { toolCalls: 1 }));
        return stopForBudget(
          blocked.exceeded || 'tool_calls',
          blocked,
          String(result.response.content || ''),
        );
      }

      const knownTools = new Set(tools.map((tool) => tool.name));
      const toolMessages: ChatMessage[] = [];
      const remainingSlots = budget.maxToolCalls > 0
        ? Math.max(0, budget.maxToolCalls - budget.usedToolCalls)
        : toolCalls.length;
      for (const toolCall of toolCalls.slice(0, Math.max(1, remainingSlots || 0))) {
        if (wouldExceedToolCallBudget(budget, 1)) {
          break;
        }
        toolStats.requested += 1;
        budget = applySubagentBudgetUsage(budget, {
          toolCalls: 1,
          elapsedMs: Math.max(0, this.now().getTime() - startedMs),
        });
        const afterCall = evaluateSubagentBudget(budget);
        if (!afterCall.ok && afterCall.exceeded) {
          return stopForBudget(afterCall.exceeded, afterCall, String(result.response.content || ''));
        }

        const lineageDenial = this.evaluateDelegationLineageDenial(input, toolCall.name);
        if (lineageDenial) {
          toolStats.denied += 1;
          this.stepLedger.record(subagentStepFromArgs({
            sessionId: input.sessionId,
            toolName: toolCall.name,
            args: toolCall.arguments,
            outcome: 'denied',
          }));
          toolMessages.push({
            role: 'tool',
            toolCallId: toolCall.id,
            toolName: toolCall.name,
            content: wrapToolOutputForLlm(toolCall.name, `Denied by delegation lineage: ${lineageDenial.reason} Delegation card ${lineageDenial.approvalId} is pending operator decision.`, {
              source: 'subagent_readonly_tool_result',
              delegation_card_id: lineageDenial.approvalId,
            }),
          });
          continue;
        }

        const toolDecision = this.decideToolCall(input, toolCall.name, toolCall.arguments, knownTools);
        toolStats.policyReceiptId = toolDecision.receipt.receiptId;
        if (!toolDecision.allowed) {
          toolStats.denied += 1;
          this.stepLedger.record(subagentStepFromArgs({
            sessionId: input.sessionId,
            toolName: toolCall.name,
            args: toolCall.arguments,
            outcome: 'denied',
          }));
          toolMessages.push({
            role: 'tool',
            toolCallId: toolCall.id,
            toolName: toolCall.name,
            content: wrapToolOutputForLlm(toolCall.name, `Denied by Policy Broker: ${toolDecision.reasons.join(' ')}`, {
              source: 'subagent_readonly_tool_result',
              policy_receipt_id: toolDecision.receipt.receiptId,
            }),
          });
          continue;
        }
        toolStats.approved += 1;
        this.stepLedger.record(subagentStepFromArgs({
          sessionId: input.sessionId,
          toolName: toolCall.name,
          args: toolCall.arguments,
        }));
        let toolResult = '';
        try {
          toolResult = await this.toolRuntime.executeTool(toolCall.name, toolCall.arguments);
          toolStats.executed += 1;
        } catch (error: unknown) {
          const err = asErrorLike(error);
          logger.warn('[Zavorth Live Subagent Execution] process execution failed', error);
          toolResult = `Tool ${toolCall.name} failed: ${error instanceof Error ? err.message : String(error)}`;
        }
        const toolBytes = Buffer.byteLength(String(toolResult || ''), 'utf8');
        budget = applySubagentBudgetUsage(budget, {
          outputBytes: toolBytes,
          elapsedMs: Math.max(0, this.now().getTime() - startedMs),
        });
        const afterOutput = evaluateSubagentBudget(budget);
        if (!afterOutput.ok && afterOutput.exceeded) {
          return stopForBudget(afterOutput.exceeded, afterOutput, String(result.response.content || ''));
        }
        toolMessages.push({
          role: 'tool',
          toolCallId: toolCall.id,
          toolName: toolCall.name,
          content: wrapToolOutputForLlm(toolCall.name, clampText(toolResult, 6000), {
            source: 'subagent_readonly_tool_result',
            policy_receipt_id: toolDecision.receipt.receiptId,
          }),
        });
      }
      if (toolMessages.length === 0) {
        break;
      }
      messages.push({
        role: 'assistant',
        content: result.response.content || '',
        toolCalls: result.response.toolCalls,
      });
      messages.push(...toolMessages);
      result = await this.llmRuntime.chatDetailed(messages, tools.length > 0 ? tools : [], {
        providerName: input.providerName || undefined,
        modelName: input.modelName || undefined,
        allowFallback: true,
        telemetry: {
          runId: input.runId,
          sessionId: input.sessionId,
          surface: `subagent:${input.channel}`,
        },
        toolPolicy: {
          requestedTools: tools.map((tool) => tool.name),
          approvedToolIds: tools.map((tool) => tool.name),
          approvalGranted: false,
          exposedTools: tools.map((tool) => ({
            id: tool.name,
            risk: tool.name === 'web_search' ? 'review' : 'safe',
            requiresApproval: false,
          })),
        },
      });
      if (budget.maxToolCalls > 0 && budget.usedToolCalls >= budget.maxToolCalls) {
        break;
      }
    }

    budget = applySubagentBudgetUsage(budget, {
      elapsedMs: Math.max(0, this.now().getTime() - startedMs),
      outputBytes: Buffer.byteLength(String(result.response.content || ''), 'utf8'),
    });
    const finalDecision = evaluateSubagentBudget(budget);
    if (!finalDecision.ok && finalDecision.exceeded) {
      return stopForBudget(finalDecision.exceeded, finalDecision, String(result.response.content || ''));
    }

    const completedAt = this.now().toISOString();
    const output = clampText(
      appendToolUseSummary(String(result.response.content || '').trim() || 'Worker completed with an empty provider response.', toolStats),
      input.maxOutputChars,
    );
    return {
      workerId: input.workerId,
      roleId: (input.identity?.id ?? input.profile.id) as ZavorthGovernedSubagentProfileId,
      status: 'completed',
      backend: this.id,
      startedAt,
      completedAt,
      providerName: result.providerName,
      modelName: result.modelName || null,
      summary: summarizeLlmResult(input.profile.label, output, result),
      output,
      error: null,
      receiptId: toolStats.policyReceiptId,
      metadata: {
        channel: input.channel,
        mode: input.mode,
        fallbackUsed: result.route.fallbackUsed,
        attempts: result.route.attempts.length,
        readOnlyToolsExposed: tools.length,
        toolCallsRequested: toolStats.requested,
        toolCallsApproved: toolStats.approved,
        toolCallsDenied: toolStats.denied,
        toolCallsExecuted: toolStats.executed,
        budgetOk: true,
        usedToolCalls: budget.usedToolCalls,
        elapsedMs: budget.elapsedMs,
        outputBytes: budget.outputBytes,
      },
    };
  }

  private buildMessages(input: ZavorthLiveSubagentWorkerInput): ChatMessage[] {
    const label = input.identity?.label ?? input.profile.label;
    const objective = input.identity?.objective ?? input.profile.objective;
    const system = [
      'You e um subagente vivo do Zavorth, executado pelo runtime LLM governado.',
      `Papel: ${label}. Objetivo: ${objective}.`,
      'Respond only within read-only scope: analyze, research, read allowed files, list allowed directories, synthesize, and recommend.',
      'Read-only tools may be available. Use them when helpful, but never request writes, shell, desktop automation, external sending, or secrets.',
      'If the task requires writing, sensitive network, external sending, or a tool outside the read-only allowlist, state which approval/policy is required.',
      buildUntrustedContentFirewallInstruction(),
      'Output format: Findings, Risks, Recommended next step.',
    ].join('\n');
    const user = [
      `Channel: ${input.channel}. Modo: ${input.mode}.`,
      `task do subagente: ${input.task}`,
    ].join('\n');
    return [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];
  }

  private selectReadOnlyTools(input: ZavorthLiveSubagentWorkerInput): ToolDefinition[] {
    if (!this.toolRuntime) {
      return [];
    }
    const task = stripAccents(input.task.toLowerCase());
    const definitions =
      typeof this.toolRuntime.getDeferredCompactToolDefinitions === 'function'
        ? this.toolRuntime.getDeferredCompactToolDefinitions()
        : this.toolRuntime.getToolDefinitions();
    const allowedNames = new Set(SUBAGENT_READ_ONLY_TOOL_NAMES);
    return definitions
      .filter((tool) => allowedNames.has(tool.name))
      .filter((tool) => {
        if (tool.name === 'web_search') {
          return /\b(web|internet|noticia|noticias|news|source|fontes|link|links|pesquis|busc|research|current|current)\b/.test(task);
        }
        return true;
      })
      .slice(0, 6);
  }

  /**
   * Real delegation lineage for one live subagent run: the root main agent
   * holds the full mandate, nested parents inherit the read-only surface
   * unchanged, and the worker holds the attenuated read-only subset. A tool
   * call outside that subset never executes; instead of a dry veto it emits a
   * delegation-of-mandate card on the approval spine and denies the call
   * with the card reference (fail-closed, operator-resolvable).
   */
  private evaluateDelegationLineageDenial(
    input: ZavorthLiveSubagentWorkerInput,
    toolName: string,
  ): { reason: string; approvalId: string } | null {
    const lineage: ApprovalPostureAgentLineage = [
      {
        agentId: input.parentRunId || 'subagent-runtime-root',
        attenuatedCapabilities: input.parentRunId ? SUBAGENT_READ_ONLY_TOOL_NAMES : ['*'],
      },
      {
        agentId: input.runId,
        attenuatedCapabilities: SUBAGENT_READ_ONLY_TOOL_NAMES,
      },
    ];
    const evaluation = evaluateDelegationLineage({ lineage, capability: toolName });
    if (evaluation.withinScope || !evaluation.card) {
      return null;
    }
    const card = evaluation.card;
    const registration = getUnifiedApprovalHarness().registerDelegationMandateCard({
      childAgentId: card.childAgentId,
      parentAgentId: card.parentAgentId,
      requestedCapability: card.requestedCapability,
      reason: evaluation.reason,
      sessionId: input.sessionId,
    });
    return { reason: evaluation.reason, approvalId: registration.approvalId };
  }

  private decideToolCall(
    input: ZavorthLiveSubagentWorkerInput,
    toolName: string,
    args: unknown,
    knownTools: Set<string>,
  ): SecurityPolicyBrokerDecision {
    const risk = classifyToolCallRisk(toolName, args, knownTools);
    return decideSecurityPolicy({
      surface: risk.surface,
      operation: 'subagent-readonly-tool-call',
      target: `${toolName}:${firstLine(JSON.stringify(args || {}))}`,
      sourceTrust: 'trusted',
      risk: risk.blocked ? 'forbidden' : risk.requiresApproval ? 'review' : 'safe',
      blocked: risk.blocked,
      userConfirmationRequired: risk.requiresApproval,
      reasons: [
        'Subagent tool call evaluated by central Policy Broker.',
        ...risk.reasons,
      ],
      metadata: {
        runId: input.runId,
        sessionId: input.sessionId,
        workerId: input.workerId,
        roleId: input.identity?.id ?? input.profile.id,
        toolName,
      },
    }, { now: this.now });
  }
}

type ToolCallRisk = {
  surface: 'workspace' | 'web-fetch' | 'provider' | 'desktop-automation' | 'skill';
  blocked: boolean;
  requiresApproval: boolean;
  reasons: string[];
};

function classifyToolCallRisk(toolName: string, args: unknown, knownTools: Set<string>): ToolCallRisk {
  const normalized = String(toolName || '').trim();
  const serializedArgs = stripAccents(JSON.stringify(args || {}).toLowerCase());
  if (!knownTools.has(normalized)) {
    return {
      surface: 'skill',
      blocked: true,
      requiresApproval: false,
      reasons: [`tool-not-exposed-to-subagent:${normalized || 'unknown'}`],
    };
  }
  if (['read_file', 'workspace.read', 'list_directory', 'workspace.list'].includes(normalized)) {
    if (/\b(\.env|id_rsa|private[_-]?key|secret|token|credential|credential|senha|password|\.ssh)\b/.test(serializedArgs)) {
      return {
        surface: 'workspace',
        blocked: true,
        requiresApproval: false,
        reasons: ['secret-like-path-blocked-for-subagent-tool'],
      };
    }
    return {
      surface: 'workspace',
      blocked: false,
      requiresApproval: false,
      reasons: ['workspace-readonly-tool-allowed'],
    };
  }
  if (normalized === 'web_search') {
    if (/\b(localhost|127\.0\.0\.1|169\.254|0\.0\.0\.0|metadata|internal api|webhook|file:\/\/|ftp:\/\/)\b/.test(serializedArgs)) {
      return {
        surface: 'web-fetch',
        blocked: true,
        requiresApproval: false,
        reasons: ['sensitive-network-target-blocked-for-subagent-tool'],
      };
    }
    return {
      surface: 'web-fetch',
      blocked: false,
      requiresApproval: false,
      reasons: ['public-web-search-readonly-tool-allowed'],
    };
  }
  if (normalized === 'get_datetime') {
    return {
      surface: 'provider',
      blocked: false,
      requiresApproval: false,
      reasons: ['datetime-readonly-tool-allowed'],
    };
  }
  return {
    surface: 'skill',
    blocked: true,
    requiresApproval: false,
    reasons: [`mutating-or-unknown-tool-blocked:${normalized}`],
  };
}

function appendToolUseSummary(output: string, stats: {
  requested: number;
  approved: number;
  denied: number;
  executed: number;
}): string {
  if (stats.requested === 0) {
    return output;
  }
  return [
    output,
    '',
    `Tool policy: requested=${stats.requested}, approved=${stats.approved}, executed=${stats.executed}, denied=${stats.denied}.`,
  ].join('\n');
}

function summarizeLlmResult(label: string, output: string, result: LlmRuntimeResult): string {
  const provider = [result.providerName, result.modelName].filter(Boolean).join('/') || result.providerName;
  return `${label} respondeu via ${provider}: ${firstLine(output)}`;
}

function formatWorkerOutput(task: string, results: ZavorthSubagentRuntimeWorkerResult[]): string {
  const lines = [
    'Live governed subagent result.',
    `Task: ${firstLine(task)}`,
    '',
    'Workers:',
  ];
  for (const result of results) {
    lines.push(`- ${result.roleId}: ${result.status} via ${result.backend}`);
    if (result.output) {
      lines.push(indent(clampText(result.output, 1800)));
    }
    if (result.error) {
      lines.push(indent(`Error: ${result.error}`));
    }
  }
  return lines.join('\n');
}

function indent(value: string): string {
  return value.split(/\r?\n/).map((line) => `  ${line}`).join('\n');
}

function clampText(value: string, maxChars: number): string {
  const limit = Math.max(120, maxChars || 4000);
  const text = String(value || '').trim();
  return text.length <= limit ? text : `${text.slice(0, limit - 20).trim()}\n[truncated]`;
}

function firstLine(value: string): string {
  return String(value || '').split(/\r?\n/)[0]?.trim().slice(0, 220) || 'n/d';
}

function stripAccents(value: string): string {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function createLiveWorkerBudget(input: ZavorthLiveSubagentWorkerInput): SubagentBudget {
  const profileBudget = input.profile.budget;
  return createSubagentBudget({
    maxToolCalls: Math.max(
      0,
      Number(input.maxToolCalls || profileBudget?.maxToolCalls || 0),
    ),
    maxWallClockMs: Math.max(
      0,
      Number(input.maxWallClockMs ?? profileBudget?.maxWallClockMs ?? 0),
    ),
    maxOutputBytes: Math.max(
      0,
      Number(
        input.maxOutputBytes
        ?? profileBudget?.maxOutputBytes
        ?? (input.maxOutputChars > 0 ? input.maxOutputChars : 0),
      ),
    ),
    metadata: {
      source: 'ZavorthLiveSubagentExecutionService',
      workerId: input.workerId,
      roleId: input.identity?.id ?? input.profile.id,
      runId: input.runId,
    },
  });
}

function buildBudgetExceededContinuity(input: {
  input: ZavorthLiveSubagentWorkerInput;
  budget: SubagentBudget;
  decision: SubagentBudgetDecision;
  reason: NonNullable<SubagentBudgetDecision['exceeded']>;
  now: () => Date;
}): OperatorContinuityEnvelope {
  const kernel = new OperatorContinuityKernel({ now: input.now });
  let envelope = kernel.begin({
    correlation: {
      runId: input.input.runId,
      sessionId: input.input.sessionId,
      toolCallId: input.input.workerId,
    },
  });
  envelope = kernel.recordRequest(envelope, {
    surface: 'tool-executor',
    operation: 'subagent.live.budget.enforce',
    target: input.input.profile.id,
    actorId: input.input.actorId,
    sourceSurface: `subagent:${input.input.channel}`,
    metadata: {
      workerId: input.input.workerId,
      reason: input.reason,
      usedToolCalls: input.budget.usedToolCalls,
      elapsedMs: input.budget.elapsedMs,
      outputBytes: input.budget.outputBytes,
    },
  });
  envelope = kernel.attachDecision(envelope, {
    source: 'effect-boundary',
    action: 'deny',
    allowed: false,
    rule: `subagent-budget:exceeded:${input.reason}`,
    reasons: [
      `Live subagent budget exceeded: ${input.reason}.`,
      `usedToolCalls=${input.budget.usedToolCalls}/${input.budget.maxToolCalls}`,
      `elapsedMs=${input.budget.elapsedMs}/${input.budget.maxWallClockMs}`,
      `outputBytes=${input.budget.outputBytes}/${input.budget.maxOutputBytes}`,
    ],
    risk: 'review',
  });
  envelope = kernel.attachResult(envelope, resultFromToolOutcome({
    ok: false,
    status: 'blocked',
    summary: `Subagent stopped because budget exceeded ${input.reason}.`,
    data: {
      exceeded: input.reason,
      budgetDecision: {
        ok: input.decision.ok,
        exceeded: input.decision.exceeded,
        remainingToolCalls: input.decision.remainingToolCalls,
        remainingWallClockMs: input.decision.remainingWallClockMs,
        remainingOutputBytes: input.decision.remainingOutputBytes,
      },
    },
  }));
  return kernel.finalizeReceipt(envelope);
}

function stableId(...parts: string[]): string {
  return crypto.createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16);
}
