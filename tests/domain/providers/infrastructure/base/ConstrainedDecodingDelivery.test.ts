import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { OpenAICompatibleProvider } from '../../../../../src/domain/providers/infrastructure/base/OpenAICompatibleProvider.js';
import { AnthropicAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/AnthropicAdapter.js';
import { GeminiAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/GeminiAdapter.js';
import { OllamaAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/OllamaAdapter.js';
import { OpenAICompatibleAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
import type { AdapterConfig } from '../../../../../src/domain/providers/infrastructure/protocols/ProtocolAdapter.js';
import type { ToolDefinition } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

jest.mock('../../../../../src/domain/security/SanitizedProviderFetch.js', () => ({
  sanitizedProviderFetch: jest.fn(),
}));

import { sanitizedProviderFetch } from '../../../../../src/domain/security/SanitizedProviderFetch.js';

const mockFetch = sanitizedProviderFetch as unknown as jest.Mock;

const tools: ToolDefinition[] = [
  { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } },
];

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    headers: { get: () => null },
  } as unknown as Response;
}

function adapterConfig(): AdapterConfig {
  return {
    providerId: 'test-provider',
    protocol: 'test_protocol',
    baseUrl: 'https://api.test',
    apiKey: 'test-key',
    defaultModel: 'test-model',
  };
}

function capturedBody(index = 0): Record<string, unknown> {
  const call = mockFetch.mock.calls[index] as [string, RequestInit];
  return JSON.parse(String(call[1].body)) as Record<string, unknown>;
}

class TestOpenAiProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      name: 'test-openai',
      apiKey: 'test-key',
      baseURL: 'https://api.test',
      defaultModel: 'test-model',
    });
  }
}

function installOpenAiTransport(provider: OpenAICompatibleProvider): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = [];
  const create = jest.fn(async (body: unknown) => {
    bodies.push(body as Record<string, unknown>);
    return { choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] };
  });
  (provider as unknown as { client: { chat: { completions: { create: typeof create } } } }).client.chat.completions.create = create;
  return bodies;
}

describe('Constrained decoding payload delivery (F9)', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('OpenAI base provider emits response_format for a jsonSchema request', async () => {
    const provider = new TestOpenAiProvider();
    const bodies = installOpenAiTransport(provider);

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    expect(bodies[0]?.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'result', strict: true, schema: { type: 'object' } },
    });
  });

  it('OpenAI base provider emits strict tools and forced tool_choice for a forcedToolName request', async () => {
    const provider = new TestOpenAiProvider();
    const bodies = installOpenAiTransport(provider);

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file', strict: true },
    });

    expect(bodies[0]?.tool_choice).toEqual({ type: 'function', function: { name: 'read_file' } });
    expect(bodies[0]?.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'read_file',
          description: 'Read a file',
          parameters: { type: 'object', properties: {} },
          strict: true,
        },
      },
    ]);
  });

  it('OpenAI base provider stays untouched without a constrained request', async () => {
    const provider = new TestOpenAiProvider();
    const bodies = installOpenAiTransport(provider);

    await provider.chat([{ role: 'user', content: 'hi' }], tools);

    expect(bodies[0]?.response_format).toBeUndefined();
    expect(bodies[0]?.tool_choice).toBe('auto');
  });

  it('Anthropic adapter emits tool-use payload with a synthesized structured-output tool', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }));
    const adapter = new AnthropicAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedBody();
    expect(body.tools).toEqual([
      { name: 'read_file', description: 'Read a file', input_schema: { type: 'object', properties: {} } },
      { name: 'result', description: 'Emit the structured output payload.', input_schema: { type: 'object' } },
    ]);
    expect(body.tool_choice).toEqual({ type: 'tool', name: 'result' });
  });

  it('Anthropic adapter pins tool_choice for a forcedToolName request', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }));
    const adapter = new AnthropicAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file' },
    });

    const body = capturedBody();
    expect(body.tool_choice).toEqual({ type: 'tool', name: 'read_file' });
  });

  it('Anthropic adapter emits no tool payload without a constrained request', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }));
    const adapter = new AnthropicAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

    const body = capturedBody();
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
  });

  it('Gemini adapter translates the constrained payload into camelCase fields', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
    }));
    const adapter = new GeminiAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedBody();
    expect(body.tools).toEqual([
      {
        functionDeclarations: [
          { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } },
          { name: 'result', description: 'Emit the structured output payload.', parameters: { type: 'object' } },
        ],
      },
    ]);
    expect(body.toolConfig).toEqual({ functionCallingConfig: { mode: 'AUTO' } });
    expect(body.generationConfig).toEqual({
      responseMimeType: 'application/json',
      responseSchema: { type: 'object' },
    });
  });

  it('Gemini adapter scopes ANY mode to the forced tool', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
    }));
    const adapter = new GeminiAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file' },
    });

    const body = capturedBody();
    expect(body.toolConfig).toEqual({
      functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['read_file'] },
    });
  });

  it('Ollama adapter emits the schema as format', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ message: { content: 'ok' }, done: true }));
    const adapter = new OllamaAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' } },
    });

    expect(capturedBody().format).toEqual({ type: 'object' });
  });

  it('Ollama adapter falls back to format json when no schema is provided', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ message: { content: 'ok' }, done: true }));
    const adapter = new OllamaAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true },
    });

    expect(capturedBody().format).toBe('json');
  });

  it('Ollama adapter emits no format field without a constrained request', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ message: { content: 'ok' }, done: true }));
    const adapter = new OllamaAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

    expect(capturedBody().format).toBeUndefined();
  });

  it('OpenAI-compatible protocol adapter sends response_format for a jsonSchema request', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }));
    const adapter = new OpenAICompatibleAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedBody();
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'result', strict: true, schema: { type: 'object' } },
    });
  });

  it('OpenAI-compatible protocol adapter forces tool_choice with strict tools', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }));
    const adapter = new OpenAICompatibleAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file', strict: true },
    });

    const body = capturedBody();
    expect(body.tool_choice).toEqual({ type: 'function', function: { name: 'read_file' } });
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'read_file',
          description: 'Read a file',
          parameters: { type: 'object', properties: {} },
          strict: true,
        },
      },
    ]);
  });

  it('OpenAI-compatible protocol adapter omits tool fields without a constrained request', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }));
    const adapter = new OpenAICompatibleAdapter();

    await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

    const body = capturedBody();
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
    expect(body.response_format).toBeUndefined();
  });
});
