/**
 * Canonical normalized model response contract.
 *
 * `NormalizedModelResponse` is the single internal result shape for model
 * calls. Native tool calls and emulated tool calls must both normalize to
 * this format before reaching the agent loop, so downstream consumers never
 * care how the tool call was produced.
 */
import type { ToolCall } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { TokenUsage } from '../../../domain/providers/domain/ports/TokenUsage.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';

export type { TokenUsage } from '../../../domain/providers/domain/ports/TokenUsage.js';

export const NORMALIZED_MODEL_RESPONSE_CONTRACT_VERSION =
  'normalized-model-response/v1' as const;

export type FinishReason =
  | 'stop'
  | 'length'
  | 'tool_calls'
  | 'content_filter'
  | 'error';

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
};

export type NormalizedModelResponse = {
  content: string | null;
  reasoningContent?: string;
  toolCalls: ToolCall[];
  finishReason: FinishReason;
  tokens?: TokenUsage;
  providerId: string;
  modelId: string;
  metadata: RuntimeMetadata;
  contractVersion: typeof NORMALIZED_MODEL_RESPONSE_CONTRACT_VERSION;
};
