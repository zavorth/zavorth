import type { ConstrainedDecodingRequest } from '../../../../../../src/domain/providers/domain/contracts/ConstrainedDecoding.js';
import type { ToolDefinition } from '../../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { buildAnthropicToolUseConstrainedPayload } from '../../../../../../src/domain/providers/infrastructure/llm/constrained/AnthropicToolUseFormatter.js';

const toolA: ToolDefinition = {
  name: 'os_open_app',
  description: 'Open an application by name.',
  parameters: {
    type: 'object',
    properties: {
      appName: { type: 'string', description: 'Application name.' },
    },
    required: ['appName'],
  },
};

const toolB: ToolDefinition = {
  name: 'web_search',
  description: 'Search the web.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search query.' },
    },
  },
};

const tools: readonly ToolDefinition[] = [toolA, toolB];

const jsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: { answer: { type: 'string' } },
  required: ['answer'],
  additionalProperties: false,
};

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      deepFreeze(nested);
    }
    Object.freeze(value);
  }
  return value;
}

describe('AnthropicToolUseFormatter (F9)', () => {
  it('returns an empty payload when constrained decoding is disabled', () => {
    expect(
      buildAnthropicToolUseConstrainedPayload(tools, {
        enabled: false,
        forcedToolName: 'os_open_app',
        jsonSchema,
      }),
    ).toEqual({});
  });

  it('maps ToolDefinition entries to tools with input_schema', () => {
    const payload = buildAnthropicToolUseConstrainedPayload(tools, { enabled: true });
    expect(payload.tools).toEqual([
      {
        name: 'os_open_app',
        description: 'Open an application by name.',
        input_schema: toolA.parameters,
      },
      {
        name: 'web_search',
        description: 'Search the web.',
        input_schema: toolB.parameters,
      },
    ]);
  });

  it('pins a forced tool with tool_choice type tool', () => {
    const payload = buildAnthropicToolUseConstrainedPayload(tools, {
      enabled: true,
      forcedToolName: 'os_open_app',
    });
    expect(payload.tool_choice).toEqual({ type: 'tool', name: 'os_open_app' });
  });

  it("emits tool_choice type 'any' when tool calls are required", () => {
    const payload = buildAnthropicToolUseConstrainedPayload(tools, { enabled: true }, { requireToolCalls: true });
    expect(payload.tool_choice).toEqual({ type: 'any' });
  });

  it("defaults tool_choice to type 'auto'", () => {
    const payload = buildAnthropicToolUseConstrainedPayload(tools, { enabled: true });
    expect(payload.tool_choice).toEqual({ type: 'auto' });
  });

  it('synthesizes a standalone structured-output tool for jsonSchema requests', () => {
    const payload = buildAnthropicToolUseConstrainedPayload([], {
      enabled: true,
      jsonSchema,
      schemaName: 'answer_schema',
    });
    expect(payload.tools).toEqual([
      {
        name: 'answer_schema',
        description: 'Emit the structured output payload.',
        input_schema: jsonSchema,
      },
    ]);
    expect(payload.tool_choice).toEqual({ type: 'tool', name: 'answer_schema' });
  });

  it("falls back to the 'structured_output' tool name when schemaName is absent", () => {
    const payload = buildAnthropicToolUseConstrainedPayload([], { enabled: true, jsonSchema });
    expect(payload.tools?.[0]?.name).toBe('structured_output');
    expect(payload.tool_choice).toEqual({ type: 'tool', name: 'structured_output' });
  });

  it('appends the synthesized tool after offered tools and forces it over them', () => {
    const payload = buildAnthropicToolUseConstrainedPayload(tools, {
      enabled: true,
      jsonSchema,
      schemaName: 'answer_schema',
      forcedToolName: 'os_open_app',
    });
    expect(payload.tools?.map((tool) => tool.name)).toEqual(['os_open_app', 'web_search', 'answer_schema']);
    expect(payload.tool_choice).toEqual({ type: 'tool', name: 'answer_schema' });
  });

  it('ranks forcedToolName above requireToolCalls for tool_choice', () => {
    const payload = buildAnthropicToolUseConstrainedPayload(tools, { enabled: true, forcedToolName: 'web_search' }, { requireToolCalls: true });
    expect(payload.tool_choice).toEqual({ type: 'tool', name: 'web_search' });
  });

  it('ranks jsonSchema above requireToolCalls for tool_choice', () => {
    const payload = buildAnthropicToolUseConstrainedPayload(tools, { enabled: true, jsonSchema }, { requireToolCalls: true });
    expect(payload.tool_choice).toEqual({ type: 'tool', name: 'structured_output' });
  });

  it('returns an empty payload for empty tools without a jsonSchema', () => {
    expect(buildAnthropicToolUseConstrainedPayload([], { enabled: true })).toEqual({});
    expect(buildAnthropicToolUseConstrainedPayload([], { enabled: true, forcedToolName: 'os_open_app' })).toEqual({});
    expect(buildAnthropicToolUseConstrainedPayload([], { enabled: true }, { requireToolCalls: true })).toEqual({});
  });

  it('never sets tool_choice without a non-empty tools fragment', () => {
    const payload = buildAnthropicToolUseConstrainedPayload([], { enabled: true, forcedToolName: 'os_open_app' }, { requireToolCalls: true });
    expect(payload).toEqual({});
    expect(payload.tools).toBeUndefined();
    expect(payload.tool_choice).toBeUndefined();
  });

  it('never mutates frozen inputs and stays deterministic across calls', () => {
    const frozenTools = deepFreeze(JSON.parse(JSON.stringify([toolA, toolB])) as ToolDefinition[]);
    const requestShape = { enabled: true, jsonSchema, schemaName: 'answer_schema' };
    const frozenRequest = deepFreeze(JSON.parse(JSON.stringify(requestShape)) as ConstrainedDecodingRequest);
    const first = buildAnthropicToolUseConstrainedPayload(frozenTools, frozenRequest);
    const second = buildAnthropicToolUseConstrainedPayload(frozenTools, frozenRequest);
    expect(first).toEqual(second);
    expect(frozenTools).toEqual([toolA, toolB]);
    expect(frozenRequest).toEqual(requestShape);
  });
});
