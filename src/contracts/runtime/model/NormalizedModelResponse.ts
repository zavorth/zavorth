/**
 * Canonical normalized model response contract.
 *
 * `NormalizedModelResponse` is the single internal result shape for model
 * calls. Native tool calls and emulated tool calls must both normalize to
 * this format before reaching the agent loop, so downstream consumers never
 * care how the tool call was produced.
 */
import { CONTRACTS } from '../../registry.js';
import type { ToolCall } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';

export const NORMALIZED_MODEL_RESPONSE_CONTRACT_VERSION = CONTRACTS.NORMALIZED_MODEL_RESPONSE;

export type FinishReason =
  | 'stop'
  | 'length'
  | 'tool_calls'
  | 'content_filter'
  | 'error';

/**
 * Token measurement origin — where the count came from.
 * - provider-reported: provider returned the count in its response
 * - estimated: locally estimated from prompt/response text
 * - unpriced: provider reported tokens but pricing is unavailable
 */
export type TokenMeasurementOrigin =
  | 'provider-reported'
  | 'estimated'
  | 'unpriced';

/**
 * Canonical token usage with explicit origin per class.
 * Each class is independently measured and may have different origins.
 */
export type CanonicalTokenUsage = {
  input: { count: number; origin: TokenMeasurementOrigin };
  output: { count: number; origin: TokenMeasurementOrigin };
  cacheRead?: { count: number; origin: TokenMeasurementOrigin };
  cacheWrite?: { count: number; origin: TokenMeasurementOrigin };
  reasoning?: { count: number; origin: TokenMeasurementOrigin };
};

/**
 * Legacy TokenUsage for backward compatibility — computed from canonical shape.
 * @deprecated Use CanonicalTokenUsage with explicit origins.
 */
export type TokenUsage = {
  input: number;
  output: number;
  reasoning?: number;
  cacheRead?: number;
  cacheWrite?: number;
};

/**
 * Non-sensitive runtime metadata attached to a response. Must never contain
 * secrets, prompt content or tool results — only routing and capability
 * diagnostics safe for receipts and logs.
 */
export type RuntimeMetadata = {
  /** Route this response was produced on. */
  route: ResolvedModelRoute;
  /** Whether the tool calls were produced by emulation rather than natively. */
  toolCallOrigin: 'native' | 'emulated' | 'none';
  /** Whether a JSON/schema repair pass was applied to the raw content. */
  repaired: boolean;
  /** Provider-agnostic capability diagnostics (already sanitized). */
  diagnostics?: Record<string, unknown>;
  /** Canonical provider event ID if captured (for correlation with usage ledger). */
  canonicalEventId?: string;
  /** Canonical provider event attempt kind. */
  attemptKind?: 'live' | 'fallback' | 'retry' | 'repair' | 'multimodal-rollback' | 'key-rotation' | 'sdk-internal';
};

export type NormalizedModelResponse = {
  content: string | null;
  reasoningContent?: string;
  toolCalls: ToolCall[];
  finishReason: FinishReason;
  /** Canonical token usage with explicit measurement origin per class. */
  tokens?: CanonicalTokenUsage;
  /** @deprecated Use tokens with CanonicalTokenUsage. Kept for backward compatibility during cutover. */
  legacyTokens?: TokenUsage;
  providerId: string;
  modelId: string;
  metadata: RuntimeMetadata;
  contractVersion: typeof NORMALIZED_MODEL_RESPONSE_CONTRACT_VERSION;
};
