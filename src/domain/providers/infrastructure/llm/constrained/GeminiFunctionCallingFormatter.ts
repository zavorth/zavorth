import type { ConstrainedDecodingRequest } from '../../../domain/contracts/ConstrainedDecoding.js';
import type { ToolDefinition } from '../../../domain/ports/ILanguageModelProvider.js';

/**
 * Constrained Gemini function-calling request fragment for a single chat call.
 *
 * Casing decision: snake_case throughout (function_declarations, tool_config,
 * function_calling_config, allowed_function_names, generation_config,
 * response_mime_type, response_schema). This matches the only native Gemini
 * tool wire shape already emitted in the codebase —
 * GeminiInteractionsProviderAdapter sends
 * `tools: [{ function_declarations: [{ name, description, parameters }] }]`
 * with snake_case configuration fields — and keeps the fragment internally
 * consistent, never mixing camelCase keys into the snake_case family.
 * GeminiAdapter's request body uses camelCase generationConfig for its own
 * generateContent route; that bridge translates keys at the adapter seam
 * rather than in this pure formatter.
 */
export interface GeminiConstrainedPayload {
  readonly tools?: Array<{
    function_declarations: Array<{
      name: string;
      description: string;
      parameters: ToolDefinition['parameters'];
    }>;
  }>;
  readonly tool_config?: {
    function_calling_config: {
      mode: 'AUTO' | 'ANY';
      allowed_function_names?: string[];
    };
  };
  readonly generation_config?: {
    response_mime_type: 'application/json';
    response_schema: Record<string, unknown>;
  };
}

/**
 * Builds the Gemini function-calling request fragment for a constrained call.
 *
 * Offered tools become a single tools entry of function_declarations. A
 * jsonSchema appends a synthesized structured-output declaration (named after
 * schemaName, defaulting to 'structured_output') and sets generation_config
 * with response_mime_type 'application/json' plus the response_schema.
 * tool_config follows the request: forcedToolName forces mode 'ANY' scoped by
 * allowed_function_names, requireToolCalls forces mode 'ANY', and any other
 * declaration set defaults to mode 'AUTO'. Requests with no tools and no
 * jsonSchema yield an empty payload. Pure: inputs are never mutated and
 * equal inputs yield equal payloads.
 */
function stripUnsupportedGeminiSchemaKeys(schema: unknown): unknown {
  if (Array.isArray(schema)) {
    return schema.map(stripUnsupportedGeminiSchemaKeys);
  }
  if (!schema || typeof schema !== 'object') {
    return schema;
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (key === 'additionalProperties' || key === '$schema') continue;
    out[key] = stripUnsupportedGeminiSchemaKeys(value);
  }
  return out;
}

export function buildGeminiFunctionCallingConstrainedPayload(
  tools: readonly ToolDefinition[],
  request: ConstrainedDecodingRequest,
  options?: { requireToolCalls?: boolean },
): GeminiConstrainedPayload {
  if (!request.enabled) {
    return {};
  }

  if (tools.length === 0 && !request.jsonSchema) {
    return {};
  }

  const functionDeclarations = tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: stripUnsupportedGeminiSchemaKeys(tool.parameters) as ToolDefinition['parameters'],
  }));

  if (request.jsonSchema) {
    functionDeclarations.push({
      name: request.schemaName ?? 'structured_output',
      description: 'Emit the structured output payload.',
      parameters: stripUnsupportedGeminiSchemaKeys(request.jsonSchema) as ToolDefinition['parameters'],
    });
  }

  const functionCallingConfig = request.forcedToolName
    ? { mode: 'ANY' as const, allowed_function_names: [request.forcedToolName] }
    : options?.requireToolCalls
      ? { mode: 'ANY' as const }
      : { mode: 'AUTO' as const };

  const payload: GeminiConstrainedPayload = {
    tools: [{ function_declarations: functionDeclarations }],
    tool_config: { function_calling_config: functionCallingConfig },
  };

  if (request.jsonSchema) {
    return {
      ...payload,
      generation_config: {
        response_mime_type: 'application/json',
        response_schema: request.jsonSchema,
      },
    };
  }

  return payload;
}
