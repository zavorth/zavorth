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
} from './NormalizedModelResponse.js';
import type { LlmResponse, ToolCall } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { normalizeTokenUsage } from '../../../domain/providers/domain/ports/TokenUsage.js';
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
 * Normalize a provider response into the canonical contract shape.
 * `repaired` reflects whether a JSON/schema repair pass altered the content.
 */
export function normalizeModelResponse(input: {
  response: LlmResponse;
  route: ResolvedModelRoute;
  repaired?: boolean;
}): NormalizedModelResponse {
  const { response, route } = input;
  const metadata: RuntimeMetadata = {
    route,
    toolCallOrigin: resolveToolCallOrigin(response),
    repaired: input.repaired === true,
  };
  const reasoningContent = typeof response.metadata?.reasoningContent === 'string'
    ? response.metadata.reasoningContent
    : undefined;

  return {
    content: response.content,
    ...(reasoningContent !== undefined ? { reasoningContent } : {}),
    toolCalls: sanitizeToolCalls(response.toolCalls),
    finishReason: normalizeFinishReason(response.finishReason),
    ...(response.tokens
      ? {
          tokens: normalizeTokenUsage(response.tokens),
        }
      : {}),
    providerId: route.providerId,
    modelId: route.modelId,
    metadata,
    contractVersion: 'normalized-model-response/v1',
  };
}
