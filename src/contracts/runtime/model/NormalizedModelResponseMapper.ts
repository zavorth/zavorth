/**
 * Normalized model response mapper.
 *
 * Maps provider `LlmResponse` values — native or emulated — into the
 * canonical `NormalizedModelResponse`. Native tool calls pass through
 * untouched; emulated tool calls (marked by the
 * `EmulatedToolCallingProviderDecorator` metadata) normalize to the exact
 * same internal shape so downstream consumers cannot tell the two apart.
 */
import type {
  FinishReason,
  NormalizedModelResponse,
  RuntimeMetadata,
  CanonicalTokenUsage,
  TokenMeasurementOrigin,
  TokenUsage,
} from './NormalizedModelResponse.js';
import type { LlmResponse, ToolCall } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';

/** Normalize provider finish reasons into the canonical enum. */
export function normalizeFinishReason(finishReason: string | undefined): FinishReason {
  switch (finishReason) {
    case 'stop':
    case 'length':
    case 'tool_calls':
    case 'content_filter':
    case 'error':
      return finishReason;
    case 'end_turn':
      return 'stop';
    case 'max_tokens':
    case 'max_output_tokens':
      return 'length';
    default:
      return 'stop';
  }
}

function resolveToolCallOrigin(response: LlmResponse): 'native' | 'emulated' | 'none' {
  if (response.metadata?.emulatedToolCalling === true && response.toolCalls.length > 0) {
    return 'emulated';
  }
  if (response.toolCalls.length > 0) {
    return 'native';
  }
  return 'none';
}

function sanitizeToolCalls(toolCalls: ToolCall[]): ToolCall[] {
  return toolCalls.map((call) => ({
    id: call.id,
    name: call.name,
    arguments: call.arguments,
  }));
}

/**
 * Determine token measurement origin from provider response metadata.
 * Provider-reported tokens come from the provider's usage object.
 * If tokens exist but no usage object, they were estimated locally.
 */
function resolveTokenOrigin(response: LlmResponse): TokenMeasurementOrigin {
  if (response.metadata?.providerUsage) {
    return 'provider-reported';
  }
  if (response.tokens && (response.tokens.input > 0 || response.tokens.output > 0)) {
    return 'estimated';
  }
  return 'unpriced';
}

/**
 * Build canonical token usage with explicit origin per class.
 * Preserves all token classes: input, output, cacheRead, cacheWrite, reasoning.
 */
function buildCanonicalTokens(response: LlmResponse, origin: TokenMeasurementOrigin): CanonicalTokenUsage {
  const tokens: CanonicalTokenUsage = {
    input: { count: response.tokens?.input || 0, origin },
    output: { count: response.tokens?.output || 0, origin },
  };

  if (response.tokens?.cacheRead !== undefined && response.tokens.cacheRead > 0) {
    tokens.cacheRead = { count: response.tokens.cacheRead, origin };
  }
  if (response.tokens?.cacheWrite !== undefined && response.tokens.cacheWrite > 0) {
    tokens.cacheWrite = { count: response.tokens.cacheWrite, origin };
  }
  if (response.tokens?.reasoning !== undefined && response.tokens.reasoning > 0) {
    tokens.reasoning = { count: response.tokens.reasoning, origin };
  }

  return tokens;
}

/**
 * Build legacy token usage for backward compatibility during cutover.
 * @deprecated Use buildCanonicalTokens instead.
 */
function buildLegacyTokens(response: LlmResponse): TokenUsage | undefined {
  if (!response.tokens) return undefined;
  const legacy: TokenUsage = {
    input: response.tokens.input,
    output: response.tokens.output,
  };
  if (response.tokens.cacheRead !== undefined) legacy.cacheRead = response.tokens.cacheRead;
  if (response.tokens.cacheWrite !== undefined) legacy.cacheWrite = response.tokens.cacheWrite;
  if (response.tokens.reasoning !== undefined) legacy.reasoning = response.tokens.reasoning;
  return legacy;
}

/**
 * Normalize a provider response into the canonical contract shape.
 * `repaired` reflects whether a JSON/schema repair pass altered the content.
 */
export function normalizeModelResponse(input: {
  response: LlmResponse;
  route: ResolvedModelRoute;
  repaired?: boolean;
  /** Optional canonical event ID for correlation with usage ledger. */
  canonicalEventId?: string;
  /** Optional attempt kind for the canonical event. */
  attemptKind?: RuntimeMetadata['attemptKind'];
}): NormalizedModelResponse {
  const { response, route } = input;
  const origin = resolveTokenOrigin(response);
  const metadata: RuntimeMetadata = {
    route,
    toolCallOrigin: resolveToolCallOrigin(response),
    repaired: input.repaired === true,
    canonicalEventId: input.canonicalEventId,
    attemptKind: input.attemptKind,
  };
  const reasoningContent = typeof response.metadata?.reasoningContent === 'string'
    ? response.metadata.reasoningContent
    : undefined;

  return {
    content: response.content,
    ...(reasoningContent !== undefined ? { reasoningContent } : {}),
    toolCalls: sanitizeToolCalls(response.toolCalls),
    finishReason: normalizeFinishReason(response.finishReason),
    tokens: buildCanonicalTokens(response, origin),
    legacyTokens: buildLegacyTokens(response),
    providerId: route.providerId,
    modelId: route.modelId,
    metadata,
    contractVersion: 'normalized-model-response/v1',
  };
}