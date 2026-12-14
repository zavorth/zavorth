import { AgentRunToolCallRepair, ACTIVATE_CAPABILITIES_TOOL_NAME, COMPACT_TOOL_CATALOG_NAME, TOOL_PLANNER_NAME, type ToolCallRepair, type ToolCatalogState } from './AgentRunToolCallRepair.js';
import { getSharedComposedCapabilitySearchAdapter } from '../../../../ecosystem/infrastructure/retrieval/SharedComposedCapabilitySearchAdapter.js';
import { AgentRunToolResolver, MAX_EXPOSED_NATIVE_TOOLS } from './AgentRunToolResolver.js';
import { AgentRunSpeculativeExecutor } from './AgentRunSpeculativeExecutor.js';
import { DecisionCausalityService } from '../../../../memory/application/DecisionCausalityService.js';
import type { ChatMessage, ToolCall, ToolDefinition, ILlmProvider } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { ContextCompactionService } from '../../../../../application/services/ContextCompactionService.js';
import type { LlmRunOptions, LlmRuntimeResult } from '../../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { UniversalAgentEvent, UniversalAgentExecutionAuthority, UniversalAgentRun, UniversalAgentRequest } from '../UniversalAgentRuntimeTypes.js';
import { revalidateAgentRunExecutionAuthority } from './AgentRunExecutionAuthority.js';
import type { UniversalAgentLlmRuntime } from './AgentRunLlmRuntimeExecutor.js';
import type { UniversalAgentToolRuntime } from './AgentRunEchoHandsExecutor.js';
import type { CreateZavorthMutationPlanInput } from '../../../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import { ZavorthMutationPlaneService } from '../../../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import type { ZavorthMutationPlan } from '../../../../../contracts/runtime/ZavorthMutationPlaneContract.js';
import {
  containsExternalUntrustedContentMarker,
  containsTier2ExternalUntrustedMarker,
  containsUntrustedContentMarker,
  withUntrustedInputMetadata,
} from '../../../../../domain/security/UntrustedContent.js';
import { isSafeObservationTool } from '../../../../ecosystem/tools/governance/SafeObservationTools.js';
import { mapToolCallToEffectDecision, type ToolEffectMapping } from '../../../../ecosystem/tools/governance/ToolEffectMapper.js';
import { ToolEffectRegistry } from '../../../../ecosystem/tools/governance/ToolEffectRegistry.js';
import type { RuntimePolicyBundle } from '../../../../../contracts/core/ProfileManifestContract.js';
import { ProfileEnforcementReceiptService } from '../../../../governance/infrastructure/policy/ProfileEnforcementReceiptService.js';
import { buildEffectRehearsalEnvelope } from '../../../../../shared/runtime/rehearsal/EffectRehearsalEnvelope.js';
import type { AgentRunLlmRequestBuilder } from './AgentRunLlmRequestBuilder.js';
import {
  buildSpeculativeAutonomyReceipt,
  ZavorthSpeculativeAutonomyService,
  type PrepareZavorthSpeculativeAutonomyInput,
  type ZavorthSpeculativeAutonomyResult,
} from '../../../../../domain/execution/autonomy/ZavorthSpeculativeAutonomyService.js';
import { Type2SpeculativeReflectionService } from '../../../../../domain/execution/autonomy/Type2SpeculativeReflectionService.js';
import { truncateAndSpillToolOutput } from '../../tools/ToolOutputSpillService.js';

/** Doubles a declared budget, and gives an undeclared one a concrete floor. Capped, so one continuation can never become an unbounded spend. */
const CONTINUATION_BUDGET_CEILING = 16_384;
const CONTINUATION_BUDGET_FLOOR = 4_096;

export function escalateContinuationBudget(current: number | undefined): number {
  if (typeof current !== 'number' || !Number.isFinite(current) || current <= 0) {
    return CONTINUATION_BUDGET_FLOOR;
  }
  return Math.min(CONTINUATION_BUDGET_CEILING, current * 2);
}

import {
  resolveCanvasSessionServiceForRuntime,
  syncSpeculativeAutonomyToCanvas,
  type CanvasSpeculativeAutonomySyncService,
  type CanvasSpeculativeAutonomySyncSnapshot,
} from '../../../../surface/application/CanvasRuntimeSyncService.js';
import { ZavorthTerminalBackendsService } from '../../../../../../src/domain/surface/infrastructure/terminal/ZavorthTerminalBackendsService.js';
import { buildStructuredToolFailurePlan } from './StructuredToolFailurePlan.js';
import {
  clampText,
  delay,
  estimateMessagesChars,
  isTransientToolError,
  matchesAnyAlias,
  normalizeText,
  normalizeToolArguments,
  normalizeToolKey,
  numberFromUnknown,
  recordOrNull,
  similarityScore,
  summarizeToolDefinition,
  truthy,
  uniqueToolDefinitions,
} from './AgentRunNativeToolLoopUtils.js';
import { planTurnTokenEconomy } from './TurnTokenEconomy.js';
import { resolveAgentJudgmentOps } from '../../../application/agent-judgment-ports/AgentJudgmentResolver.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';
import { logger } from '../../../../../logger.js';
import {
  OperatorContinuityKernel,
  decisionFromEffectBoundary,
  resultFromToolOutcome,
} from '../../../../../shared/runtime/operator/OperatorContinuityEnvelope.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../../../domain/security/AgentToolSecurityCatalog.js';
import {
  applyDynamicSchemaOverrides,
  isToolAvailable,
} from '../../../../../application/services/ToolAvailabilityService.js';
import { filterToolsByPolicy } from '../../../../governance/infrastructure/policy/ToolPolicyPipeline.js';
import { withLlmAbortSource } from './LlmAbortSource.js';
import { matchesIntentTools, resolveIntentToolNames } from '../../../../../shared/runtime/agent/tools/IntentDrivenExposure.js';
import {
  buildDeferredToolEffectMessage,
  buildMutationPlanMetadata,
  buildProviderNativeFallbackToolCalls,
  buildToolEffectBoundaryMetadata,
  buildToolEvent,
  buildToolMessage,
  enrichNativeToolArgs,
  extractCommandsFromToolArgs,
  extractWorkspaceWritesFromToolArgs,
  resolveMutationDomain,
  resolveSpeculativeSandboxIsolation,
  resolveTerminalBackend,
  resolveToolAliases,
} from './AgentRunNativeToolLoopHelpers.js';
import { ZavorthUniversalToolCallingAdapterService } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/ZavorthUniversalToolCallingAdapterService.js';
import { ZavorthTokenEconomyPipeline } from '../../../../../application/tokens/ZavorthTokenEconomyPipeline.js';
import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import { EmbeddedLspManager } from '../../../../../domain/providers/lsp/EmbeddedLspManager.js';
import type { LspDiagnostic } from '../../../../../domain/providers/lsp/LspDiagnosticsContract.js';

export type NativeToolLoopStats = {
  requested: number;
  executed: number;
  nativeExecuted: number;
  denied: number;
  failed: number;
  rounds: number;
  maxRounds: number;
  safeObservations: number;
  effectBoundaryDenied: number;
  sideEffectsDeferred: number;
  repairedToolCalls: number;
  unknownToolCalls: number;
  catalogSearches: number;
  catalogMaterializedTools: number;
  planningCalls: number;
  compactions: number;
  truncatedToolMessages: number;
  retriedToolCalls: number;
  successfulRetries: number;
  stopReasonRecoveries: number;
  emulatedExtracted: number;
  emulatedExecuted: number;
  emulatedDropped: number;
  emulatedNameRepaired: number;
  emulatedUnparsedArguments: number;
  emulatedReflectionNudges: number;
};

/** Provider-reported token usage summed across every model call of the turn. */
export type ModelUsageTotals = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  /** Model calls the loop observed (initial call included). */
  calls: number;
  /** Calls for which the provider actually reported usage. */
  reportedCalls: number;
};

/**
 * Extracts provider-reported usage from one model call. Providers report it
 * as `response.tokens {input, output}`; some paths still carry it under
 * `metadata.usage` with OpenAI-style field names. Returns zeros when the
 * provider reported nothing — never estimates.
 */
export function extractCallUsage(result: LlmRuntimeResult): { inputTokens: number; outputTokens: number; cacheReadTokens: number } {
  const responseTokens = (result.response as { tokens?: { input?: number; output?: number; cacheRead?: number } } | undefined)?.tokens;
  const meta = result.metadata && typeof result.metadata === 'object' ? result.metadata : {};
  const metaUsage = meta.usage && typeof meta.usage === 'object' ? meta.usage as Record<string, unknown> : null;
  const num = (value: unknown): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  const inputTokens = num(responseTokens?.input ?? metaUsage?.input_tokens ?? metaUsage?.prompt_tokens ?? metaUsage?.inputTokens ?? metaUsage?.input);
  const outputTokens = num(responseTokens?.output ?? metaUsage?.output_tokens ?? metaUsage?.completion_tokens ?? metaUsage?.outputTokens ?? metaUsage?.output);
  const cacheReadTokens = num(responseTokens?.cacheRead ?? metaUsage?.cacheRead ?? metaUsage?.cache_read_input_tokens);
  return { inputTokens, outputTokens, cacheReadTokens };
}

/** How a single tool call inside a native tool-loop round ended. */
export type AgentRoundToolOutcome =
  | 'executed'
  | 'denied'
  | 'failed'
  | 'deferred'
  | 'unknown_tool'
  | 'catalog'
  | 'planning';

export type AgentRoundReceiptCall = {
  toolCallId: string;
  name: string;
  status: AgentRoundToolOutcome;
  repaired: boolean;
  durationMs?: number;
};

/** One receipt per governed tool-loop round: calls, outcomes and provenance. */
export type AgentRoundReceipt = {
  round: number;
  source: 'declared' | 'provider_native_fallback' | 'emulated';
  startedAt: string;
  endedAt: string;
  durationMs: number;
  calls: AgentRoundReceiptCall[];
};

/** Normalized end-of-turn state for the official agent loop. */
export type AgentTurnState = {
  contractVersion: 'agent-turn-state/v1';
  rounds: number;
  maxRounds: number;
  requested: number;
  executed: number;
  nativeExecuted: number;
  emulatedExecuted: number;
  emulatedExtracted: number;
  denied: number;
  failed: number;
  repairedToolCalls: number;
  retriedToolCalls: number;
  successfulRetries: number;
  compactions: number;
  truncatedToolMessages: number;
  stopReasonRecoveries: number;
  safeObservations: number;
  effectBoundaryDenied: number;
  sideEffectsDeferred: number;
  approvalDeferred: boolean;
  aborted: boolean;
};

export type NativeToolLoopResult = {
  result: LlmRuntimeResult;
  evidenceTexts: string[];
  toolReceiptCount: number;
  stats: NativeToolLoopStats;
  modelUsage: ModelUsageTotals;
  roundReceipts: AgentRoundReceipt[];
  turnState: AgentTurnState;
  events: Array<
    Omit<UniversalAgentEvent, 'runId' | 'createdAt' | 'id'> & Partial<Pick<UniversalAgentEvent, 'id' | 'createdAt'>>
  >;
};

type Runtime = {
  llmRuntime: UniversalAgentLlmRuntime | null;
  toolRuntime: UniversalAgentToolRuntime | null;
  requestBuilder: AgentRunLlmRequestBuilder;
  mutationPlaneService?: Pick<ZavorthMutationPlaneService, 'createPlan'> | null;
  speculativeAutonomyService?: Pick<ZavorthSpeculativeAutonomyService, 'prepare' | 'reflectIrreversibleAction'> | null;
  causalityService?: Pick<DecisionCausalityService, 'recordDecision'> | null;
  canvasSessionService?: CanvasSpeculativeAutonomySyncService | null;
  terminalBackendsService?: Pick<ZavorthTerminalBackendsService, 'execute'> | null;
  continuityKernel?: OperatorContinuityKernel;
  emulationAdapter?: ZavorthUniversalToolCallingAdapterService | null;
};

const MAX_NATIVE_TOOL_ROUNDS = 5;
const HARD_NATIVE_TOOL_ROUNDS = 12;
const MAX_NATIVE_TOOL_CALLS_PER_ROUND = 8;

const MAX_CATALOG_MATERIALIZED_TOOLS = 4;



const TOOL_EFFECT_REGISTRY = new ToolEffectRegistry();











/** Bounded corrective note listing emulated calls discarded by name grounding. */
function buildEmulatedDropFeedback(
  droppedCandidates: readonly { name: string; snippet: string }[],
  droppedCount: number,
): string {
  const detailLines = droppedCandidates.length > 0
    ? droppedCandidates.slice(0, 3).map((candidate) => `- "${candidate.name}" (raw call: ${candidate.snippet})`)
    : ['- (rejected call details were not preserved)'];
  return [
    `Some tool calls could not be executed because their tool name is not among the offered tools (${droppedCount} rejected):`,
    ...detailLines,
    'Re-emit only the calls you still need, using an exact offered tool name.',
  ].join('\n');
}

type ExecuteToolAttemptResult = {
  output: string;
  attempts: number;
};

export class AgentRunNativeToolLoopService {
  private readonly llmRuntime: UniversalAgentLlmRuntime | null;
  private readonly toolRuntime: UniversalAgentToolRuntime | null;
  private readonly requestBuilder: AgentRunLlmRequestBuilder;
  private readonly mutationPlane: Pick<ZavorthMutationPlaneService, 'createPlan'> | null;
  private readonly speculativeAutonomy: Pick<ZavorthSpeculativeAutonomyService, 'prepare' | 'reflectIrreversibleAction'> | null;
  private readonly causality: Pick<DecisionCausalityService, 'recordDecision'> | null;
  private readonly canvasSessions: CanvasSpeculativeAutonomySyncService | null;
  private readonly terminalBackends: Pick<ZavorthTerminalBackendsService, 'execute'> | null;
  private readonly continuityKernel: OperatorContinuityKernel;
  private readonly profileReceipts = new ProfileEnforcementReceiptService();
  private readonly toolCatalogByRun = new Map<string, ToolCatalogState>();
  private readonly compactionService = new ContextCompactionService();
  private readonly emulationAdapter: ZavorthUniversalToolCallingAdapterService | null;
  private readonly tokenEconomyPipeline: ZavorthTokenEconomyPipeline;
  private readonly toolCallRepair: AgentRunToolCallRepair;
  private readonly toolResolver: AgentRunToolResolver;
  private readonly speculativeExecutor: AgentRunSpeculativeExecutor;

  constructor(runtime: Runtime) {
    this.llmRuntime = runtime.llmRuntime;
    this.toolRuntime = runtime.toolRuntime;
    this.requestBuilder = runtime.requestBuilder;
    this.mutationPlane =
      runtime.mutationPlaneService === null ? null : runtime.mutationPlaneService || new ZavorthMutationPlaneService();
    this.speculativeAutonomy =
      runtime.speculativeAutonomyService === null
        ? null
        : runtime.speculativeAutonomyService || new ZavorthSpeculativeAutonomyService();
    this.causality =
      runtime.causalityService === null
        ? null
        : runtime.causalityService || new DecisionCausalityService();
    this.canvasSessions =
      runtime.canvasSessionService === null
        ? null
        : runtime.canvasSessionService || resolveCanvasSessionServiceForRuntime();
    this.terminalBackends =
      runtime.terminalBackendsService === null
        ? null
        : runtime.terminalBackendsService || new ZavorthTerminalBackendsService();
    this.continuityKernel = runtime.continuityKernel || new OperatorContinuityKernel();
    this.tokenEconomyPipeline = new ZavorthTokenEconomyPipeline({
      compactionService: this.compactionService,
    });
    this.emulationAdapter = runtime.emulationAdapter === null
      ? null
      : runtime.emulationAdapter || new ZavorthUniversalToolCallingAdapterService();
    this.toolCallRepair = new AgentRunToolCallRepair(this.toolCatalogByRun, {
      capabilitySearchPort: getSharedComposedCapabilitySearchAdapter().forSource('tool-repair'),
    });
    this.toolResolver = new AgentRunToolResolver({
      toolRuntime: this.toolRuntime,
      requestBuilder: this.requestBuilder,
      toolEffectRegistry: TOOL_EFFECT_REGISTRY,
      toolCatalogByRun: this.toolCatalogByRun,
    });
    this.speculativeExecutor = new AgentRunSpeculativeExecutor({
      mutationPlane: this.mutationPlane,
      speculativeAutonomy: this.speculativeAutonomy,
      causality: this.causality,
      canvasSessions: this.canvasSessions,
      terminalBackends: this.terminalBackends,
      continuityKernel: this.continuityKernel,
      toolRuntime: this.toolRuntime,
    });
  }
  public maxRounds(): number {
    return MAX_NATIVE_TOOL_ROUNDS;
  }
  public maxRoundsFor(run: UniversalAgentRun, request?: UniversalAgentRequest): number {
    const profileLimit = this.toolResolver.resolveRuntimePolicyBundle(run)?.maxToolRounds;
    const requestedLimit =
      numberFromUnknown(request?.metadata?.nativeToolMaxRounds) ||
      numberFromUnknown(run.metadata.nativeToolMaxRounds) ||
      numberFromUnknown(process.env.ZAVORTH_NATIVE_TOOL_MAX_ROUNDS);
    const raw = profileLimit || requestedLimit || this.inferAdaptiveRoundBudget(run, request);
    const max = Math.max(MAX_NATIVE_TOOL_ROUNDS, raw || MAX_NATIVE_TOOL_ROUNDS);
    return Math.min(HARD_NATIVE_TOOL_ROUNDS, max);
  }
  public resolveNativeTools(run: UniversalAgentRun, request: UniversalAgentRequest): ToolDefinition[] {
    return this.toolResolver.resolveNativeTools(run, request);
  }

  public async run(input: {
    messages: ChatMessage[];
    initialResult: LlmRuntimeResult;
    tools: ToolDefinition[];
    /**
     * Provider-facing tool payload when it differs from the executable set
     * (the turn token economy may compact or drop schemas). Execution,
     * grounding and policy always use `tools`; only the model payload uses
     * this. Defaults to `tools`.
     */
    providerTools?: ToolDefinition[];
    options: LlmRunOptions;
    run: UniversalAgentRun;
    request?: UniversalAgentRequest;
    authority?: UniversalAgentExecutionAuthority | null;
  }): Promise<NativeToolLoopResult> {
    const stats: NativeToolLoopStats = {
      requested: 0,
      executed: 0,
      nativeExecuted: 0,
      denied: 0,
      failed: 0,
      rounds: 0,
      maxRounds: this.maxRoundsFor(input.run, input.request),
      safeObservations: 0,
      effectBoundaryDenied: 0,
      sideEffectsDeferred: 0,
      repairedToolCalls: 0,
      unknownToolCalls: 0,
      catalogSearches: 0,
      catalogMaterializedTools: 0,
      planningCalls: 0,
      compactions: 0,
      truncatedToolMessages: 0,
      retriedToolCalls: 0,
      successfulRetries: 0,
      stopReasonRecoveries: 0,
      emulatedExtracted: 0,
      emulatedExecuted: 0,
      emulatedDropped: 0,
      emulatedNameRepaired: 0,
      emulatedUnparsedArguments: 0,
      emulatedReflectionNudges: 0,
    };
    const evidenceTexts: string[] = [];
    const effectRegistry = new ToolEffectRegistry({ toolDefinitions: input.tools });
    const events: NativeToolLoopResult['events'] = [];
    const roundReceipts: AgentRoundReceipt[] = [];
    let result = input.initialResult;
    const modelUsage: ModelUsageTotals = {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      calls: 0,
      reportedCalls: 0,
    };
    const addCallUsage = (callResult: LlmRuntimeResult): void => {
      const usage = extractCallUsage(callResult);
      modelUsage.calls += 1;
      modelUsage.inputTokens += usage.inputTokens;
      modelUsage.outputTokens += usage.outputTokens;
      modelUsage.cacheReadTokens += usage.cacheReadTokens;
      if (usage.inputTokens > 0 || usage.outputTokens > 0) {
        modelUsage.reportedCalls += 1;
      }
    };
    addCallUsage(result);

    if (!this.llmRuntime || !this.toolRuntime || input.tools.length === 0) {
      return {
        result,
        evidenceTexts,
        toolReceiptCount: 0,
        stats,
        modelUsage,
        roundReceipts,
        turnState: this.buildTurnState(stats, input.options.signal?.aborted === true),
        events,
      };
    }

    let knownToolNames = new Set(input.tools.map((tool) => tool.name));
    let stopReasonRecoveryUsed = false;
    let emulatedReflectionUsed = false;

    try {
      for (let round = 0; round < stats.maxRounds; round += 1) {
        const roundStartedAt = Date.now();
        const roundCalls: AgentRoundReceiptCall[] = [];
        if (input.options.signal?.aborted) {
          break;
        }
        const recovery = await this.recoverStopReasonIfNeeded({
          input,
          result,
          stopReasonRecoveryUsed,
        });
        if (recovery.recovered) {
          result = recovery.result;
          addCallUsage(result);
          stopReasonRecoveryUsed = true;
          stats.stopReasonRecoveries += 1;
          events.push(
            buildToolEvent(
              input.run,
              'llm.stop_reason_recovery',
              'Continuation requested after an incomplete provider stop reason.',
              'done',
              {
                reason: 'stop-reason-recovery',
                finishReason: recovery.previousFinishReason,
              },
            ),
          );
        }
        const declaredToolCalls = result.response.toolCalls || [];
        const fallbackToolCalls =
          declaredToolCalls.length === 0
            ? buildProviderNativeFallbackToolCalls({
                result,
                run: input.run,
                request: input.request,
                knownToolNames,
              })
            : [];
        let emulatedToolCalls: ToolCall[] = [];
        let emulatedCleanContent = result.response.content || '';
        let emulatedDropFeedback: string | null = null;
        if (declaredToolCalls.length === 0 && fallbackToolCalls.length === 0 && this.emulationAdapter) {
          const parsed = this.emulationAdapter.extractToolInvocations(result.response.content || '', {
            offeredTools: [...knownToolNames],
            offeredToolSchemas: new Map(input.tools.map((tool) => [tool.name.toLowerCase(), tool.parameters])),
          });
          const droppedCandidates = parsed.droppedCandidates || [];
          const droppedCount = Math.max(parsed.droppedByGrounding || 0, droppedCandidates.length);
          if (droppedCount > 0) {
            stats.emulatedDropped += droppedCount;
            emulatedDropFeedback = buildEmulatedDropFeedback(droppedCandidates, droppedCount);
            events.push(
              buildToolEvent(
                input.run,
                'llm.emulated_tool_calls_dropped',
                `Discarded ${droppedCount} emulated tool call(s) whose names are not among the offered tools.`,
                'done',
                {
                  reason: 'emulated-tool-name-grounding',
                  droppedByGrounding: droppedCount,
                  toolNames: droppedCandidates.slice(0, 3).map((candidate) => candidate.name),
                },
              ),
            );
          }
          if (parsed.hasToolCalls) {
            emulatedToolCalls = parsed.toolCalls.map((invocation) => ({
              id: invocation.id,
              name: invocation.name,
              arguments: invocation.parameters,
            }));
            emulatedCleanContent = typeof parsed.cleanConversationalText === 'string'
              ? parsed.cleanConversationalText
              : emulatedCleanContent;
            stats.emulatedExtracted += emulatedToolCalls.length;
            for (const receipt of parsed.receipts) {
              if (receipt.nameRepaired) stats.emulatedNameRepaired += 1;
              if (receipt.argumentsUnparsed) stats.emulatedUnparsedArguments += 1;
            }
            events.push(
              buildToolEvent(
                input.run,
                'llm.emulated_tool_extraction',
                `Extracted ${emulatedToolCalls.length} emulated tool invocation(s) from model text output.`,
                'done',
                {
                  reason: 'emulated-tool-calling',
                  toolNames: emulatedToolCalls.map((call) => call.name),
                },
              ),
            );
          }
        }
        const rawToolCalls = declaredToolCalls.length > 0
          ? declaredToolCalls
          : fallbackToolCalls.length > 0
            ? fallbackToolCalls
            : emulatedToolCalls;
        const roundSource: AgentRoundReceipt['source'] = declaredToolCalls.length > 0
          ? 'declared'
          : fallbackToolCalls.length > 0
            ? 'provider_native_fallback'
            : 'emulated';
        const repairs = rawToolCalls.map((toolCall) => this.toolCallRepair.repairToolCall(toolCall, knownToolNames));
        const toolCalls = repairs.map((repair) => repair.toolCall);
        stats.repairedToolCalls += repairs.filter((repair) => repair.repaired).length;
        if (toolCalls.length === 0) {
          if (!emulatedDropFeedback || emulatedReflectionUsed || !this.llmRuntime) break;
          emulatedReflectionUsed = true;
          stats.emulatedReflectionNudges += 1;
          input.messages.push({
            role: 'assistant',
            content: emulatedCleanContent || result.response.content || '',
          });
          input.messages.push({ role: 'user', content: emulatedDropFeedback });
          events.push(
            buildToolEvent(
              input.run,
              'llm.emulated_tool_calls_reflection',
              'Requested a corrected emulated tool call after every invocation was discarded by name grounding.',
              'done',
              { reason: 'emulated-tool-name-grounding' },
            ),
          );
          result = await this.llmRuntime.chatDetailed(input.messages, input.providerTools ?? input.tools, input.options).catch(
            (error: unknown) => {
              throw withLlmAbortSource(error, {
                externalSignalAborted: input.options.signal?.aborted === true,
              });
            },
          );
          addCallUsage(result);
          continue;
        }
        stats.rounds += 1;
        const isEmulatedRound = emulatedToolCalls.length > 0;
        input.messages.push({
          role: 'assistant',
          content: emulatedCleanContent,
          toolCalls,
        });

        const toolMessages: ChatMessage[] = [];
        for (const [index, toolCall] of toolCalls.slice(0, MAX_NATIVE_TOOL_CALLS_PER_ROUND).entries()) {
          if (input.options.signal?.aborted) {
            break;
          }
          stats.requested += 1;
          const repair = repairs[index];
          if (toolCall.name === COMPACT_TOOL_CATALOG_NAME) {
            const catalogResult = await this.toolCallRepair.handleToolCatalogCall({
              run: input.run,
              request: input.request,
              toolCall,
              tools: input.tools,
              knownToolNames,
            });
            stats.catalogSearches += 1;
            stats.catalogMaterializedTools += catalogResult.materializedTools;
            roundCalls.push({
              toolCallId: toolCall.id,
              name: toolCall.name,
              status: 'catalog',
              repaired: repair?.repaired === true,
            });
            if (catalogResult.materializedTools > 0) {
              knownToolNames = new Set(input.tools.map((tool) => tool.name));
            }
            toolMessages.push(buildToolMessage(toolCall.name, toolCall.id, catalogResult.output));
            events.push(
              buildToolEvent(input.run, toolCall.name, catalogResult.output, 'done', {
                reason: 'compact-tool-catalog',
                toolCallId: toolCall.id,
                materializedTools: catalogResult.materializedTools,
              }),
            );
            continue;
          }
          if (toolCall.name === TOOL_PLANNER_NAME) {
            const plan = await this.toolCallRepair.handleToolPlanningCall({
              run: input.run,
              request: input.request,
              toolCall,
              knownToolNames,
            });
            stats.planningCalls += 1;
            roundCalls.push({
              toolCallId: toolCall.id,
              name: toolCall.name,
              status: 'planning',
              repaired: repair?.repaired === true,
            });
            toolMessages.push(buildToolMessage(toolCall.name, toolCall.id, plan));
            events.push(
              buildToolEvent(input.run, toolCall.name, plan, 'done', {
                reason: 'agent-run-tool-planning',
                toolCallId: toolCall.id,
              }),
            );
            continue;
          }
          if (toolCall.name === ACTIVATE_CAPABILITIES_TOOL_NAME) {
            const activation = await this.toolCallRepair.handleActivateCapabilitiesCall({
              run: input.run,
              request: input.request,
              toolCall,
              tools: input.tools,
              knownToolNames,
            });
            stats.catalogSearches += 1;
            stats.catalogMaterializedTools += activation.materializedTools;
            roundCalls.push({
              toolCallId: toolCall.id,
              name: toolCall.name,
              status: 'catalog',
              repaired: repair?.repaired === true,
            });
            if (activation.materializedTools > 0) {
              knownToolNames = new Set(input.tools.map((tool) => tool.name));
            }
            toolMessages.push(buildToolMessage(toolCall.name, toolCall.id, activation.output));
            events.push(
              buildToolEvent(input.run, toolCall.name, activation.output, 'done', {
                reason: 'activate-capabilities',
                toolCallId: toolCall.id,
                materializedTools: activation.materializedTools,
              }),
            );
            continue;
          }
          if (!knownToolNames.has(toolCall.name)) {
            stats.denied += 1;
            stats.unknownToolCalls += 1;
            roundCalls.push({
              toolCallId: toolCall.id,
              name: toolCall.name,
              status: 'unknown_tool',
              repaired: repair?.repaired === true,
            });
            const denied = `Tool ${toolCall.name} is not exposed for this run.${repair?.reason ? ` ${repair.reason}` : ''}`;
            toolMessages.push(buildToolMessage(toolCall.name, toolCall.id, denied));
            events.push(
              buildToolEvent(input.run, toolCall.name, denied, 'failed', {
                reason: 'tool-not-exposed',
                toolCallId: toolCall.id,
                candidates: this.toolCallRepair.findToolCandidates(toolCall.name, knownToolNames).slice(0, 5),
              }),
            );
            continue;
          }

          const toolArgsHaveUntrustedMarker = containsUntrustedContentMarker(toolCall.arguments);
          const messagesHaveUntrustedMarker = containsExternalUntrustedContentMarker(input.messages);
          const messagesHaveTier2ExternalTaint = containsTier2ExternalUntrustedMarker(input.messages);
          const normalizedToolName = toolCall.name.toLowerCase();
          const isLocalReadOnlyWorkspaceTool = new Set([
            'read_file',
            'read',
            'workspace.read',
            'list_directory',
            'ls',
            'workspace.list',
            'glob',
            'grep',
            'update_steps',
            'capability_search',
            'capability_describe',
            'zavorth_show_widget',
          ]).has(normalizedToolName);
          const isLocalWorkspaceWriteTool = new Set([
            'workspace.write',
            'workspace.edit',
            'workspace.move',
            'create_file',
            'write_file',
            'edit_file',
            'execute_code',
            'zavorth_delegate',
            'delegate_task',
            'subagent_spawn',
            'capability_invoke',
          ]).has(normalizedToolName);
          const responseContentHaveUntrustedMarker = containsUntrustedContentMarker(result.response.content);
          const influencedByUntrustedContent =
            toolArgsHaveUntrustedMarker ||
            responseContentHaveUntrustedMarker ||
            (isLocalReadOnlyWorkspaceTool
              ? false
              : isLocalWorkspaceWriteTool
                ? messagesHaveTier2ExternalTaint
                : messagesHaveUntrustedMarker);
          const sourceTrust = influencedByUntrustedContent ? 'untrusted-content' : 'trusted-user';
          const effectMapping = mapToolCallToEffectDecision({
            toolCall,
            registry: effectRegistry,
            sourceTrust,
            policyContext: {
              surface: 'agent-native-tool-loop',
              workspace: input.run.workspace || null,
              sandboxAvailable: true,
            },
          });
          const runtimePolicy = this.toolResolver.resolveRuntimePolicyBundle(input.run);
          const execPosture = resolveAgentJudgmentOps().resolveApprovalPosture({
            toolName: toolCall.name,
            profile: runtimePolicy ? {
              profileId: runtimePolicy.profileId || 'personal',
              approvalMode: runtimePolicy.approvalMode === 'always' ? 'always' : 'risk-based',
              allowedCapabilities: runtimePolicy.allow || [],
              requireApprovalCapabilities: runtimePolicy.requireApproval || [],
            } : undefined,
            currentTimeIso: new Date().toISOString(),
          });

          const safeObservation =
            effectMapping.decision.action === 'allow' &&
            effectMapping.analysis.readOnly &&
            isSafeObservationTool(toolCall.name, effectRegistry);
          const rawTrust = input.run.metadata?.trustSlider ?? input.run.metadata?.trustMode ?? '';
          const sessionTrustMode = (
            typeof rawTrust === 'object' && rawTrust !== null && 'level' in rawTrust
              ? String((rawTrust as { level?: unknown }).level ?? '')
              : String(rawTrust)
          ).trim().toLowerCase();
          const capabilityNegotiationApproved =
            input.run.metadata?.capabilityNegotiationApproved === true ||
            (input.request?.metadata as Record<string, unknown> | undefined)?.capabilityNegotiationApproved === true;
          const trustedExecutionAllowed =
            effectMapping.decision.action === 'allow' ||
            (sourceTrust === 'trusted-user' &&
              execPosture.decision === 'allow' &&
              (sessionTrustMode === 'collaborator' || sessionTrustMode === 'overlord')) ||
            (sourceTrust === 'trusted-user' &&
              capabilityNegotiationApproved &&
              effectMapping.decision.action !== 'deny');

          if (safeObservation) {
            stats.safeObservations += 1;
          } else if (effectMapping.decision.action === 'deny' || execPosture.decision === 'blocked') {
            stats.denied += 1;
            stats.effectBoundaryDenied += 1;
            roundCalls.push({
              toolCallId: toolCall.id,
              name: toolCall.name,
              status: 'denied',
              repaired: repair?.repaired === true,
            });
            const denied = execPosture.decision === 'blocked'
              ? `Execution blocked by ApprovalPostureResolver [${execPosture.source}]: ${execPosture.reason}`
              : `Tool ${toolCall.name} blocked by effect boundary: ${effectMapping.decision.reasons.join(' ')}`;
            const continuity = this.speculativeExecutor.finalizeEffectBoundaryContinuity({
              run: input.run,
              toolCall,
              mapping: effectMapping,
              status: 'blocked',
              summary: denied,
            });
            toolMessages.push(buildToolMessage(toolCall.name, toolCall.id, denied));
            events.push(
              buildToolEvent(input.run, toolCall.name, denied, 'failed', {
                reason: 'effect-boundary-deny',
                toolCallId: toolCall.id,
                sourceTrust,
                effectBoundary: buildToolEffectBoundaryMetadata(effectMapping),
                operatorContinuity: this.continuityKernel.toPublicView(continuity),
              }),
            );
            continue;
          } else if (!trustedExecutionAllowed) {
            stats.denied += 1;
            stats.sideEffectsDeferred += 1;
            roundCalls.push({
              toolCallId: toolCall.id,
              name: toolCall.name,
              status: 'deferred',
              repaired: repair?.repaired === true,
            });
            const rehearsalEnvelope = buildEffectRehearsalEnvelope({
              id: `${input.run.id}:${toolCall.id}:effect-boundary`,
              mapping: effectMapping,
            });
            const deferredPlan = await this.speculativeExecutor.createPlanForDeferredEffect({
              run: input.run,
              toolName: toolCall.name,
              mapping: effectMapping,
              rehearsalEnvelope,
            });
            const deferred = buildDeferredToolEffectMessage(toolCall.name, effectMapping);
            const continuity = this.speculativeExecutor.finalizeEffectBoundaryContinuity({
              run: input.run,
              toolCall,
              mapping: effectMapping,
              status: 'deferred',
              summary: deferred,
              mutationPlanId: deferredPlan.mutationPlan?.id || null,
            });
            toolMessages.push(buildToolMessage(toolCall.name, toolCall.id, deferred));
            events.push(
              buildToolEvent(input.run, toolCall.name, deferred, 'failed', {
                reason: 'effect-boundary-deferred',
                toolCallId: toolCall.id,
                sourceTrust,
                effectBoundary: buildToolEffectBoundaryMetadata(effectMapping),
                effectRehearsal: rehearsalEnvelope,
                operatorContinuity: this.continuityKernel.toPublicView(continuity),
                ...(deferredPlan.mutationPlan
                  ? { mutationPlan: buildMutationPlanMetadata(deferredPlan.mutationPlan) }
                  : {}),
                ...(deferredPlan.speculativeAutonomy
                  ? {
                      superZavorthSpeculativeAutonomy: buildSpeculativeAutonomyReceipt(
                        deferredPlan.speculativeAutonomy,
                      ),
                    }
                  : {}),
                ...(deferredPlan.zCanvasSession ? { zCanvasSession: deferredPlan.zCanvasSession } : {}),
                ...(deferredPlan.terminalBackendPlan ? { terminalBackendPlan: deferredPlan.terminalBackendPlan } : {}),
              }),
            );
            continue;
          }

          const continuitySeed = this.continuityKernel.begin({
            correlation: {
              runId: input.run.id,
              sessionId: String(input.run.sessionId || input.run.metadata?.sessionId || '').trim() || null,
              toolCallId: toolCall.id,
            },
          });
          const rawToolArgs = influencedByUntrustedContent
            ? withUntrustedInputMetadata(toolCall.arguments, 'agent-run-llm-native-loop-contained-untrusted-evidence')
            : toolCall.arguments;
          const runPermissionMode =
            input.run.metadata?.permissionMode ??
            (input.request?.metadata as Record<string, unknown> | undefined)?.permissionMode;
          const runExecutionMode =
            input.run.metadata?.executionMode ??
            (input.request?.metadata as Record<string, unknown> | undefined)?.executionMode;
          const toolArgs = enrichNativeToolArgs({
            toolName: toolCall.name,
            args: rawToolArgs,
            providerName: result.providerName,
            modelName: result.modelName,
            workspace: input.run.workspace || undefined,
            continuity: {
              continuityId: continuitySeed.ids.continuityId,
              runId: input.run.id,
              toolCallId: toolCall.id,
              sourceSurface: 'agent-native-tool-loop',
            },
          });
          if (runPermissionMode !== undefined || runExecutionMode !== undefined) {
            const existingMeta =
              toolArgs.metadata && typeof toolArgs.metadata === 'object' && !Array.isArray(toolArgs.metadata)
                ? (toolArgs.metadata as Record<string, unknown>)
                : {};
            toolArgs.metadata = {
              ...existingMeta,
              ...(runPermissionMode !== undefined ? { permissionMode: runPermissionMode } : {}),
              ...(runExecutionMode !== undefined ? { executionMode: runExecutionMode } : {}),
            };
          }
          const toolStartedAt = Date.now();

          try {
            const execution = await this.executeToolWithRetry(toolCall.name, toolArgs, {
              run: input.run,
              toolCallId: toolCall.id,
              signal: input.options.signal,
              authority: input.authority,
            });
            const toolResult = execution.output;
            if (execution.attempts > 1) {
              stats.retriedToolCalls += 1;
              stats.successfulRetries += 1;
            }
            stats.executed += 1;
            if (isEmulatedRound) {
              stats.emulatedExecuted += 1;
            }
            roundCalls.push({
              toolCallId: toolCall.id,
              name: toolCall.name,
              status: 'executed',
              repaired: repair?.repaired === true,
              durationMs: Math.max(0, Date.now() - toolStartedAt),
            });
            evidenceTexts.push(`${toolCall.name}:\n${clampText(toolResult, 6000)}`);
            const spilledResult = truncateAndSpillToolOutput(toolResult);
            const sanitizedResult = this.tokenEconomyPipeline.filterToolOutput(spilledResult.content).text;
            const lspAppendix = await this.buildPostWriteLspAppendix({
              toolName: toolCall.name,
              args: toolCall.arguments,
              workspace: input.run.workspace,
              signal: input.options.signal,
            });
            toolMessages.push(buildToolMessage(
              toolCall.name,
              toolCall.id,
              lspAppendix ? `${sanitizedResult}\n${lspAppendix}` : sanitizedResult,
            ));
            events.push(
              buildToolEvent(input.run, toolCall.name, toolResult, 'done', {
                toolCallId: toolCall.id,
                sourceTrust,
                ...(repair?.repaired ? { toolCallRepair: repair.reason || 'normalized-tool-call' } : {}),
                effectBoundary: buildToolEffectBoundaryMetadata(effectMapping),
                effectReceipt: {
                  idempotencyKey: `${input.run.id}:${toolCall.id}`,
                  attempts: execution.attempts,
                },
                operatorContinuity: this.speculativeExecutor.buildAppliedToolContinuityView({
                  seed: continuitySeed,
                  toolName: toolCall.name,
                  ok: true,
                  summary: `${toolCall.name} applied`,
                }),
                ...(toolCall.arguments?.providerNativeFallback
                  ? { providerNativeFallback: toolCall.arguments.providerNativeFallback }
                  : {}),
              }),
            );
          } catch (error: unknown) {
            const err = asErrorLike(error);
            if (err.name === 'AbortError') {
              throw error;
            }
            stats.failed += 1;
            roundCalls.push({
              toolCallId: toolCall.id,
              name: toolCall.name,
              status: 'failed',
              repaired: repair?.repaired === true,
              durationMs: Math.max(0, Date.now() - toolStartedAt),
            });
            if (isTransientToolError(error)) {
              stats.retriedToolCalls += 1;
            }
            const failureMessage = clampText(error instanceof Error ? err.message : String(error), 400);
            const recoveryPlan = buildStructuredToolFailurePlan({
              toolName: toolCall.name,
              errorMessage: failureMessage,
              availableAlternatives: this.listAlternateToolNames(toolCall.name),
            });
            const message = [
              `Tool ${toolCall.name} failed: ${failureMessage}`,
              `recovery.shouldRetry=${recoveryPlan.shouldRetry}`,
              `recovery.nextActions=${recoveryPlan.nextActions.join(',')}`,
              recoveryPlan.preferredAlternative ? `recovery.preferredAlternative=${recoveryPlan.preferredAlternative}`
                : null,
              recoveryPlan.userVisibleSummary,
            ]
              .filter(Boolean)
              .join('\n');
            evidenceTexts.push(`${toolCall.name}:\n${message}`);
            toolMessages.push(buildToolMessage(toolCall.name, toolCall.id, message));
            events.push(
              buildToolEvent(input.run, toolCall.name, message, 'failed', {
                toolCallId: toolCall.id,
                sourceTrust,
                effectBoundary: buildToolEffectBoundaryMetadata(effectMapping),
                operatorContinuity: this.speculativeExecutor.buildAppliedToolContinuityView({
                  seed: continuitySeed,
                  toolName: toolCall.name,
                  ok: false,
                  summary: message,
                }),
                recoveryPlan,
              }),
            );
          }
        }

        if (toolMessages.length === 0) break;
        input.messages.push(...toolMessages);
        if (emulatedDropFeedback) {
          input.messages.push({ role: 'user', content: emulatedDropFeedback });
        }
        if (input.options.signal?.aborted) {
          break;
        }
        const economyPlan = planTurnTokenEconomy({
          runMetadata: input.run.metadata as Record<string, unknown>,
          requestMetadata: input.request?.metadata as Record<string, unknown> | undefined,
        });
        const compaction = await this.compactMessagesForNextTurn(
          input.messages,
          economyPlan.historyChars,
          input.options,
          economyPlan.intraTurnCompactionTokens,
        );
        stats.compactions += compaction.compacted ? 1 : 0;
        stats.truncatedToolMessages += compaction.truncatedToolMessages;
        roundReceipts.push({
          round: stats.rounds,
          source: roundSource,
          startedAt: new Date(roundStartedAt).toISOString(),
          endedAt: new Date().toISOString(),
          durationMs: Math.max(0, Date.now() - roundStartedAt),
          calls: roundCalls,
        });
        result = await this.llmRuntime.chatDetailed(input.messages, input.providerTools ?? input.tools, input.options).catch(
          (error: unknown) => {
            throw withLlmAbortSource(error, {
              externalSignalAborted: input.options.signal?.aborted === true,
            });
          },
        );
        addCallUsage(result);
      }
    } finally {
      if (input.options.signal?.aborted) {
        if (input.messages.length > 0 && input.messages[input.messages.length - 1].role === 'tool') {
          input.messages.push({ role: 'assistant', content: 'Operation interrupted.' });
        }
      }
    }

    stats.nativeExecuted = Math.max(0, stats.executed - stats.emulatedExecuted);
    return {
      result,
      evidenceTexts,
      toolReceiptCount: stats.executed,
      stats,
      modelUsage,
      roundReceipts,
      turnState: this.buildTurnState(stats, input.options.signal?.aborted === true),
      events,
    };
  }

  /** Normalized end-of-turn state: one shape for every surface. */
  /**
   * After a tool actually writes workspace files, run the
   * embedded LSP over exactly those files and hand the diagnostics back in
   * the same tool result, so the model fixes type/syntax errors in the next
   * round instead of at the end. Bounded (10 files, 30 diagnostics), never
   * throws into the turn: diagnostics are evidence, not a gate.
   */
  private async buildPostWriteLspAppendix(input: {
    toolName: string;
    args: Record<string, unknown> | undefined;
    workspace?: string | null;
    signal?: AbortSignal;
  }): Promise<string | null> {
    try {
      const writes = extractWorkspaceWritesFromToolArgs(input.args ?? {});
      if (writes.length === 0) return null;
      const workspaceRoot = String(input.workspace || '').trim();
      const checkable = writes
        .map((write) => ({
          relative: write.path,
          content: typeof write.content === 'string' && write.content.length > 0 ? write.content : undefined,
        }))
        .filter((entry) => /\.(?:ts|tsx|js|jsx|mts|cts|mjs)$/i.test(entry.relative))
        .slice(0, 10);
      if (checkable.length === 0) return null;

      const manager = EmbeddedLspManager.getInstance();
      const diagnostics: LspDiagnostic[] = [];
      for (const entry of checkable) {
        if (input.signal?.aborted) return null;
        const absolute = workspaceRoot
          ? nodePath.resolve(workspaceRoot, entry.relative)
          : nodePath.resolve(entry.relative);
        const existsOnDisk = fs.existsSync(absolute);
        if (!existsOnDisk && entry.content === undefined) continue;
        const fileDiagnostics = await manager.checkFile(absolute, entry.content);
        diagnostics.push(...fileDiagnostics);
      }
      if (diagnostics.length === 0) {
        return 'LSP diagnostics: no errors in the files just written.';
      }
      const errors = diagnostics.filter((diag) => diag.severity === 'error');
      const others = diagnostics.filter((diag) => diag.severity !== 'error');
      const lines = [
        `LSP diagnostics after write (${errors.length} error(s), ${others.length} other):`,
        ...diagnostics.slice(0, 30).map((diag) => {
          const label = workspaceRoot
            ? nodePath.relative(workspaceRoot, diag.file) || diag.file
            : diag.file;
          return `- ${label}:${diag.line}:${diag.column} [${diag.severity}] ${diag.message}`;
        }),
      ];
      if (diagnostics.length > 30) {
        lines.push(`- …and ${diagnostics.length - 30} more`);
      }
      return lines.join('\n');
    } catch (error: unknown) {
      logger.debug('Post-write LSP diagnostics degraded', { error: asErrorLike(error).message });
      return null;
    }
  }

  private buildTurnState(stats: NativeToolLoopStats, aborted: boolean): AgentTurnState {
    return {
      contractVersion: 'agent-turn-state/v1',
      rounds: stats.rounds,
      maxRounds: stats.maxRounds,
      requested: stats.requested,
      executed: stats.executed,
      nativeExecuted: Math.max(0, stats.executed - stats.emulatedExecuted),
      emulatedExecuted: stats.emulatedExecuted,
      emulatedExtracted: stats.emulatedExtracted,
      denied: stats.denied,
      failed: stats.failed,
      repairedToolCalls: stats.repairedToolCalls,
      retriedToolCalls: stats.retriedToolCalls,
      successfulRetries: stats.successfulRetries,
      compactions: stats.compactions,
      truncatedToolMessages: stats.truncatedToolMessages,
      stopReasonRecoveries: stats.stopReasonRecoveries,
      safeObservations: stats.safeObservations,
      effectBoundaryDenied: stats.effectBoundaryDenied,
      sideEffectsDeferred: stats.sideEffectsDeferred,
      approvalDeferred: stats.sideEffectsDeferred > 0,
      aborted,
    };
  }

  private async recoverStopReasonIfNeeded(input: {
    input: {
      messages: ChatMessage[];
      tools: ToolDefinition[];
      providerTools?: ToolDefinition[];
      options: LlmRunOptions;
    };
    result: LlmRuntimeResult;
    stopReasonRecoveryUsed: boolean;
  }): Promise<{ recovered: boolean; result: LlmRuntimeResult; previousFinishReason?: string }> {
    if (input.stopReasonRecoveryUsed || !this.llmRuntime) {
      return { recovered: false, result: input.result };
    }
    const finishReason = normalizeText(input.result.response.finishReason).toLowerCase();
    if (!/(length|max_tokens|incomplete|truncated|content_filter)/.test(finishReason)) {
      return { recovered: false, result: input.result };
    }
    input.input.messages.push({
      role: 'assistant',
      content: input.result.response.content || '',
    });
    input.input.messages.push({
      role: 'user',
      content:
        'Continue exactly from the interrupted response. If you intended to call a tool, emit only the valid governed tool call; otherwise finish the answer concisely.',
    });
    // A stop by budget means the model spent its allowance before producing
    // visible output. Re-calling with the same budget reproduces the same
    // cut, so the continuation gets one explicit, bounded escalation; a
    // provider without an explicit budget gets a concrete floor instead of
    // an unspecified one.
    const continuationOptions = {
      ...input.input.options,
      maxTokens: escalateContinuationBudget(input.input.options.maxTokens),
    };
    const recovered = await this.llmRuntime.chatDetailed(input.input.messages, input.input.providerTools ?? input.input.tools, continuationOptions).catch(
      (error: unknown) => {
        throw withLlmAbortSource(error, {
          externalSignalAborted: input.input.options.signal?.aborted === true,
        });
      },
    );
    return {
      recovered: true,
      result: recovered,
      previousFinishReason: input.result.response.finishReason,
    };
  }

  private async executeToolWithRetry(
    toolName: string,
    args: Record<string, unknown>,
    execution: {
      run: UniversalAgentRun;
      toolCallId: string;
      signal?: AbortSignal | null;
      authority?: UniversalAgentExecutionAuthority | null;
    },
  ): Promise<ExecuteToolAttemptResult> {
    if (!this.toolRuntime) {
      throw new Error('Tool runtime unavailable.');
    }
    const idempotencyKey = `${execution.run.id}:${execution.toolCallId}`;
    await revalidateAgentRunExecutionAuthority(execution.run, execution);
    try {
      return {
        output: await this.toolRuntime.executeTool(toolName, args, {
          ...execution,
          idempotencyKey,
          attempt: 1,
        }),
        attempts: 1,
      };
    } catch (error: unknown) {
      if (!isTransientToolError(error)) {
        throw error;
      }
      await delay(120);
      await revalidateAgentRunExecutionAuthority(execution.run, execution);
      return {
        output: await this.toolRuntime.executeTool(toolName, args, {
          ...execution,
          idempotencyKey,
          attempt: 2,
        }),
        attempts: 2,
      };
    }
  }

  private listAlternateToolNames(failedToolName: string): string[] {
    const failed = normalizeToolKey(failedToolName);
    const definitions = Array.isArray(
      (this.toolRuntime as { listTools?: () => ToolDefinition[] } | null)?.listTools?.(),
    )
      ? (this.toolRuntime as unknown as { listTools: () => ToolDefinition[] }).listTools() || []
      : [];
    if (definitions.length > 0) {
      return definitions
        .map((entry) => normalizeText(entry.name))
        .filter((name) => name && normalizeToolKey(name) !== failed)
        .slice(0, 4);
    }
    const defaults = ['list_directory', 'read_file', 'web_search', 'get_datetime'];
    return defaults.filter((name) => normalizeToolKey(name) !== failed).slice(0, 3);
  }

  private async compactMessagesForNextTurn(
    messages: ChatMessage[],
    maxChars: number,
    options?: LlmRunOptions,
    intraTurnCompactionTokens?: number,
  ): Promise<{ compacted: boolean; truncatedToolMessages: number }> {
    if (estimateMessagesChars(messages) <= maxChars) {
      return { compacted: false, truncatedToolMessages: 0 };
    }
    let truncatedToolMessages = 0;
    const pipelineResult = this.tokenEconomyPipeline.compactTurnMessages(messages, maxChars, {
      preservedRecentTurns: 4,
      ...(intraTurnCompactionTokens ? { maxBudgetTokens: intraTurnCompactionTokens } : {}),
    });
    if (pipelineResult.compacted) {
      truncatedToolMessages += pipelineResult.clearedToolOutputs + pipelineResult.compactedOlderMessages;
    }

    const toCompactionMessages = () =>
      messages.map((m, index) => ({
        id: `native-msg-${index + 1}`,
        role: m.role as never,
        content: m.content || '',
        toolName: m.toolName || null,
        toolCallId: m.toolCallId || null,
        toolCalls: m.toolCalls || null,
      })) as import('../../../../../application/services/ContextCompactionService.js').ContextCompactionMessage[];

    const applyCompactionMessages = (
      compacted: import('../../../../../application/services/ContextCompactionService.js').ContextCompactionMessage[],
    ) => {
      const originalsByToolCallId = new Map<string, ChatMessage>();
      for (const original of messages) {
        if (original.toolCallId) {
          originalsByToolCallId.set(original.toolCallId, original);
        }
      }
      const mappedMessages: ChatMessage[] = compacted
        .map((entry) => {
          const prior = entry.toolCallId ? originalsByToolCallId.get(entry.toolCallId) : undefined;
          const role =
            entry.role === 'system' || entry.role === 'user' || entry.role === 'assistant' || entry.role === 'tool'
              ? entry.role
              : prior?.role || 'system';
          const mapped: ChatMessage = {
            role,
            content: typeof entry.content === 'string' ? entry.content : (prior?.content ?? ''),
          };
          const toolName = entry.toolName || prior?.toolName;
          const toolCallId = entry.toolCallId || prior?.toolCallId;
          const toolCalls = entry.toolCalls || prior?.toolCalls;
          if (toolName) mapped.toolName = toolName;
          if (toolCallId) mapped.toolCallId = toolCallId;
          if (toolCalls) mapped.toolCalls = toolCalls;
          if (prior?.inlineData) mapped.inlineData = prior.inlineData;
          return mapped;
        })
        .filter((message) => Boolean(message.content) || Boolean(message.toolCalls?.length));
      if (mappedMessages.length === 0) {
        return;
      }
      messages.length = 0;
      messages.push(...mappedMessages);
    };

    const runStructuralCompact = (): number => {
      try {
        const structural = this.compactionService.compact({
          messages: toCompactionMessages(),
          now: new Date(),
          lastActivityAt: new Date(0),
          usableContextTokens: Math.max(1_000, Math.floor(maxChars / 4)),
          reservedTokenBuffer: 0,
          recentVerbatimTurns: 4,
        });
        if (
          structural.triggered &&
          Array.isArray(structural.compactedMessages) &&
          structural.compactedMessages.length > 0
        ) {
          applyCompactionMessages(structural.compactedMessages);
          return Number(structural.clearedToolOutputs || 0) + Number(structural.compactedOlderMessages || 0);
        }
      } catch (err) {
        logger.debug(`Structural compaction failed, falling back to semantic/static compaction: ${asErrorLike(err).message}`);
      }
      return 0;
    };

    truncatedToolMessages += runStructuralCompact();

    if (this.llmRuntime && estimateMessagesChars(messages) > maxChars) {
      const providerAdapter: ILlmProvider = {
        name: this.llmRuntime.getPreferredProviderName?.() || 'active-provider',
        chat: async (msgs, tools, opts) => {
          const runResult = await this.llmRuntime!.chatDetailed(msgs, tools, {
            modelName: opts?.modelName,
            allowFallback: false,
          }).catch((error: unknown) => {
            throw withLlmAbortSource(error, {});
          });
          return runResult.response;
        },
      };

      try {
        const result = await this.compactionService.compactSemanticAsync(
          toCompactionMessages(),
          providerAdapter,
          8,
          options?.modelName,
        );

        if (result.clearedToolOutputs > 0) {
          applyCompactionMessages(result.messages);
          truncatedToolMessages += result.clearedToolOutputs;
        }
      } catch (err) {
        logger.debug(`Semantic compaction failed, falling back to structural re-pass: ${asErrorLike(err).message}`);
      }
    }

    if (estimateMessagesChars(messages) > maxChars) {
      truncatedToolMessages += runStructuralCompact();
    }

    if (estimateMessagesChars(messages) > maxChars) {
      const protectedStart = 1;
      const protectedTail = Math.max(0, messages.length - 8);
      for (let index = protectedStart; index < protectedTail; index += 1) {
        const message = messages[index];
        if (!message?.content) continue;
        if (message.role === 'tool' && message.content.length > 1600) {
          message.content = `${message.content.slice(0, 1500).trim()}\n[tool result compacted before next round]`;
          truncatedToolMessages += 1;
        } else if (message.role === 'assistant' && message.content.length > 2400) {
          message.content = `${message.content.slice(0, 2200).trim()}\n[assistant turn compacted before next round]`;
        }
      }
    }

    if (estimateMessagesChars(messages) > maxChars) {
      const compactNotice: ChatMessage = {
        role: 'system',
        content:
          'Earlier native tool-loop context was compacted. Preserve user intent, receipts, approvals and latest tool observations; request catalog search again if you need a hidden tool.',
      };
      messages.splice(1, 0, compactNotice);
    }
    return { compacted: true, truncatedToolMessages };
  }

  private resolveContextBudgetChars(run: UniversalAgentRun, request?: UniversalAgentRequest): number {
    // Single economy policy: request > run > env > default, with the floor.
    return planTurnTokenEconomy({
      runMetadata: run.metadata as Record<string, unknown>,
      requestMetadata: request?.metadata as Record<string, unknown> | undefined,
    }).historyChars;
  }

  private inferAdaptiveRoundBudget(run: UniversalAgentRun, request?: UniversalAgentRequest): number {
    let rounds = MAX_NATIVE_TOOL_ROUNDS;
    if ((request?.requestedTools || []).length >= 3 || run.toolExposure.tools.length >= 8) {
      rounds = Math.max(rounds, 8);
    }
    return rounds;
  }

}
