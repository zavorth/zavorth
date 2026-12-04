/**
 * Canonical model runtime contract.
 *
 * `CanonicalModelRuntime` is the one interface every surface, loop and
 * gateway consumes for model execution. It is deliberately narrow: chat,
 * optional streaming, route resolution, capability lookup. No provider
 * concrete names, no vendor SDKs, no second competing interface —
 * extensions must remain compatible with this contract.
 */
import { CONTRACTS } from '../../registry.js';
import type { ChatMessage, ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { ModelCapabilities } from './ModelCapabilities.js';
import type { NormalizedModelRequest } from './NormalizedModelRequest.js';
import type { NormalizedModelResponse } from './NormalizedModelResponse.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';

export const CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION = CONTRACTS.CANONICAL_MODEL_RUNTIME;

/** Route resolution input — what the caller knows at call time. */
export type RuntimeRouteInput = {
  providerName?: string;
  modelName?: string;
  surface?: string;
};

export type LlmRuntimeResult = {
  providerName: string;
  modelName: string | null;
  response: NormalizedModelResponse;
  route: ResolvedModelRoute;
  metadata?: Record<string, unknown>;
};

export type LlmRuntimeStreamEvent = {
  type: 'start' | 'delta' | 'tool_call_delta' | 'done';
  delta?: string;
  accumulated?: string;
  chunkIndex?: number;
  response?: NormalizedModelResponse;
  done?: boolean;
  metadata?: Record<string, unknown>;
};

export type CanonicalModelRuntime = {
  readonly contractVersion: typeof CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION;

  chatDetailed(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: NormalizedModelRequest,
  ): Promise<LlmRuntimeResult>;

  streamChat?(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: NormalizedModelRequest,
  ): AsyncIterable<LlmRuntimeStreamEvent>;

  resolveRoute(input?: RuntimeRouteInput): ResolvedModelRoute;

  getCapabilities(route?: ResolvedModelRoute): ModelCapabilities;

  getPreferredProviderName(): string;
};

/**
 * Runtime guard used by composition roots to assert that a dependency
 * implements the canonical contract.
 */
export function assertCanonicalModelRuntime(
  candidate: unknown,
): asserts candidate is CanonicalModelRuntime {
  const record = candidate as { contractVersion?: unknown; chatDetailed?: unknown } | null;
  if (!record
    || record.contractVersion !== CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION
    || typeof record.chatDetailed !== 'function') {
    throw new Error('Object does not implement CanonicalModelRuntime.');
  }
}
