import { createClaudeAgentSdkRuntimeFromEnv } from '../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.js';
import { redactSensitiveText } from '../../security/SensitiveDataGuard.js';
import fs from 'fs';
import { config } from '../../config/index.js';
import { ProviderFactory } from '../../providers/ProviderFactory.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../providers/ILlmProvider.js';

import { defaultLlmRuntimeTelemetryService } from './LlmRuntimeTelemetryService.js';
import type { LlmRuntimeTelemetryAttemptStatus } from './LlmRuntimeTelemetryService.js';
import {
  buildLlmEgressGuardMetadata,
  sanitizeLlmEgressPayload,
} from '../../security/LlmEgressGuard.js';

import { createProviderCapabilityMatrix } from '../../composition/container.js';
import { logger } from '../../logger.js';
import { resolveUserProviderSelection } from '../UserSelectionResolver.js';
import {
  modelsForProvider,
  resolveUserStackProviderChain,
  uniqueProvidersFromHops,
  type UserStackProviderHop,
} from './UserStackProviderChain.js';
import { ProviderHotPathCircuitBreaker } from './ProviderHotPathCircuitBreaker.js';
import { runPluginOsHook } from '../PluginOsHookPipelineAccess.js';
import { isProviderConfigured, resolveProviderDefaultModel } from '../providers/catalog/UniversalProviderCatalog.js';
import { LLMRouterService, type RoutingDecision } from '../plugins/LLMRouterService.js';
import { DynamicModelCatalogService } from '../providers/catalog/DynamicModelCatalogService.js';
import {
  CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION,
  NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION,
  RuntimeModelFailureError,
  type CanonicalModelRuntime,
  type CapabilityEvidence,
  type LlmRuntimeResult as CanonicalModelRuntimeResult,
  type LlmRuntimeStreamEvent as CanonicalModelStreamEvent,
  type ModelCapabilities,
  type NormalizedModelRequest,
  type ResolvedModelRoute,
  type RuntimeRouteInput,
} from '../../contracts/runtime/model/index.js';
import {
  type MiddlewareChainPort,
  createMiddlewareBudget,
} from '../../contracts/middleware/ZavorthMiddlewareChainContract.js';
import { RuntimeRouteResolver } from './RuntimeRouteResolver.js';
import { RuntimeFailurePolicy } from './RuntimeFailurePolicy.js';
import { RuntimeReceiptMapper } from './RuntimeReceiptMapper.js';
import { NormalizedToolCallMapper } from './NormalizedToolCallMapper.js';
import { StructuredOutputBoundary } from './StructuredOutputBoundary.js';
import { ContextPressureTelemetryService, type ContextPressureSnapshot } from '../diagnostics/ContextPressureTelemetryService.js';
import { getProviderPlugin } from '../../providers/plugin/ProviderPluginSeam.js';
import { randomUUID } from 'crypto';
import { UniversalPromptCacheOptimizerService } from '../../domain/providers/application/services/UniversalPromptCacheOptimizerService.js';
import type {
  OptimizedPromptCacheResult,
  PromptCacheTierPartition,
} from '../../domain/providers/domain/ports/IPromptCacheStrategy.js';

export type LlmRunOptions = {
  providerName?: string;
  modelName?: string;
  workspace?: string | null;
  /**
   * When true (default), fail over across the **user** provider stack
   * (primary → secondary model → user fallbacks). Set false to pin a single hop.
   */
  allowFallback?: boolean;
  fallbackOrder?: string[];
  providerNativeTools?: ProviderChatOptions['providerNativeTools'];
  /** Provider-facing reasoning effort parameter. */
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high' | 'xhigh';
  /** Optional hard completion budget in tokens (propagated to the provider). */
  maxTokens?: number;
  /** Optional sampling temperature (propagated to providers whose protocol supports it). */
  temperature?: number;
  /** Optional request timeout in milliseconds (propagated to the provider). */
  timeoutMs?: number;
  /** Cost route classification applied by AgentRunCostEffortRouting. */
  costRouteClass?: 'premium' | 'standard' | 'background';
  costRouteReason?: string;
  /** Explainable API/script/browser/desktop route chosen by EffortRouter. */
  executionRoute?: {
    selected?: { id?: string; kind?: string } | null;
    explanation?: string;
    receipt?: { id?: string; routeKind?: string };
  } | null;
  signal?: AbortSignal;
  stream?: {
    mode?: 'auto' | 'off';
    onEvent?: (event: LlmRuntimeStreamEvent) => void | Promise<void>;
  };
  toolPolicy?: LlmRuntimeToolPolicyContext;
  telemetry?: {
    runId?: string | null;
    traceId?: string | null;
    sessionId?: string | null;
    surface?: string | null;
  };
};

export type LlmRuntimeStreamEvent = LlmStreamEvent & {
  providerName: string;
  modelName: string | null;
  fallback: boolean;
  native: boolean;
};

export type LlmRuntimeToolPolicyContext = {
  requestedTools?: string[];
  approvedToolIds?: string[];
  approvalGranted?: boolean;
  exposedTools?: Array<{
    id: string;
    risk?: string;
    requiresApproval?: boolean;
  }>;
};

export type LlmRuntimeProviderAttempt = {
  providerName: string;
  modelName: string | null;
  status: 'skipped_unavailable' | 'failed' | 'succeeded';
  fallback: boolean;
  durationMs: number;
  error?: string;
};

export type LlmRuntimeRouteReceipt = {
  source: 'LlmRuntimeService';
  requestedProviderName: string;
  primaryProviderName: string;
  providerName: string;
  modelName: string | null;
  fallbackAllowed: boolean;
  fallbackUsed: boolean;
  providerChain: string[];
  attempts: LlmRuntimeProviderAttempt[];
  request: {
    messageCount: number;
    toolCount: number;
    inputChars: number;
  };
};

export type LlmRuntimeResult = {
  providerName: string;
  modelName: string | null;
  response: LlmResponse;
  route: LlmRuntimeRouteReceipt;
  metadata?: Record<string, unknown>;
};

type AIGatewayHealthSnapshot = {
  ready?: boolean;
  running?: boolean;
  checkedAt?: string;
};

const AIGATEWAY_STATUS_MAX_AGE_MS = 10 * 60 * 1000;

const DEFAULT_FALLBACK_ORDER: string[] = [
  // User-configured only (config.echoLlmFallbackOrder / options.fallbackOrder). No product vendor chain.
];

const PROVIDER_NATIVE_CAPABILITY_MATRIX = createProviderCapabilityMatrix();

function isNormalizedModelRequest(value: unknown): value is NormalizedModelRequest {
  return typeof value === 'object'
    && value !== null
    && (value as { contractVersion?: unknown }).contractVersion === NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION;
}

function toLegacyRunOptions(request: NormalizedModelRequest): LlmRunOptions {
  return {
    ...(request.signal ? { signal: request.signal } : {}),
    ...(request.maxTokens !== undefined ? { maxTokens: request.maxTokens } : {}),
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    telemetry: {
      traceId: request.metadata?.requestId || null,
      surface: request.metadata?.surface || null,
      runId: request.metadata?.runId || null,
      sessionId: request.metadata?.sessionId || null,
    },
  };
}

export type ProviderModelAttemptOrderInput = {
  /** Whether this hop is the primary provider (the user's chosen provider). */
  readonly isPrimaryHop: boolean;
  /** Explicit model requested by the caller (run options), when any. */
  readonly requestModelName: string | null;
  /** Provider-resolved default model for this hop's provider (when no explicit request). */
  readonly resolvedDefaultModelName: string | null;
  /** User-selected secondary model on the same provider. */
  readonly secondaryModelId: string | null;
  /** Models pinned on this provider by the user stack (null = unpinned hop). */
  readonly hopModels: readonly (string | null)[];
};

/**
 * Honest model-attempt precedence for one provider hop. On the primary hop
 * the explicit request model goes first, then the user-stack pin
 * (ZAVORTH_MODEL_ID / preferences file), and only then the provider default —
 * a default must never preempt an explicit user model. An unpinned fallback
 * hop keeps that provider's resolved default and never inherits the primary
 * provider's model.
 */
export function orderProviderModelAttempts(
  input: ProviderModelAttemptOrderInput,
): Array<string | null> {
  const models: Array<string | null> = [];
  const seen = new Set<string>();
  const push = (m: string | null | undefined) => {
    const key = m || '*';
    if (seen.has(key)) return;
    seen.add(key);
    models.push(m || null);
  };

  if (!input.isPrimaryHop) {
    // An unpinned fallback hop must use that provider's resolved default model,
    // never inherit the primary provider's model and never drop to null.
    for (const m of input.hopModels) push(m || input.resolvedDefaultModelName || input.requestModelName);
    if (models.length === 0) push(input.resolvedDefaultModelName || input.requestModelName);
    return models;
  }

  if (input.requestModelName) {
    // Explicit pin is exclusive: never fold the provider default in as a silent
    // substitute. If the pinned model fails, the caller must see the failure.
    push(input.requestModelName);
    for (const m of input.hopModels) push(m || input.requestModelName);
    if (input.secondaryModelId) push(input.secondaryModelId);
    return models;
  }
  for (const m of input.hopModels) push(m || input.resolvedDefaultModelName);
  if (input.resolvedDefaultModelName) push(input.resolvedDefaultModelName);
  if (input.secondaryModelId) push(input.secondaryModelId);
  if (models.length === 0) push(null);
  return models;
}

export type LlmRuntimeServiceDeps = {
  routeResolver?: RuntimeRouteResolver;
  failurePolicy?: RuntimeFailurePolicy;
  receiptMapper?: RuntimeReceiptMapper;
  toolCallMapper?: NormalizedToolCallMapper;
  structuredOutputBoundary?: StructuredOutputBoundary;
  contextPressure?: ContextPressureTelemetryService;
  /**
   * Prompt-cache optimizer applied on the prompt build path before every
   * provider adapter call. Defaults to the universal optimizer with the
   * data-driven protocol strategy registry.
   */
  promptCacheOptimizer?: UniversalPromptCacheOptimizerService;
  /** When false, the runtime pins the primary hop (user-stack fallback off). */
  defaultAllowFallback?: boolean;
  /** Optional governed middleware chain; receives a stage event before the provider hop. */
  middlewareChain?: MiddlewareChainPort;
};

export class LlmRuntimeService implements CanonicalModelRuntime {
  /** Process-unique id for runtime diagnostics ("which runtime served this"). */
  public readonly instanceId = randomUUID();
  public readonly contractVersion = CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION;
  private readonly routeResolver: RuntimeRouteResolver;
  private readonly failurePolicy: RuntimeFailurePolicy;
  private readonly receiptMapper: RuntimeReceiptMapper;
  private readonly toolCallMapper: NormalizedToolCallMapper;
  private readonly structuredOutputBoundary: StructuredOutputBoundary;
  private readonly contextPressure: ContextPressureTelemetryService;
  private readonly promptCacheOptimizer: UniversalPromptCacheOptimizerService;
  private readonly defaultAllowFallback: boolean;
  private readonly middlewareChain: MiddlewareChainPort | null;

  constructor(
    private readonly preferredProviderName?: string,
    deps: LlmRuntimeServiceDeps = {},
  ) {
    this.routeResolver = deps.routeResolver ?? new RuntimeRouteResolver(
      preferredProviderName ? { preferredProviderName: () => preferredProviderName } : {},
    );
    this.failurePolicy = deps.failurePolicy ?? new RuntimeFailurePolicy();
    this.receiptMapper = deps.receiptMapper ?? new RuntimeReceiptMapper();
    this.toolCallMapper = deps.toolCallMapper ?? new NormalizedToolCallMapper();
    this.structuredOutputBoundary = deps.structuredOutputBoundary ?? new StructuredOutputBoundary();
    this.contextPressure = deps.contextPressure ?? new ContextPressureTelemetryService();
    this.promptCacheOptimizer = deps.promptCacheOptimizer ?? new UniversalPromptCacheOptimizerService();
    this.defaultAllowFallback = deps.defaultAllowFallback !== false;
    this.middlewareChain = deps.middlewareChain ?? null;
  }

  /** Canonical route for this runtime, resolved late on every call. */
  public resolveRoute(input?: RuntimeRouteInput): ResolvedModelRoute {
    return this.routeResolver.resolve(input);
  }

  public getCapabilities(route?: ResolvedModelRoute): ModelCapabilities {
    return (route ?? this.routeResolver.resolve()).capabilities;
  }

  /** Capability evidence recorded for a route resolved by this runtime. */
  public routeCapabilityEvidence(route: ResolvedModelRoute): CapabilityEvidence[] {
    return this.routeResolver.capabilityEvidence(route);
  }

  public getPreferredProviderName(): string {
    const preferred = String(this.preferredProviderName || config.llmProvider || '').trim();
    if (preferred) {
      return this.normalizeProviderName(preferred);
    }
    // Late binding: the canonical selection source re-reads env and the
    // preference file on every call, so a provider chosen after module
    // import is still honored without rebuilding the runtime.
    const selection = resolveUserProviderSelection({});
    const fromSelection = String(selection.providerId || '').trim();
    if (!fromSelection) {
      throw new Error('No provider selected. Choose a provider with setup or `zavorth providers switch`.');
    }
    return this.normalizeProviderName(fromSelection);
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[] | LlmRunOptions,
    options?: LlmRunOptions,
  ): Promise<LlmResponse> {
    const toolsIsOptions = Array.isArray(tools) === false && tools !== null && tools !== undefined && typeof tools === 'object';
    const effectiveTools = toolsIsOptions ? undefined : tools as ToolDefinition[] | undefined;
    const effectiveOptions = toolsIsOptions ? tools as LlmRunOptions : options;
    const result = await this.chatDetailed(messages, effectiveTools, effectiveOptions);
    return result.response;
  }

  public async chatDetailed(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: LlmRunOptions,
  ): Promise<LlmRuntimeResult>;
  public async chatDetailed(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: NormalizedModelRequest,
  ): Promise<CanonicalModelRuntimeResult>;
  public async chatDetailed(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: LlmRunOptions | NormalizedModelRequest,
  ): Promise<LlmRuntimeResult | CanonicalModelRuntimeResult> {
    if (isNormalizedModelRequest(options)) {
      return this.chatDetailedCanonical(messages, tools, options);
    }
    return this.executeDetailed(messages, tools, options);
  }

  private async executeDetailed(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: LlmRunOptions,
  ): Promise<LlmRuntimeResult> {
    this.throwIfAborted(options?.signal);
    const guardedPayload = sanitizeLlmEgressPayload(messages, tools);
    const safeMessages = guardedPayload.messages;
    const safeTools = guardedPayload.tools;
    const egressGuardMetadata = buildLlmEgressGuardMetadata(guardedPayload.report);
    if (this.middlewareChain) {
      const chainResult = await this.middlewareChain.execute(
        {
          stage: 'context_assembly',
          payload: { messages: safeMessages.length, tools: safeTools?.length ?? 0 },
        },
        {
          sessionId: options?.telemetry?.sessionId ?? '',
          userId: '',
          tier: 'core',
          budget: createMiddlewareBudget(30_000),
        },
      );
      if (chainResult.kind === 'deny' || chainResult.kind === 'timeout' || chainResult.kind === 'error') {
        throw new Error(`Middleware ${chainResult.kind}: ${chainResult.reason}`);
      }
    }
    // Default fallback is on unless the caller or the composition pins it off.
    const fallbackAllowed = options?.allowFallback !== false && this.defaultAllowFallback;
    const stackHops = this.resolveUserStackHops(options, fallbackAllowed);
    const providerChain = uniqueProvidersFromHops(stackHops);
    const primaryProviderName = providerChain[0] || this.getPreferredProviderName();
    const requestedProviderName = this.normalizeProviderName(
      options?.providerName || this.getPreferredProviderName(),
    );

    await runPluginOsHook({
      event: 'llm.before_request',
      workspace: options?.workspace ?? null,
      context: {
        messageCount: safeMessages.length,
        toolCount: Array.isArray(safeTools) ? safeTools.length : 0,
        requestedProviderName,
        primaryProviderName,
        providerChain,
      },
    });
    const secondaryModelId = this.resolveSecondaryModelId(options);
    const circuit = ProviderHotPathCircuitBreaker.getInstance();
    const attempts: LlmRuntimeProviderAttempt[] = [];
    let lastError: unknown = null;

    for (const providerName of providerChain) {
      this.throwIfAborted(options?.signal);
      const providerOptions = this.resolveProviderChatOptions(providerName, primaryProviderName, options);
      const attemptStartedAt = Date.now();

      if (!circuit.canAttempt(providerName)) {
        this.recordAttempt(attempts, {
          providerName,
          modelName: providerOptions?.modelName || null,
          status: 'skipped_unavailable',
          fallback: providerName !== primaryProviderName,
          durationMs: Date.now() - attemptStartedAt,
          error: 'circuit_breaker_open',
        }, {
          options,
          requestedProviderName,
          primaryProviderName,
          fallbackAllowed,
        });
        continue;
      }

      if (!this.isProviderAvailable(providerName)) {
        this.recordAttempt(attempts, {
          providerName,
          modelName: providerOptions?.modelName || null,
          status: 'skipped_unavailable',
          fallback: providerName !== primaryProviderName,
          durationMs: Date.now() - attemptStartedAt,
        }, {
          options,
          requestedProviderName,
          primaryProviderName,
          fallbackAllowed,
        });
        continue;
      }

      const modelAttempts = this.resolveModelAttemptsForProvider(
        stackHops,
        providerName,
        primaryProviderName,
        options?.modelName || null,
        providerOptions?.modelName || null,
        secondaryModelId,
      );

      for (let modelIndex = 0; modelIndex < modelAttempts.length; modelIndex += 1) {
        const modelName = modelAttempts[modelIndex];
        const modelAttemptStartedAt = Date.now();
        const usingSecondary = Boolean(
          secondaryModelId && modelName && modelName === secondaryModelId,
        );
        try {
          // Prompt-cache optimization happens on the prompt build path BEFORE
          // the adapter call (H7): strategy choice is data-driven from the
          // resolved route's structured capabilities.
          const promptCachePlan = this.optimizePromptCacheForProvider(safeMessages, safeTools, providerName, modelName);
          if (this.isClaudeAgentSdkProvider(providerName)) {
            const adapter = createClaudeAgentSdkRuntimeFromEnv();
            const result = await adapter.chatDetailed(promptCachePlan.messages, promptCachePlan.tools, {
              providerName,
              ...(modelName ? { modelName } : {}),
              allowFallback: false,
              ...(options?.signal ? { signal: options.signal } : {}),
              ...(options?.toolPolicy ? { toolPolicy: options.toolPolicy } : {}),
              ...(options?.stream ? { stream: options.stream } : {}),
            });
            void circuit.recordSuccess(providerName);
            this.recordAttempt(attempts, {
              providerName,
              modelName,
              status: 'succeeded',
              fallback: providerName !== primaryProviderName || usingSecondary,
              durationMs: Date.now() - modelAttemptStartedAt,
            }, {
              options,
              requestedProviderName,
              primaryProviderName,
              fallbackAllowed,
            });
            const claudeResult = {
              ...result,
              metadata: this.mergeMetadata(
                result.metadata,
                egressGuardMetadata,
                promptCachePlan.metadata,
                this.buildProviderNativeCapabilityMetadata({
                  providerName,
                  modelName,
                  metadata: result.metadata,
                  content: result.response.content,
                }),
                usingSecondary ? { usedSecondaryModel: true, secondaryModelId } : undefined,
                {
                  userStackFallback: true,
                  fallbackAllowed,
                  circuitBreakers: circuit.snapshot(),
                },
              ),
              route: this.buildRouteReceipt({
                messages: promptCachePlan.messages,
                tools: promptCachePlan.tools,
                requestedProviderName,
                primaryProviderName,
                providerName,
                modelName,
                fallbackAllowed,
                providerChain,
                attempts,
              }),
            };
            await runPluginOsHook({
              event: 'llm.after_request',
              workspace: options?.workspace ?? null,
              context: {
                ok: true,
                providerName,
                modelName,
                durationMs: Date.now() - modelAttemptStartedAt,
              },
            });
            return claudeResult;
          }

          const provider = this.createProvider(providerName);
          const response = await this.chatProvider({
            provider,
            providerName,
            modelName,
            primaryProviderName,
            messages: promptCachePlan.messages,
            tools: promptCachePlan.tools,
            providerOptions: {
              ...(providerOptions || {}),
              ...(modelName ? { modelName } : {}),
            },
            options,
          });
          void circuit.recordSuccess(providerName);
          this.recordAttempt(attempts, {
            providerName,
            modelName,
            status: 'succeeded',
            fallback: providerName !== primaryProviderName || usingSecondary,
            durationMs: Date.now() - modelAttemptStartedAt,
          }, {
            options,
            requestedProviderName,
            primaryProviderName,
            fallbackAllowed,
          });
          const providerResult = {
            providerName,
            modelName,
            response,
            metadata: this.mergeMetadata(
              (response as unknown as { metadata?: Record<string, unknown> }).metadata,
              egressGuardMetadata,
              promptCachePlan.metadata,
              this.buildProviderNativeCapabilityMetadata({
                providerName,
                modelName,
                metadata: (response as unknown as { metadata?: Record<string, unknown> }).metadata,
                content: response.content,
              }),
              usingSecondary ? { usedSecondaryModel: true, secondaryModelId } : undefined,
              {
                userStackFallback: true,
                fallbackAllowed,
                circuitBreakers: circuit.snapshot(),
              },
            ),
            route: this.buildRouteReceipt({
              messages: promptCachePlan.messages,
              tools: promptCachePlan.tools,
              requestedProviderName,
              primaryProviderName,
              providerName,
              modelName,
              fallbackAllowed,
              providerChain,
              attempts,
            }),
          };
          await runPluginOsHook({
            event: 'llm.after_request',
            workspace: options?.workspace ?? null,
            context: {
              ok: true,
              providerName,
              modelName,
              durationMs: Date.now() - modelAttemptStartedAt,
            },
          });
          return providerResult;
        } catch (error: unknown) {
          lastError = error;
          if (this.isAbortError(error, options?.signal)) {
            this.recordAttempt(attempts, {
              providerName,
              modelName,
              status: 'failed',
              fallback: providerName !== primaryProviderName || usingSecondary,
              durationMs: Date.now() - modelAttemptStartedAt,
              error: 'llm_request_aborted',
            }, {
              options,
              requestedProviderName,
              primaryProviderName,
              fallbackAllowed,
            });
            throw this.toAbortError(error);
          }
          void circuit.recordFailure(providerName, error);
          this.recordAttempt(attempts, {
            providerName,
            modelName,
            status: 'failed',
            fallback: providerName !== primaryProviderName || usingSecondary,
            durationMs: Date.now() - modelAttemptStartedAt,
            error: this.errorMessage(error),
          }, {
            options,
            requestedProviderName,
            primaryProviderName,
            fallbackAllowed,
          });
          const hasMoreModels = modelIndex < modelAttempts.length - 1;
          const failure = this.failurePolicy.classify(error, {
            providerId: providerName,
            modelId: modelName,
            protocol: this.routeResolver.protocolFor(providerName),
          });
          const decision = this.failurePolicy.decideAttemptRetry(failure, fallbackAllowed);
          // Secondary model only for model-scoped / transient failure classes.
          if (hasMoreModels && decision.retryNextModel) {
            await this.abortableDelay(
              this.failurePolicy.retryDelayMs(failure, modelIndex + 1),
              options?.signal,
            );
            continue;
          }
          if (!fallbackAllowed || decision.surface) {
            // Fail closed: pinned hops and credential/aborted failures never hop providers.
            throw error;
          }
          if (hasMoreModels) {
            // Non-retryable model error on this provider: advance to the next provider.
            break;
          }
          // Continue to next provider in user stack
        }
      }
    }

    if (lastError instanceof Error) {
      await runPluginOsHook({
        event: 'llm.after_request',
        workspace: options?.workspace ?? null,
        context: {
          ok: false,
          error: lastError.message,
          attempts: attempts.length,
        },
      });
      throw lastError;
    }

    await runPluginOsHook({
      event: 'llm.after_request',
      workspace: options?.workspace ?? null,
      context: {
        ok: false,
        error: 'No LLM provider is available for this execution.',
        attempts: attempts.length,
      },
    });
    throw new Error('No LLM provider is available for this execution.');
  }

  /**
   * Canonical execution path: routes late, reuses the preserved
   * provider-chain loop, and returns a normalized response with the single
   * canonical route receipt. Errors surface as classified failures.
   */
  private async chatDetailedCanonical(
    messages: ChatMessage[],
    positionalTools: ToolDefinition[] | undefined,
    request: NormalizedModelRequest,
  ): Promise<CanonicalModelRuntimeResult> {
    const requestedRoute = this.routeResolver.resolve();
    let execution: LlmRuntimeResult;
    try {
      execution = await this.executeDetailed(messages, request.tools ?? positionalTools, toLegacyRunOptions(request));
    } catch (error) {
      throw this.canonicalExecutionError(error, requestedRoute);
    }
    const route = this.executedRoute(execution, requestedRoute);
    const declaredTools = request.tools ?? positionalTools;
    const { response } = this.toolCallMapper.map({
      response: execution.response,
      route,
      ...(declaredTools ? { declaredTools } : {}),
    });
    const finalResponse = this.applyStructuredOutputBoundary(response, route, request);
    const receipt = this.receiptMapper.toCanonicalReceipt(execution.route, route);
    const metadata = this.mergeMetadata(execution.metadata, {
      routeReceipt: receipt,
      capabilityEvidence: this.routeResolver.capabilityEvidence(route),
      contextPressure: this.recordContextPressure(request, route, finalResponse),
    });
    return {
      providerName: execution.providerName,
      modelName: execution.modelName,
      response: finalResponse,
      route,
      ...(metadata ? { metadata } : {}),
    };
  }

  /** Latest context-pressure snapshot for a session (diagnostics/surfaces). */
  public getContextPressureSnapshot(sessionId: string): ContextPressureSnapshot | null {
    return this.contextPressure.getSnapshot(sessionId);
  }

  /** All live context-pressure snapshots (one per tracked session). */
  public listContextPressureSnapshots(): ContextPressureSnapshot[] {
    return this.contextPressure.listSnapshots();
  }

  /**
   * Records the turn's token footprint against the route's context window so
   * every surface sharing this runtime sees the same pressure signal.
   * Returns null when no session or token usage is available (nothing to say).
   */
  private recordContextPressure(
    request: NormalizedModelRequest,
    route: ResolvedModelRoute,
    response: CanonicalModelRuntimeResult['response'],
  ): ContextPressureSnapshot | null {
    const sessionId = String(request.metadata.sessionId || '').trim();
    const inputTokens = response.tokens?.input || 0;
    const outputTokens = response.tokens?.output || 0;
    if (!sessionId || (inputTokens <= 0 && outputTokens <= 0)) {
      return null;
    }
    return this.contextPressure.recordTurn(sessionId, inputTokens, outputTokens, {
      modelId: route.modelId,
      ...(route.contextWindow ? { maxTokens: route.contextWindow } : {}),
    });
  }

  /**
   * Structured output boundary (certification limitation #4): validate/repair
   * canonical response content against the declared response format. No
   * response format means no boundary work.
   */
  private applyStructuredOutputBoundary(
    response: CanonicalModelRuntimeResult['response'],
    route: ResolvedModelRoute,
    request: NormalizedModelRequest,
  ): CanonicalModelRuntimeResult['response'] {
    if (!request.responseFormat) {
      return response;
    }
    const validation = this.structuredOutputBoundary.validate({
      content: response.content,
      responseFormat: request.responseFormat,
      providerId: route.providerId,
      modelId: route.modelId,
    });
    return {
      ...response,
      metadata: {
        ...response.metadata,
        repaired: response.metadata.repaired || validation.repaired,
        diagnostics: {
          ...(response.metadata.diagnostics ?? {}),
          structuredOutput: {
            schemaName: request.responseFormat.name ?? null,
            repaired: validation.repaired,
          },
        },
      },
    };
  }

  /** Canonical streaming: the same loop, projected through contract stream events. */
  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: NormalizedModelRequest,
  ): AsyncIterable<CanonicalModelStreamEvent> {
    const request: NormalizedModelRequest = isNormalizedModelRequest(options)
      ? options
      : {
          messages,
          ...(tools ? { tools } : {}),
          stream: true,
          metadata: { requestId: randomUUID(), surface: 'runtime' },
          contractVersion: NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION,
        };
    const requestedRoute = this.routeResolver.resolve();
    const queued: CanonicalModelStreamEvent[] = [];
    let wake: (() => void) | null = null;
    const settled: { done: boolean; result: LlmRuntimeResult | null; error: unknown } = {
      done: false,
      result: null,
      error: null,
    };
    const resume = (): void => {
      const pending = wake;
      wake = null;
      pending?.();
    };
    void this.executeDetailed(messages, request.tools ?? tools, {
      ...toLegacyRunOptions(request),
      stream: {
        mode: 'auto',
        onEvent: (event) => {
          // The canonical terminal event is synthesized from the final result.
          if (event.type !== 'done') {
            queued.push(this.toCanonicalStreamEvent(event));
          }
          return undefined;
        },
      },
    }).then(
      (result) => { settled.result = result; settled.done = true; resume(); },
      (error: unknown) => { settled.error = error; settled.done = true; resume(); },
    );
    for (;;) {
      while (queued.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        yield queued.shift()!;
      }
      if (settled.done) {
        break;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
        if (settled.done || queued.length > 0) {
          wake = null;
          resolve();
        }
      });
    }
    if (settled.error !== null) {
      throw this.canonicalExecutionError(settled.error, requestedRoute);
    }
    const result = settled.result;
    if (!result) {
      throw new Error('Canonical stream finished without a model result.');
    }
    const route = this.executedRoute(result, requestedRoute);
    const declaredTools = request.tools ?? tools;
    const { response } = this.toolCallMapper.map({
      response: result.response,
      route,
      ...(declaredTools ? { declaredTools } : {}),
    });
    const streamResponse = this.applyStructuredOutputBoundary(response, route, request);
    const receipt = this.receiptMapper.toCanonicalReceipt(result.route, route);
    yield {
      type: 'done',
      done: true,
      response: streamResponse,
      metadata: {
        routeReceiptId: route.routeReceiptId,
        routeReceipt: receipt,
        providerName: result.providerName,
        modelName: result.modelName,
        contextPressure: this.recordContextPressure(request, route, streamResponse),
      },
    };
  }

  private toCanonicalStreamEvent(event: LlmRuntimeStreamEvent): CanonicalModelStreamEvent {
    return {
      type: event.type,
      ...(typeof event.delta === 'string' ? { delta: event.delta } : {}),
      ...(typeof event.accumulated === 'string' ? { accumulated: event.accumulated } : {}),
      ...(typeof event.chunkIndex === 'number' ? { chunkIndex: event.chunkIndex } : {}),
      metadata: {
        ...((typeof event.metadata === 'object' && event.metadata !== null)
          ? event.metadata as Record<string, unknown>
          : {}),
        ...(event.toolCallDelta ? { toolCallDelta: event.toolCallDelta } : {}),
        providerName: event.providerName,
        modelName: event.modelName,
        fallback: event.fallback,
        native: event.native,
      },
    };
  }

  /** The route for the provider/model that actually served the call. */
  private executedRoute(execution: LlmRuntimeResult, requestedRoute: ResolvedModelRoute): ResolvedModelRoute {
    const executedModelId = String(execution.modelName || '').trim();
    if (
      execution.providerName === requestedRoute.providerId
      && (!executedModelId || executedModelId === requestedRoute.modelId)
    ) {
      return requestedRoute;
    }
    try {
      return this.routeResolver.resolve({
        providerName: execution.providerName,
        ...(executedModelId ? { modelName: executedModelId } : {}),
      });
    } catch {
      // Providers without canonical route metadata (bespoke SDK transports)
      // keep the requested route; the receipt still records what executed.
      return requestedRoute;
    }
  }

  private canonicalExecutionError(error: unknown, route: ResolvedModelRoute): unknown {
    if (error instanceof RuntimeModelFailureError) {
      return error;
    }
    if (this.isAbortError(error)) {
      // Caller cancellation is not a provider failure: preserve the AbortError shape.
      return error;
    }
    return this.failurePolicy.toError(this.failurePolicy.classify(error, {
      providerId: route.providerId,
      modelId: route.modelId,
      protocol: route.protocol,
      route,
    }));
  }

  private resolveSecondaryModelId(_options?: LlmRunOptions): string | null {
    const selection = resolveUserProviderSelection({});
    const fromSelection = String(selection.secondaryModelId || '').trim();
    if (fromSelection) return fromSelection;
    const fromConfig = String((config as { secondaryModelId?: string }).secondaryModelId || '').trim();
    return fromConfig || null;
  }

  private recordAttempt(
    attempts: LlmRuntimeProviderAttempt[],
    attempt: {
      providerName: string;
      modelName: string | null;
      status: LlmRuntimeTelemetryAttemptStatus;
      fallback: boolean;
      durationMs: number;
      error?: string;
    },
    context: {
      options?: LlmRunOptions;
      requestedProviderName: string;
      primaryProviderName: string;
      fallbackAllowed: boolean;
    },
  ): void {
    const normalizedAttempt: LlmRuntimeProviderAttempt = {
      ...attempt,
      durationMs: Math.max(0, Math.round(attempt.durationMs)),
    };
    attempts.push(normalizedAttempt);
    defaultLlmRuntimeTelemetryService.recordAttempt({
      ...normalizedAttempt,
      requestedProviderName: context.requestedProviderName,
      primaryProviderName: context.primaryProviderName,
      fallbackAllowed: context.fallbackAllowed,
      surface: context.options?.telemetry?.surface || 'runtime',
      runId: context.options?.telemetry?.runId || null,
      traceId: context.options?.telemetry?.traceId || null,
      sessionId: context.options?.telemetry?.sessionId || null,
    });
  }

  private buildRouteReceipt(input: {
    messages: ChatMessage[];
    tools?: ToolDefinition[];
    requestedProviderName: string;
    primaryProviderName: string;
    providerName: string;
    modelName: string | null;
    fallbackAllowed: boolean;
    providerChain: string[];
    attempts: LlmRuntimeProviderAttempt[];
  }): LlmRuntimeRouteReceipt {
    return {
      source: 'LlmRuntimeService',
      requestedProviderName: input.requestedProviderName,
      primaryProviderName: input.primaryProviderName,
      providerName: input.providerName,
      modelName: input.modelName,
      fallbackAllowed: input.fallbackAllowed,
      fallbackUsed:
        input.providerName !== input.primaryProviderName
        || input.attempts.some((attempt) => attempt.fallback === true && attempt.status === 'succeeded'),
      providerChain: input.providerChain,
      attempts: input.attempts.map((attempt) => ({ ...attempt })),
      request: {
        messageCount: input.messages.length,
        toolCount: input.tools?.length || 0,
        inputChars: input.messages.reduce((total, message) => total + String(message.content || '').length, 0),
      },
    };
  }

  /**
   * Prompt-cache optimization for one provider/model attempt (H7 wiring).
   * Runs on the prompt build path BEFORE the adapter call; the strategy is
   * resolved from the route's structured capabilities through the optimizer's
   * data-driven protocol registry. Pass-through keeps the prompt untouched.
   */
  private optimizePromptCacheForProvider(
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    providerName: string,
    modelName: string | null,
  ): {
    messages: ChatMessage[];
    tools: ToolDefinition[] | undefined;
    metadata?: Record<string, unknown>;
  } {
    const partition = this.buildPromptCacheTierPartition(messages, tools);
    const context = this.resolvePromptCacheContext(providerName, modelName);
    let optimized: OptimizedPromptCacheResult;
    try {
      optimized = this.promptCacheOptimizer.optimize(partition, context);
    } catch (error: unknown) {
      // Fail-open: caching is an optimization, never a correctness gate — but
      // never silently: the degradation is logged with the cause.
      logger.warn('[Llm Runtime] Prompt cache optimization failed; sending unoptimized prompt', {
        providerName,
        modelName,
        error: this.errorMessage(error),
      });
      return { messages, tools };
    }
    if (optimized.strategyKind === 'pass-through') {
      // No real cache support reported: the prompt is passed through verbatim.
      return { messages, tools };
    }
    const savings = this.promptCacheOptimizer.calculateSavings(optimized, {
      provider: providerName,
      ...(modelName ? { modelId: modelName } : {}),
    });
    logger.info('[Llm Runtime] Prompt cache strategy applied', {
      providerName,
      modelName,
      strategy: optimized.strategyKind,
      cacheControlPoints: optimized.cacheControlPoints,
      estimatedSavingsUsd: savings.estimatedSavingsUsd,
    });
    return {
      messages: optimized.messages,
      tools: optimized.tools,
      metadata: {
        promptCache: {
          strategy: optimized.strategyKind,
          cacheControlPoints: optimized.cacheControlPoints,
          prefixTokens: optimized.estimatedPrefixTokens,
          dynamicTokens: optimized.estimatedDynamicTokens,
          estimatedSavingsUsd: savings.estimatedSavingsUsd,
          ...(optimized.cacheKeyCandidate ? { cacheKeyCandidate: optimized.cacheKeyCandidate } : {}),
        },
      },
    };
  }

  /** Splits a sanitized message list into the canonical prompt cache tiers. */
  private buildPromptCacheTierPartition(
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
  ): PromptCacheTierPartition {
    const leadingSystemContents: string[] = [];
    let cursor = 0;
    while (cursor < messages.length && messages[cursor].role === 'system') {
      leadingSystemContents.push(String(messages[cursor].content || ''));
      cursor += 1;
    }
    const conversation = messages.slice(cursor);
    const ephemeralTurn = conversation.length > 0 ? conversation[conversation.length - 1] : undefined;
    const conversationHistory = conversation.length > 1 ? conversation.slice(0, -1) : [];
    return {
      tierA_systemInstruction: leadingSystemContents.join('\n\n'),
      ...(tools ? { tierB_canonicalTools: tools } : {}),
      ...(conversationHistory.length > 0 ? { tierD_conversationHistory: conversationHistory } : {}),
      ...(ephemeralTurn ? { tierE_ephemeralTurn: ephemeralTurn } : {}),
    };
  }

  /**
   * Structured cache context for the optimizer: the resolved route's protocol
   * and promptCaching capability. Route failures degrade to pass-through with
   * a logged warn (providers without canonical route metadata cannot report
   * real cache support).
   */
  private resolvePromptCacheContext(
    providerName: string,
    modelName: string | null,
  ): {
    provider: string;
    modelId?: string;
    protocol?: string;
    supportsPromptCache?: boolean;
  } {
    try {
      const route = this.routeResolver.resolve({
        ...(providerName ? { providerName } : {}),
        ...(modelName ? { modelName } : {}),
      });
      return {
        provider: providerName,
        ...(modelName ? { modelId: modelName } : {}),
        protocol: route.protocol,
        supportsPromptCache: route.capabilities.promptCaching === true,
      };
    } catch (error: unknown) {
      logger.warn('[Llm Runtime] Prompt cache route resolution failed; pass-through selected', {
        providerName,
        modelName,
        error: this.errorMessage(error),
      });
      return {
        provider: providerName,
        ...(modelName ? { modelId: modelName } : {}),
        supportsPromptCache: false,
      };
    }
  }

  public isProviderAvailable(name: string): boolean {
    let normalized: string;
    try {
      normalized = this.normalizeProviderName(name);
    } catch {
      return false;
    }
    const plugin = getProviderPlugin(normalized);
    if (plugin) {
      // Plugins own their client and self-declare availability; the runtime
      // still owns policy and receipts.
      return plugin.isAvailable ? plugin.isAvailable() : true;
    }
    if (normalized === 'aigateway') {
      return this.isAIGatewayAvailable();
    }
    if (isProviderConfigured(normalized)) {
      return true;
    }
    return this.isProviderFactoryRouteAvailable(normalized);
  }

  private isProviderFactoryRouteAvailable(providerName: string): boolean {
    try {
      const target = ProviderFactory.resolveRuntimeTarget(providerName);
      if (!target.runtimeSupported) {
        return false;
      }
      if (target.adapterKind === 'local_openai_compatible') {
        return Boolean(target.baseUrl);
      }
      if (
        target.adapterKind === 'openai_compatible'
        || target.adapterKind === 'anthropic_compatible'
        || target.adapterKind === 'gateway'
      ) {
        return Boolean(target.baseUrl && target.apiKey);
      }
      return false;
    } catch (error: unknown) {logger.warn('[Llm Runtime] operation failed', error); return false; }
  }

  private isAIGatewayAvailable(): boolean {
    const configuredBaseUrl = String(config.AIGatewayBaseUrl || '').trim();
    if (!configuredBaseUrl) {
      return false;
    }

    const localGatewayBaseUrl = String(config.zavorthAIGatewayGatewayBaseUrl || '').trim();
    if (!localGatewayBaseUrl || this.normalizeUrl(configuredBaseUrl) !== this.normalizeUrl(localGatewayBaseUrl)) {
      return true;
    }

    const snapshot = this.readAIGatewayHealthSnapshot();
    if (!snapshot?.ready || !snapshot?.running) {
      return false;
    }

    const checkedAtMs = Date.parse(String(snapshot.checkedAt || ''));
    if (!Number.isFinite(checkedAtMs)) {
      return false;
    }

    return (Date.now() - checkedAtMs) <= AIGATEWAY_STATUS_MAX_AGE_MS;
  }

  private readAIGatewayHealthSnapshot(): AIGatewayHealthSnapshot | null {
    try {
      const statusFile = String(config.AIGatewayGatewayStatusFile || '').trim();
      if (!statusFile || !fs.existsSync(statusFile)) {
        return null;
      }

      const raw = fs.readFileSync(statusFile, 'utf8');
      return JSON.parse(raw) as AIGatewayHealthSnapshot;
    } catch (error: unknown) {logger.warn('[Llm Runtime] JSON parse failed', error); return null; }
  }

  private createProvider(name: string): ILlmProvider {
    return ProviderFactory.create(name);
  }

  private async chatProvider(input: {
    provider: ILlmProvider;
    providerName: string;
    modelName: string | null;
    primaryProviderName: string;
    messages: ChatMessage[];
    tools?: ToolDefinition[];
    providerOptions?: ProviderChatOptions;
    options?: LlmRunOptions;
  }): Promise<LlmResponse> {
    if (
      input.options?.stream?.mode !== 'off'
      && input.options?.stream?.onEvent
      && input.provider.streamChat
    ) {
      return this.collectProviderStream(input);
    }

    return input.provider.chat(input.messages, input.tools, input.providerOptions);
  }

  private async collectProviderStream(input: {
    provider: ILlmProvider;
    providerName: string;
    modelName: string | null;
    primaryProviderName: string;
    messages: ChatMessage[];
    tools?: ToolDefinition[];
    providerOptions?: ProviderChatOptions;
    options?: LlmRunOptions;
  }): Promise<LlmResponse> {
    let finalResponse: LlmResponse | null = null;
    let accumulated = '';
    let chunkIndex = 0;
    const fallback = input.providerName !== input.primaryProviderName;
    const stream = input.provider.streamChat!(
      input.messages,
      input.tools,
      input.providerOptions,
    );

    for await (const event of stream) {
      if (typeof event.accumulated === 'string') {
        accumulated = event.accumulated;
      }
      if (event.type === 'delta') {
        chunkIndex = event.chunkIndex || chunkIndex + 1;
      }
      if (event.response) {
        finalResponse = event.response;
      }
      await this.emitStreamEvent(input.options, {
        ...event,
        chunkIndex: event.chunkIndex || chunkIndex,
        providerName: input.providerName,
        modelName: input.modelName,
        fallback,
        native: true,
        metadata: {
          ...(event.metadata || {}),
          providerNativeTokenStreaming: true,
          providerNativeStreamProvider: input.providerName,
          providerNativeStreamModel: input.modelName,
        },
      });
    }

    if (finalResponse) {
      return {
        ...finalResponse,
        metadata: this.mergeMetadata(finalResponse.metadata, {
          providerNativeTokenStreaming: true,
          providerNativeStreamProvider: input.providerName,
          providerNativeStreamModel: input.modelName,
        }),
      };
    }

    return {
      content: accumulated || null,
      toolCalls: [],
      finishReason: 'stop',
      metadata: {
        providerNativeTokenStreaming: true,
        providerNativeStreamProvider: input.providerName,
        providerNativeStreamModel: input.modelName,
      },
    };
  }

  private async emitStreamEvent(
    options: LlmRunOptions | undefined,
    event: LlmRuntimeStreamEvent,
  ): Promise<void> {
    await options?.stream?.onEvent?.(event);
  }

  private mergeMetadata(
    ...items: Array<Record<string, unknown> | undefined>
  ): Record<string, unknown> | undefined {
    const present = items.filter((item): item is Record<string, unknown> => Boolean(item));
    if (present.length === 0) {
      return undefined;
    }
    return Object.assign({}, ...present);
  }

  private buildProviderNativeCapabilityMetadata(input: {
    providerName: string;
    modelName: string | null;
    metadata?: Record<string, unknown>;
    content?: string | null;
  }): Record<string, unknown> | undefined {
    const summary = PROVIDER_NATIVE_CAPABILITY_MATRIX.summarizeMetadata(input);
    const assessments = Array.isArray(summary.assessments) ? summary.assessments : [];
    const hasNativeTokenStreaming = input.metadata?.providerNativeTokenStreaming === true;
    if (assessments.length === 0 && !hasNativeTokenStreaming) {
      return undefined;
    }
    return {
      providerNativeCapabilityMatrix: summary,
    };
  }

  private isClaudeAgentSdkProvider(providerName: string): boolean {
    const normalized = this.normalizeProviderName(providerName).replaceAll('_', '-');
    return normalized === 'claude-agent-sdk';
  }

  private resolveProviderChatOptions(
    providerName: string,
    primaryProviderName: string,
    options?: LlmRunOptions,
  ): ProviderChatOptions | undefined {
    const requestedModelName = String(options?.modelName || '').trim();
    let modelName = requestedModelName;

    // Never reuse a provider-specific model override on a different fallback provider.
    if (
      requestedModelName
      && this.normalizeProviderName(providerName) !== this.normalizeProviderName(primaryProviderName)
    ) {
      modelName = this.getDefaultProviderModel(providerName);
    }

    if (!modelName) {
      modelName = this.getDefaultProviderModel(providerName);
    }

    if (!modelName) {
      return undefined;
    }

    return {
      modelName,
      ...(options?.providerNativeTools?.length ? { providerNativeTools: options.providerNativeTools } : {}),
      ...(options?.signal ? { signal: options.signal } : {}),
      ...(options?.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
      ...(options?.reasoningEffort ? { reasoningEffort: options.reasoningEffort } : {}),
      ...(options?.maxTokens ? { maxTokens: options.maxTokens } : {}),
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
    };
  }

  private getDefaultProviderModel(providerName: string): string {
    const normalized = this.normalizeProviderName(providerName);
    const resolved = resolveProviderDefaultModel(normalized);
    if (resolved) {
      return resolved;
    }
    return this.getProviderFactoryDefaultModel(normalized);
  }

  private getProviderFactoryDefaultModel(providerName: string): string {
    try {
      return ProviderFactory.resolveRuntimeTarget(providerName).modelName || '';
    } catch (error: unknown) {logger.warn('[Llm Runtime] operation failed', error); return ''; }
  }

  /**
   * User-stack hops: primary, secondary model, and user/option fallbacks.
   * Never injects product catalog providers.
   */
  private resolveUserStackHops(
    options?: LlmRunOptions,
    fallbackAllowed = true,
  ): UserStackProviderHop[] {
    let preferredProvider: string;
    try {
      preferredProvider = this.normalizeProviderName(
        options?.providerName || this.getPreferredProviderName(),
      );
    } catch {
      preferredProvider = this.normalizeProviderName(options?.providerName || '');
    }

    const hops = resolveUserStackProviderChain({
      requestedProviderName: preferredProvider || options?.providerName || null,
      requestedModelName: options?.modelName || null,
      optionFallbackOrder: fallbackAllowed ? (options?.fallbackOrder || null) : null,
      selection: resolveUserProviderSelection({
        requestedProviderId: preferredProvider || null,
      }),
      normalizeProviderName: (n) => this.normalizeProviderName(n),
    });

    if (!fallbackAllowed) {
      return hops.slice(0, 1);
    }

    // If user has no selection fallbacks, still try DEFAULT_FALLBACK_ORDER only when
    // explicitly configured (empty by product policy).
    if (hops.length <= 1 && DEFAULT_FALLBACK_ORDER.length > 0 && preferredProvider) {
      for (const entry of DEFAULT_FALLBACK_ORDER) {
        const name = this.normalizeProviderName(entry);
        if (name && name !== preferredProvider && !hops.some((h) => h.providerName === name)) {
          hops.push({
            providerName: name,
            modelName: null,
            source: 'options',
          });
        }
      }
    }

    if (hops.length === 0 && preferredProvider) {
      return [{
        providerName: preferredProvider,
        modelName: options?.modelName || null,
        source: 'request',
      }];
    }
    return hops;
  }

  private resolveModelAttemptsForProvider(
    hops: UserStackProviderHop[],
    providerName: string,
    primaryProviderName: string,
    requestModelName: string | null,
    resolvedDefaultModelName: string | null,
    secondaryModelId: string | null,
  ): Array<string | null> {
    return orderProviderModelAttempts({
      isPrimaryHop:
        this.normalizeProviderName(providerName) === this.normalizeProviderName(primaryProviderName),
      requestModelName,
      resolvedDefaultModelName,
      secondaryModelId,
      hopModels: modelsForProvider(
        hops,
        providerName,
        (n) => this.normalizeProviderName(n),
      ),
    });
  }

  private normalizeProviderName(name: string): string {
    return ProviderFactory.normalizeProviderName(name);
  }

  private errorMessage(error: unknown): string {
    return redactSensitiveText(error instanceof Error ? error.message : String(error || 'unknown error'));
  }

  /** Bounded, abort-aware retry sleep: abort wins immediately over the backoff wait. */
  private async abortableDelay(ms: number, signal?: AbortSignal | null): Promise<void> {
    if (ms <= 0) {
      this.throwIfAborted(signal);
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, ms);
      const onAbort = (): void => {
        cleanup();
        reject(this.toAbortError(signal?.reason));
      };
      const cleanup = (): void => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };
      if (signal) {
        if (signal.aborted) {
          cleanup();
          reject(this.toAbortError(signal.reason));
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }

  private throwIfAborted(signal?: AbortSignal | null): void {
    if (!signal?.aborted) {
      return;
    }
    throw this.toAbortError(signal.reason);
  }

  private isAbortError(error: unknown, signal?: AbortSignal | null): boolean {
    if (signal?.aborted) {
      return true;
    }
    if (!error || typeof error !== 'object') {
      return false;
    }
    const record = error as { name?: unknown; code?: unknown; message?: unknown };
    const message = String(record.message || '').toLowerCase();
    return String(record.name || '') === 'AbortError'
      || String(record.code || '') === 'ABORT_ERR'
      || message.includes('aborted')
      || message.includes('aborterror');
  }

  private toAbortError(error: unknown): Error {
    if (error instanceof Error && this.isAbortError(error)) {
      return error;
    }
    const abortError = new Error('LLM request aborted.');
    abortError.name = 'AbortError';
    if (error !== undefined) {
      (abortError as Error & { cause?: unknown }).cause = error;
    }
    return abortError;
  }

  private normalizeUrl(url: string): string {
    const trimmed = String(url || '').trim().toLowerCase();
    let end = trimmed.length;
    while (end > 0 && trimmed[end - 1] === '/') {
      end--;
    }
    return trimmed.substring(0, end);
  }

  private router: LLMRouterService | null = null;

  /**
   * Access the centralized tier-based intelligent LLM router.
   */
  public getRouter(): LLMRouterService {
    if (!this.router) {
      this.router = new LLMRouterService();
      try {
        const catalog = DynamicModelCatalogService.loadCatalog();
        this.router.importFromDynamicCatalog(catalog);
      } catch (error: unknown) {
        logger.warn('[Llm Runtime] Dynamic catalog not loaded for router', error);
      }
    }
    return this.router;
  }

  /**
   * Route a task dynamically based on quality tier, latency, and cost prediction.
   */
  public routeTask(
    taskType: string,
    options?: {
      required_capabilities?: string[];
      max_cost?: number;
      prefer_speed?: boolean;
      prefer_quality?: boolean;
      exclude_providers?: string[];
      context_tokens_needed?: number;
    },
  ): RoutingDecision {
    return this.getRouter().route(taskType, options);
  }
}
