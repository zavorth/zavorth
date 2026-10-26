import type { ConstrainedDecodingRequest } from '../../../../../../src/domain/providers/domain/contracts/ConstrainedDecoding.js';
import type { ToolDefinition } from '../../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  buildGeminiFunctionCallingConstrainedPayload,
  type GeminiConstrainedPayload,
} from '../../../../../../src/domain/providers/infrastructure/llm/constrained/GeminiFunctionCallingFormatter.js';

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

describe('GeminiFunctionCallingFormatter (F9)', () => {
  it('returns an empty payload when constrained decoding is disabled', () => {
    expect(
      buildGeminiFunctionCallingConstrainedPayload(tools, {
        enabled: false,
        forcedToolName: 'os_open_app',
        jsonSchema,
      }),
    ).toEqual({});
  });

  it('maps every tool into a single tools entry with function_declarations', () => {
    const payload = buildGeminiFunctionCallingConstrainedPayload(tools, { enabled: true });
    expect(payload.tools).toHaveLength(1);
    expect(payload.tools?.[0]?.function_declarations).toEqual([
      {
        name: 'os_open_app',
        description: 'Open an application by name.',
        parameters: toolA.parameters,
      },
      {
        name: 'web_search',
        description: 'Search the web.',
        parameters: toolB.parameters,
      },
    ]);
  });

  it("forces mode 'ANY' with allowed_function_names when forcedToolName is set", () => {
    const payload = buildGeminiFunctionCallingConstrainedPayload(tools, {
      enabled: true,
      forcedToolName: 'os_open_app',
    });
    expect(payload.tool_config?.function_calling_config).toEqual({
      mode: 'ANY',
      allowed_function_names: ['os_open_app'],
    });
  });

  it("forces mode 'ANY' without allowed_function_names when tool calls are required", () => {
    const payload = buildGeminiFunctionCallingConstrainedPayload(tools, { enabled: true }, { requireToolCalls: true });
    expect(payload.tool_config?.function_calling_config?.mode).toBe('ANY');
    expect(payload.tool_config?.function_calling_config).not.toHaveProperty('allowed_function_names');
  });

  it("defaults tool_config to mode 'AUTO'", () => {
    const payload = buildGeminiFunctionCallingConstrainedPayload(tools, { enabled: true });
    expect(payload.tool_config?.function_calling_config).toEqual({ mode: 'AUTO' });
  });

  it('synthesizes a declaration and generation_config for jsonSchema requests', () => {
    const payload = buildGeminiFunctionCallingConstrainedPayload([], {
      enabled: true,
      jsonSchema,
      schemaName: 'answer_schema',
    });
    expect(payload.tools).toEqual([
      {
        function_declarations: [
          {
            name: 'answer_schema',
            description: 'Emit the structured output payload.',
            parameters: jsonSchema,
          },
        ],
      },
    ]);
    expect(payload.generation_config).toEqual({
      response_mime_type: 'application/json',
      response_schema: jsonSchema,
    });
  });

  it("falls back to the 'structured_output' declaration name when schemaName is absent", () => {
    const payload = buildGeminiFunctionCallingConstrainedPayload([], { enabled: true, jsonSchema });
    expect(payload.tools?.[0]?.function_declarations?.[0]?.name).toBe('structured_output');
    expect(payload.generation_config?.response_mime_type).toBe('application/json');
  });

  it('appends the synthesized declaration after offered tool declarations', () => {
    const payload = buildGeminiFunctionCallingConstrainedPayload(tools, {
      enabled: true,
      jsonSchema,
      schemaName: 'answer_schema',
    });
    expect(payload.tools?.[0]?.function_declarations?.map((declaration) => declaration.name)).toEqual([
      'os_open_app',
      'web_search',
      'answer_schema',
    ]);
    expect(payload.generation_config?.response_schema).toEqual(jsonSchema);
  });

  it('pins the snake_case wire casing on every emitted field', () => {
    const payload: GeminiConstrainedPayload = buildGeminiFunctionCallingConstrainedPayload(tools, {
      enabled: true,
      jsonSchema,
      schemaName: 'answer_schema',
      forcedToolName: 'os_open_app',
    });

    expect(Object.keys(payload).sort()).toEqual(['generation_config', 'tool_config', 'tools']);
    expect(Object.keys(payload.tools?.[0] ?? {}).sort()).toEqual(['function_declarations']);
    expect(Object.keys(payload.tool_config ?? {}).sort()).toEqual(['function_calling_config']);
    expect(Object.keys(payload.tool_config?.function_calling_config ?? {}).sort()).toEqual([
      'allowed_function_names',
      'mode',
    ]);
    expect(Object.keys(payload.generation_config ?? {}).sort()).toEqual(['response_mime_type', 'response_schema']);

    expect(payload).not.toHaveProperty('generationConfig');
    expect(payload).not.toHaveProperty('toolConfig');
    expect(payload.tools?.[0]).not.toHaveProperty('functionDeclarations');
    expect(payload.generation_config).not.toHaveProperty('responseMimeType');
    expect(payload.generation_config).not.toHaveProperty('responseSchema');
  });

  it('returns an empty payload for empty tools without a jsonSchema', () => {
    expect(buildGeminiFunctionCallingConstrainedPayload([], { enabled: true })).toEqual({});
    expect(buildGeminiFunctionCallingConstrainedPayload([], { enabled: true, forcedToolName: 'os_open_app' })).toEqual({});
    expect(buildGeminiFunctionCallingConstrainedPayload([], { enabled: true }, { requireToolCalls: true })).toEqual({});
  });

  it('never mutates frozen inputs and stays deterministic across calls', () => {
    const frozenTools = deepFreeze(JSON.parse(JSON.stringify([toolA, toolB])) as ToolDefinition[]);
    const requestShape = { enabled: true, jsonSchema, schemaName: 'answer_schema' };
    const frozenRequest = deepFreeze(JSON.parse(JSON.stringify(requestShape)) as ConstrainedDecodingRequest);
    const first = buildGeminiFunctionCallingConstrainedPayload(frozenTools, frozenRequest);
    const second = buildGeminiFunctionCallingConstrainedPayload(frozenTools, frozenRequest);
    expect(first).toEqual(second);
    expect(frozenTools).toEqual([toolA, toolB]);
    expect(frozenRequest).toEqual(requestShape);
  });
});
