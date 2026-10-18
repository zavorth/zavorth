import type { ConstrainedDecodingRequest } from '../../../domain/contracts/ConstrainedDecoding.js';
import type { ToolDefinition } from '../../../domain/ports/ILanguageModelProvider.js';

/** Constrained OpenAI structured-outputs request fragment for a single chat call. */
export interface OpenAiConstrainedPayload {
  readonly tools?: Array<{
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: ToolDefinition['parameters'];
      strict: true;
    };
  }>;
  readonly tool_choice?: 'auto' | 'required' | { type: 'function'; function: { name: string } };
  readonly response_format?: {
    type: 'json_schema';
    json_schema: { name: string; strict: true; schema: Record<string, unknown> };
  };
}

/**
 * Builds the OpenAI structured-outputs request fragment for a constrained call.
 *
 * A JSON-schema response_format takes precedence over tool forcing, so tools
 * and tool_choice are never emitted in structured-output mode. Pure: inputs
 * are never mutated and equal inputs yield equal payloads.
 */
export function buildOpenAiStructuredOutputsConstrainedPayload(
  tools: readonly ToolDefinition[],
  request: ConstrainedDecodingRequest,
  options?: { requireToolCalls?: boolean },
): OpenAiConstrainedPayload {
  if (!request.enabled) {
    return {};
  }

  if (request.jsonSchema) {
    return {
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: request.schemaName ?? 'structured_output',
          strict: true,
          schema: request.jsonSchema,
        },
      },
    };
  }

  if (tools.length === 0) {
    return {};
  }

  const toolChoice: OpenAiConstrainedPayload['tool_choice'] = request.forcedToolName
    ? { type: 'function', function: { name: request.forcedToolName } }
    : options?.requireToolCalls
      ? 'required'
      : 'auto';

  return {
    tools: tools.map((tool) => ({
      type: 'function' as const,
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
        strict: true as const,
      },
    })),
    tool_choice: toolChoice,
  };
}

/**
 * Convenience wrapper for request builders: returns the constrained payload
 * only when the request is enabled, otherwise undefined.
 */
export function buildEnabledOpenAiConstrainedPayload(
  tools: readonly ToolDefinition[] | undefined,
  request: ConstrainedDecodingRequest | undefined,
): OpenAiConstrainedPayload | undefined {
  if (!request?.enabled) {
    return undefined;
  }
  return buildOpenAiStructuredOutputsConstrainedPayload(tools ?? [], request);
}
