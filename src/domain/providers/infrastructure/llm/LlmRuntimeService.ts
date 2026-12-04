/**
 * Canonical LLM runtime facade.
 *
 * Thin composition and routing entry over the focused runtime-service modules:
 *   - `runtime-service/LlmRuntimeContracts.ts`           - public types + host/context shapes
 *   - `runtime-service/LlmRuntimeProviderSupport.ts`     - provider naming/selection/availability
 *   - `runtime-service/LlmRuntimeAttemptTelemetry.ts`    - attempts, receipts, metadata
 *   - `runtime-service/LlmRuntimeProviderStream.ts`      - provider-native stream collection
 *   - `runtime-service/LlmRuntimeExecutionLoop.ts`       - the provider-chain execution loop
 *   - `runtime-service/LlmRuntimeCanonicalExecution.ts`  - canonical normalized path + streaming
 *
 * The facade owns construction (route resolver, failure policy, mappers,
 * boundaries, optimizer, middleware) and builds one execution context whose
 * provider seams (isProviderAvailable/createProvider/chatProvider) late-bind
 * to the instance so overrides stay in effect. The public surface is pinned
 * with explicit re-exports.
 */

import { randomUUID } from 'crypto';
import {
  CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION,
  type CanonicalModelRuntime,
  type ModelCapabilities,
  type CapabilityEvidence,
  type ResolvedModelRoute,
  type RuntimeRouteInput,
  type NormalizedModelRequest,
  type LlmRuntimeResult as CanonicalModelRuntimeResult,
  type LlmRuntimeStreamEvent as CanonicalModelStreamEvent,
} from '../../../../contracts/runtime/model/index.js';
import type { MiddlewareChainPort } from '../../../../contracts/middleware/ZavorthMiddlewareChainContract.js';
import { RuntimeRouteResolver } from './RuntimeRouteResolver.js';
import { RuntimeFailurePolicy } from './RuntimeFailurePolicy.js';
import { RuntimeReceiptMapper } from './RuntimeReceiptMapper.js';
import { NormalizedToolCallMapper } from './NormalizedToolCallMapper.js';
import { StructuredOutputBoundary } from './StructuredOutputBoundary.js';
import { ContextPressureTelemetryService, type ContextPressureSnapshot } from '../../../../domain/observability/diagnostics/ContextPressureTelemetryService.js';
import { SessionTokenMeter } from '../../../../domain/execution/infrastructure/sessions/SessionTokenMeter.js';
import { UniversalPromptCacheOptimizerService } from '../../application/services/UniversalPromptCacheOptimizerService.js';
import { LLMRouterService, type RoutingDecision } from '../../../../domain/providers/infrastructure/adapters/LLMRouterService.js';
import { DynamicModelCatalogService } from '../../../../domain/providers/catalog/DynamicModelCatalogService.js';
import { logger } from '../../../../logger.js';
import { ProviderFactory } from '../adapters/ProviderFactory.js';
import type { ILlmProvider, ChatMessage, LlmResponse, ToolDefinition } from '../../domain/ports/ILanguageModelProvider.js';

import type {
  LlmRuntimeExecutionContext,
  LlmRuntimeProviderChatInput,
  LlmRuntimeResult,
  LlmRuntimeServiceDeps,
  LlmRunOptions,
  CanonicalEventCapturePort,
} from './runtime-service/LlmRuntimeContracts.js';
import { isNormalizedModelRequest } from './runtime-service/LlmRuntimeContracts.js';
import {
  getLlmPreferredProviderName,
  isLlmProviderAvailable,
} from './runtime-service/LlmRuntimeProviderSupport.js';
import { chatViaProvider } from './runtime-service/LlmRuntimeProviderStream.js';
import { executeLlmRuntimeDetailed } from './runtime-service/LlmRuntimeExecutionLoop.js';
import {
  executeLlmRuntimeCanonical,
  streamLlmRuntimeChat,
} from './runtime-service/LlmRuntimeCanonicalExecution.js';

export type {
  LlmRunOptions,
  LlmRuntimeStreamEvent,
  LlmRuntimeToolPolicyContext,
  LlmRuntimeProviderAttempt,
  LlmRuntimeRouteReceipt,
  LlmRuntimeResult,
  ProviderModelAttemptOrderInput,
  LlmRuntimeServiceDeps,
} from './runtime-service/LlmRuntimeContracts.js';
export { orderProviderModelAttempts } from './runtime-service/LlmRuntimeContracts.js';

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
  private readonly tokenMeter: SessionTokenMeter;
  private readonly promptCacheOptimizer: UniversalPromptCacheOptimizerService;
  private readonly defaultAllowFallback: boolean;
  private readonly middlewareChain: MiddlewareChainPort | null;
  private readonly executionContext: LlmRuntimeExecutionContext;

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
    this.tokenMeter = deps.tokenMeter ?? new SessionTokenMeter();
    this.promptCacheOptimizer = deps.promptCacheOptimizer ?? new UniversalPromptCacheOptimizerService();
    this.defaultAllowFallback = deps.defaultAllowFallback !== false;
    this.middlewareChain = deps.middlewareChain ?? null;
    // Provider seams late-bind through the instance so overrides stay in effect.
    this.executionContext = {
      preferredProviderName: this.preferredProviderName,
      routeResolver: this.routeResolver,
      failurePolicy: this.failurePolicy,
      receiptMapper: this.receiptMapper,
      toolCallMapper: this.toolCallMapper,
      structuredOutputBoundary: this.structuredOutputBoundary,
      contextPressure: this.contextPressure,
      tokenMeter: this.tokenMeter,
      promptCacheOptimizer: this.promptCacheOptimizer,
      defaultAllowFallback: this.defaultAllowFallback,
      middlewareChain: this.middlewareChain,
      canonicalEventCapture: deps.canonicalEventCapture,
      isProviderAvailable: (name: string) => this.isProviderAvailable(name),
      createProvider: (name: string) => this.createProvider(name),
      chatProvider: (input: LlmRuntimeProviderChatInput) => this.chatProvider(input),
    };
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
    return getLlmPreferredProviderName(this.preferredProviderName);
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
      return executeLlmRuntimeCanonical(this.executionContext, messages, tools, options);
    }
    return executeLlmRuntimeDetailed(this.executionContext, messages, tools, options);
  }

  /** Canonical streaming: the same loop, projected through contract stream events. */
  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: NormalizedModelRequest,
  ): AsyncIterable<CanonicalModelStreamEvent> {
    yield* streamLlmRuntimeChat(this.executionContext, messages, tools, options);
  }

  /** Latest context-pressure snapshot for a session (diagnostics/surfaces). */
  public getContextPressureSnapshot(sessionId: string): ContextPressureSnapshot | null {
    return this.contextPressure.getSnapshot(sessionId);
  }

  /** All live context-pressure snapshots (one per tracked session). */
  public listContextPressureSnapshots(): ContextPressureSnapshot[] {
    return this.contextPressure.listSnapshots();
  }

  /** Per-session token summaries collected by this runtime (diagnostics/surfaces). */
  public getTokenMeter(): SessionTokenMeter {
    return this.tokenMeter;
  }

  public isProviderAvailable(name: string): boolean {
    return isLlmProviderAvailable(name);
  }

  private createProvider(name: string): ILlmProvider {
    return ProviderFactory.create(name);
  }

  private async chatProvider(input: LlmRuntimeProviderChatInput): Promise<LlmResponse> {
    return chatViaProvider(input);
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
