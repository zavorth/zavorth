import type { ConstrainedDecodingRequest } from '../../../domain/contracts/ConstrainedDecoding.js';
import type { ToolDefinition } from '../../../domain/ports/ILanguageModelProvider.js';

/** Constrained Anthropic tool-use request fragment for a single chat call. */
export interface AnthropicConstrainedPayload {
  readonly tools?: Array<{
    name: string;
    description: string;
    input_schema: ToolDefinition['parameters'];
  }>;
  readonly tool_choice?: { type: 'auto' } | { type: 'any' } | { type: 'tool'; name: string };
}

/**
 * Builds the Anthropic tool-use request fragment for a constrained call.
 *
 * A jsonSchema synthesizes a structured-output tool (named after schemaName,
 * defaulting to 'structured_output') appended after the offered tools and
 * forced through tool_choice, so jsonSchema outranks forcedToolName and
 * requireToolCalls. Without a jsonSchema, forcedToolName pins a single tool,
 * requireToolCalls yields tool_choice 'any', and plain tool offers default to
 * 'auto'; tool_choice is never emitted without a non-empty tools fragment.
 * Pure: inputs are never mutated and equal inputs yield equal payloads.
 */
export function buildAnthropicToolUseConstrainedPayload(
  tools: readonly ToolDefinition[],
  request: ConstrainedDecodingRequest,
  options?: { requireToolCalls?: boolean },
): AnthropicConstrainedPayload {
  if (!request.enabled) {
    return {};
  }

  const wireTools = tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters,
  }));

  if (request.jsonSchema) {
    const structuredOutputToolName = request.schemaName ?? 'structured_output';
    wireTools.push({
      name: structuredOutputToolName,
      description: 'Emit the structured output payload.',
      input_schema: request.jsonSchema as ToolDefinition['parameters'],
    });
    return {
      tools: wireTools,
      tool_choice: { type: 'tool', name: structuredOutputToolName },
    };
  }

  if (wireTools.length === 0) {
    return {};
  }

  const toolChoice: AnthropicConstrainedPayload['tool_choice'] = request.forcedToolName
    ? { type: 'tool', name: request.forcedToolName }
    : options?.requireToolCalls
      ? { type: 'any' }
      : { type: 'auto' };

  return { tools: wireTools, tool_choice: toolChoice };
}
