/**
 * LLM runtime contracts.
 *
 * Public types of the canonical LLM runtime (run options, stream events,
 * route receipts, results), the honest model-attempt ordering rule, the
 * normalized-request detection helpers and the execution context/host shapes
 * shared by the decomposed runtime modules.
 */

import type { TaskRouteEffort } from '../../../../../contracts/runtime/TaskRouteContract.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../../domain/ports/ILanguageModelProvider.js';
import type {
  CanonicalModelRuntime,
  NormalizedModelRequest,
  CanonicalProviderEvent,
  CanonicalEventQuery,
  CanonicalEventAggregation,
  ProviderAttemptKind,
} from '../../../../../contracts/runtime/model/index.js';
import { NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION } from '../../../../../contracts/runtime/model/index.js';
import type { MiddlewareChainPort } from '../../../../../contracts/middleware/ZavorthMiddlewareChainContract.js';
import type { RuntimeRouteResolver } from '../RuntimeRouteResolver.js';
import type { RuntimeFailurePolicy } from '../RuntimeFailurePolicy.js';
import type { RuntimeReceiptMapper } from '../RuntimeReceiptMapper.js';
import type { NormalizedToolCallMapper } from '../NormalizedToolCallMapper.js';
import type { StructuredOutputBoundary } from '../StructuredOutputBoundary.js';
import type { ContextPressureTelemetryService } from '../../../../../domain/observability/diagnostics/ContextPressureTelemetryService.js';
import type { UniversalPromptCacheOptimizerService } from '../../../application/services/UniversalPromptCacheOptimizerService.js';
import type { SessionTokenMeter } from '../../../../../domain/execution/infrastructure/sessions/SessionTokenMeter.js';
import type { FabricResilienceRuntime } from '../../fabric/FabricResilienceRuntime.js';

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
  reasoningEffort?: TaskRouteEffort;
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
  /** Per-session token collector; defaults to an in-memory meter without an audit log. */
  tokenMeter?: SessionTokenMeter;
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
  /**
   * Canonical provider event capture — ADR-010 single authority.
   * When provided, every real provider attempt is captured as a canonical event.
   * Circuit/availability skips do not create events.
   */
  canonicalEventCapture?: CanonicalEventCapturePort;
};

/** Input shape of the provider-facing chat dispatch (host seam). */
export type LlmRuntimeProviderChatInput = {
  provider: ILlmProvider;
  providerName: string;
  modelName: string | null;
  primaryProviderName: string;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  providerOptions?: ProviderChatOptions;
  options?: LlmRunOptions;
};

/**
 * Provider seams the runtime loop calls through the owning service instance
 * (late-bound), so instance-level overrides (tests, composition) are honored.
 */
export type LlmRuntimeExecutionHost = {
  isProviderAvailable(name: string): boolean;
  createProvider(name: string): ILlmProvider;
  chatProvider(input: LlmRuntimeProviderChatInput): Promise<LlmResponse>;
};

/**
 * Canonical provider event capture port — ADR-010 single authority.
 * Captures every real outbound provider attempt as a canonical event.
 * Circuit/availability skips are NOT provider requests and do not create events.
 */
export type CanonicalEventCapturePort = {
  /** Capture a provider attempt as a canonical event. Returns the event ID. */
  captureEvent(event: Omit<CanonicalProviderEvent, 'sourceEventId'>): Promise<string>;
  /** Update an in-flight event when the provider responds (success or failure). */
  completeEvent(sourceEventId: string, update: {
    status: 'succeeded' | 'failed';
    providerRequestId?: string;
    tokens?: CanonicalProviderEvent['tokens'];
    cost?: CanonicalProviderEvent['cost'];
    completedAt: string;
    durationMs: number;
    error?: string;
  }): Promise<void>;
};

/**
 * Full execution context handed to the decomposed runtime modules. Built once
 * by the facade service; the host functions late-bind to the instance.
 */
export type LlmRuntimeExecutionContext = LlmRuntimeExecutionHost & {
  readonly preferredProviderName?: string;
  readonly routeResolver: RuntimeRouteResolver;
  readonly failurePolicy: RuntimeFailurePolicy;
  readonly receiptMapper: RuntimeReceiptMapper;
  readonly toolCallMapper: NormalizedToolCallMapper;
  readonly structuredOutputBoundary: StructuredOutputBoundary;
  readonly contextPressure: ContextPressureTelemetryService;
  readonly tokenMeter: SessionTokenMeter;
  readonly promptCacheOptimizer: UniversalPromptCacheOptimizerService;
  readonly defaultAllowFallback: boolean;
  readonly middlewareChain: MiddlewareChainPort | null;
  /**
   * Fabric resilience trio (breaker + telemetry + advisory failover
   * resolver). When absent the execution loop resolves the composition-root
   * singleton itself, mirroring the hot-path breaker pattern. Everything the
   * loop does with it is advisory/telemetry only — `failurePolicy` stays the
   * sole retry and fallback authority.
   */
  readonly fabricResilience?: FabricResilienceRuntime;
  /**
   * Canonical provider event capture — ADR-010 single authority.
   * When present, every real provider attempt is captured as a canonical event.
   * Circuit/availability skips do not create events.
   */
  readonly canonicalEventCapture?: CanonicalEventCapturePort;
};

/** Runtime-shape check for the canonical normalized model request. */
export function isNormalizedModelRequest(value: unknown): value is NormalizedModelRequest {
  return typeof value === 'object'
    && value !== null
    && (value as { contractVersion?: unknown }).contractVersion === NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION;
}

/** Projects a normalized request onto the legacy run-options surface. */
export function toLegacyRunOptions(request: NormalizedModelRequest): LlmRunOptions {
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

export type {
  CanonicalModelRuntime,
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  ProviderChatOptions,
  ToolDefinition,
  CanonicalProviderEvent,
  CanonicalEventQuery,
  CanonicalEventAggregation,
  ProviderAttemptKind,
};
