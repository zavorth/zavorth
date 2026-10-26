import type { ToolDefinition } from '../../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { buildOpenAiStructuredOutputsConstrainedPayload } from '../../../../../../src/domain/providers/infrastructure/llm/constrained/OpenAiStructuredOutputsFormatter.js';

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

describe('OpenAiStructuredOutputsFormatter (F9)', () => {
  it('returns an empty payload when constrained decoding is disabled', () => {
    expect(buildOpenAiStructuredOutputsConstrainedPayload(tools, { enabled: false })).toEqual({});
  });

  it('marks every mapped function tool as strict', () => {
    const payload = buildOpenAiStructuredOutputsConstrainedPayload(tools, { enabled: true });
    expect(payload.tools).toHaveLength(2);
    expect(payload.tools?.map((tool) => tool.type)).toEqual(['function', 'function']);
    expect(payload.tools?.map((tool) => tool.function.name)).toEqual(['os_open_app', 'web_search']);
    expect(payload.tools?.map((tool) => tool.function.strict)).toEqual([true, true]);
    expect(payload.tools?.[0].function.parameters).toEqual(toolA.parameters);
    expect(payload.tools?.[1].function.parameters).toEqual(toolB.parameters);
  });

  it('forces the requested tool when forcedToolName is set', () => {
    const payload = buildOpenAiStructuredOutputsConstrainedPayload(tools, {
      enabled: true,
      forcedToolName: 'os_open_app',
    });
    expect(payload.tool_choice).toEqual({ type: 'function', function: { name: 'os_open_app' } });
  });

  it("emits tool_choice 'required' when tool calls are required", () => {
    const payload = buildOpenAiStructuredOutputsConstrainedPayload(tools, { enabled: true }, { requireToolCalls: true });
    expect(payload.tool_choice).toBe('required');
  });

  it("defaults tool_choice to 'auto'", () => {
    const payload = buildOpenAiStructuredOutputsConstrainedPayload(tools, { enabled: true });
    expect(payload.tool_choice).toBe('auto');
  });

  it('sets response_format only for jsonSchema requests, with schema name fallback', () => {
    const named = buildOpenAiStructuredOutputsConstrainedPayload(tools, {
      enabled: true,
      jsonSchema,
      schemaName: 'answer_schema',
    });
    expect(named.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'answer_schema', strict: true, schema: jsonSchema },
    });

    const unnamed = buildOpenAiStructuredOutputsConstrainedPayload(tools, { enabled: true, jsonSchema });
    expect(unnamed.response_format?.json_schema.name).toBe('structured_output');
    expect(unnamed.response_format?.json_schema.strict).toBe(true);

    const withoutSchema = buildOpenAiStructuredOutputsConstrainedPayload(tools, { enabled: true });
    expect(withoutSchema.response_format).toBeUndefined();
  });

  it('suppresses tools and tool_choice when a jsonSchema response_format is set', () => {
    const payload = buildOpenAiStructuredOutputsConstrainedPayload(tools, {
      enabled: true,
      jsonSchema,
      forcedToolName: 'os_open_app',
      schemaName: 'answer_schema',
    });
    expect(payload.response_format).toBeDefined();
    expect(payload.tools).toBeUndefined();
    expect(payload.tool_choice).toBeUndefined();
  });

  it('returns an empty payload for empty tools without a jsonSchema', () => {
    expect(buildOpenAiStructuredOutputsConstrainedPayload([], { enabled: true })).toEqual({});
    expect(buildOpenAiStructuredOutputsConstrainedPayload([], { enabled: true }, { requireToolCalls: true })).toEqual({});
  });

  it('never mutates frozen inputs and stays deterministic across calls', () => {
    const frozenTools = deepFreeze(JSON.parse(JSON.stringify([toolA, toolB])) as ToolDefinition[]);
    const frozenRequest = deepFreeze({ enabled: true, forcedToolName: 'os_open_app' });
    const first = buildOpenAiStructuredOutputsConstrainedPayload(frozenTools, frozenRequest);
    const second = buildOpenAiStructuredOutputsConstrainedPayload(frozenTools, frozenRequest);
    expect(first).toEqual(second);
    expect(frozenTools).toEqual([toolA, toolB]);
    expect(frozenRequest).toEqual({ enabled: true, forcedToolName: 'os_open_app' });
  });
});
