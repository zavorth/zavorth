import { describe, it, expect, jest, beforeEach } from '@jest/globals';

jest.mock('../../../src/domain/security/SanitizedProviderFetch.js', () => ({
  sanitizedProviderFetch: jest.fn(),
}));

import { sanitizedProviderFetch } from '../../../src/domain/security/SanitizedProviderFetch.js';
import '../../../src/domain/providers/infrastructure/protocols/index.js';
import { ZavorthUniversalAdapter } from '../../../src/domain/providers/infrastructure/adapters/ZavorthUniversalAdapter.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

const fetchMock = sanitizedProviderFetch as jest.MockedFunction<typeof sanitizedProviderFetch>;

const tools: ToolDefinition[] = [
  { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } },
];

const VENDORS = {
  xai: 'https://api.x.ai/v1',
  groq: 'https://api.groq.com/openai/v1',
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
} as const;

const strictReadFileTool = {
  type: 'function',
  function: {
    name: 'read_file',
    description: 'Read a file',
    parameters: { type: 'object', properties: {} },
    strict: true,
  },
};

function vendorAdapter(providerId: keyof typeof VENDORS): ZavorthUniversalAdapter {
  return new ZavorthUniversalAdapter({
    providerId,
    baseUrl: VENDORS[providerId],
    apiKey: 'test-key',
    defaultModel: 'test-model',
    protocol: 'openai_compatible',
  });
}

function capturedBody(index = 0): Record<string, unknown> {
  const init = (fetchMock.mock.calls[index] as unknown[])[1] as { body?: string };
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe('Constrained decoding payload delivery via universal vendor adapters (F9)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok', tool_calls: null }, finish_reason: 'stop' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
  });

  it('xai forces tool_choice and strict tools for a forcedToolName request', async () => {
    const provider = vendorAdapter('xai');

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file', strict: true },
    });

    const body = capturedBody();
    expect(body.tool_choice).toEqual({ type: 'function', function: { name: 'read_file' } });
    expect(body.tools).toEqual([strictReadFileTool]);
  });

  it('xai emits response_format for a jsonSchema request', async () => {
    const provider = vendorAdapter('xai');

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedBody();
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'result', strict: true, schema: { type: 'object' } },
    });
    expect(body).not.toHaveProperty('tool_choice');
  });

  it('xai stays untouched without a constrained request', async () => {
    const provider = vendorAdapter('xai');

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {});

    const body = capturedBody();
    expect(body).not.toHaveProperty('response_format');
    expect(body).not.toHaveProperty('tool_choice');
  });

  it('groq emits response_format for a jsonSchema request', async () => {
    const provider = vendorAdapter('groq');

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedBody();
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'result', strict: true, schema: { type: 'object' } },
    });
  });

  it('groq forces tool_choice and strict tools for a forcedToolName request', async () => {
    const provider = vendorAdapter('groq');

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file', strict: true },
    });

    const body = capturedBody();
    expect(body.tool_choice).toEqual({ type: 'function', function: { name: 'read_file' } });
    expect(body.tools).toEqual([strictReadFileTool]);
  });

  it('groq stays untouched without a constrained request', async () => {
    const provider = vendorAdapter('groq');

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {});

    const body = capturedBody();
    expect(body).not.toHaveProperty('response_format');
    expect(body).not.toHaveProperty('tool_choice');
  });

  it('openai forces tool_choice and strict tools for a forcedToolName request', async () => {
    const provider = vendorAdapter('openai');

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file', strict: true },
    });

    const body = capturedBody();
    expect(body.tool_choice).toEqual({ type: 'function', function: { name: 'read_file' } });
    expect(body.tools).toEqual([strictReadFileTool]);
  });

  it('openrouter emits response_format for a jsonSchema request', async () => {
    const provider = vendorAdapter('openrouter');

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedBody();
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'result', strict: true, schema: { type: 'object' } },
    });
  });
});
