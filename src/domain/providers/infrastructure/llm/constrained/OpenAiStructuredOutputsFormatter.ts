import type { ConstrainedDecodingRequest } from '../../../domain/contracts/ConstrainedDecoding.js';
import type { ToolDefinition } from '../../../domain/ports/ILanguageModelProvider.js';

const OPENAI_TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

/**
 * Sanitizes a tool name to match OpenAI's function-name wire constraint
 * (`^[a-zA-Z0-9_-]{1,64}$`), preserving already-valid names unchanged.
 */
export function sanitizeOpenAiToolName(name: string): string {
  const trimmed = String(name || '').trim();
  if (OPENAI_TOOL_NAME_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const normalized = trimmed.replace(/[^a-zA-Z0-9_-]/g, '__').slice(0, 64);
  return normalized || 'tool';
}

export interface OpenAiToolNameMap {
  readonly originalToWire: Map<string, string>;
  readonly wireToOriginal: Map<string, string>;
}

/**
 * Builds a collision-safe bidirectional mapping between Zavorth internal tool
 * names (which may contain dots such as `workspace.read`) and OpenAI wire names.
 */
export function buildOpenAiToolNameMap(tools: readonly ToolDefinition[] | undefined): OpenAiToolNameMap {
  const originalToWire = new Map<string, string>();
  const wireToOriginal = new Map<string, string>();
  if (!tools || tools.length === 0) {
    return { originalToWire, wireToOriginal };
  }
  for (const tool of tools) {
    const original = String(tool.name || '').trim();
    if (!original || originalToWire.has(original)) continue;
    const base = sanitizeOpenAiToolName(original);
    let candidate = base;
    let suffix = 2;
    while (wireToOriginal.has(candidate) && wireToOriginal.get(candidate) !== original) {
      const tag = `_${suffix}`;
      candidate = `${base.slice(0, Math.max(1, 64 - tag.length))}${tag}`;
      suffix += 1;
    }
    originalToWire.set(original, candidate);
    wireToOriginal.set(candidate, original);
  }
  return { originalToWire, wireToOriginal };
}

/** Constrained OpenAI structured-outputs request fragment for a single chat call. */
export interface OpenAiConstrainedPayload {
  readonly tools?: Array<{
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: ToolDefinition['parameters'];
      strict?: boolean;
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

  const nameMap = buildOpenAiToolNameMap(tools);
  const forcedWireName = request.forcedToolName
    ? (nameMap.originalToWire.get(request.forcedToolName) ?? sanitizeOpenAiToolName(request.forcedToolName))
    : undefined;
  const toolChoice: OpenAiConstrainedPayload['tool_choice'] = forcedWireName
    ? { type: 'function', function: { name: forcedWireName } }
    : options?.requireToolCalls
      ? 'required'
      : 'auto';

  // Strict tool schemas are opt-in: OpenAI strict mode requires every
  // parameter property to be required with additionalProperties:false,
  // which general product tools do not satisfy. Structured-output
  // strictness lives on response_format above, not on tool payloads.
  const strict = request.strict ?? false;
  return {
    tools: tools.map((tool) => ({
      type: 'function' as const,
      function: {
        name: nameMap.originalToWire.get(tool.name) ?? sanitizeOpenAiToolName(tool.name),
        description: tool.description,
        parameters: tool.parameters,
        ...(strict ? ({ strict: true as const }) : {}),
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
