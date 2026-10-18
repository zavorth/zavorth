import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { config } from '../../../../src/config/index';

const { mockCreate, MockOpenAI } = (() => {
  const mockCreate = jest.fn();
  const MockOpenAI = jest.fn(function (this: unknown) {
    this.chat = { completions: { create: mockCreate } };
  });
  return { mockCreate, MockOpenAI };
})();

jest.mock('openai', () => ({
  __esModule: true,
  default: MockOpenAI,
}));

import { XaiProvider } from '../../../../src/domain/providers/infrastructure/adapters/XaiProvider.js';
import { GroqProvider } from '../../../../src/domain/providers/infrastructure/adapters/GroqProvider.js';
import { OpenAIProvider } from '../../../../src/domain/providers/infrastructure/adapters/OpenAIProvider.js';
import { OpenRouterProvider } from '../../../../src/domain/providers/infrastructure/adapters/OpenRouterProvider.js';
import type { ToolDefinition } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

type MutableProviderConfig = {
  xaiApiKey?: string;
  xaiModel?: string;
  groqApiKey?: string;
  groqModel?: string;
  openaiApiKey?: string;
  openaiApiKeys?: string[];
  openRouterApiKey?: string;
  openRouterModel?: string;
};

const mutableConfig = config as unknown as MutableProviderConfig;

const tools: ToolDefinition[] = [
  { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } },
];

function capturedCreateBody(index = 0): Record<string, unknown> {
  return (mockCreate.mock.calls[index] as unknown[])[0] as Record<string, unknown>;
}

describe('Constrained decoding payload delivery via standalone SDK providers (F9)', () => {
  const originalConfig: MutableProviderConfig = {
    xaiApiKey: mutableConfig.xaiApiKey,
    xaiModel: mutableConfig.xaiModel,
    groqApiKey: mutableConfig.groqApiKey,
    groqModel: mutableConfig.groqModel,
    openaiApiKey: mutableConfig.openaiApiKey,
    openaiApiKeys: mutableConfig.openaiApiKeys,
    openRouterApiKey: mutableConfig.openRouterApiKey,
    openRouterModel: mutableConfig.openRouterModel,
  };

  beforeEach(() => {
    mockCreate.mockReset();
    MockOpenAI.mockClear();
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: 'ok', tool_calls: null }, finish_reason: 'stop' }],
    });
    mutableConfig.xaiApiKey = 'xai-test-key';
    mutableConfig.groqApiKey = 'groq-test-key';
    mutableConfig.openaiApiKey = 'openai-test-key';
    mutableConfig.openaiApiKeys = ['openai-test-key'];
    mutableConfig.openRouterApiKey = 'openrouter-test-key';
  });

  afterEach(() => {
    Object.assign(mutableConfig, originalConfig);
  });

  it('Xai provider merges constrained strict tools with native xAI tools', async () => {
    const provider = new XaiProvider();

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file' },
      providerNativeTools: [{
        name: 'provider_web_search',
        reason: 'current facts',
        requiredEvidence: 'citations',
      }],
    });

    const body = capturedCreateBody();
    expect(body.tool_choice).toEqual({ type: 'function', function: { name: 'read_file' } });
    expect(body.tools).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'function',
        function: expect.objectContaining({ name: 'read_file', strict: true }),
      }),
      expect.objectContaining({ type: 'function', function: expect.objectContaining({ name: 'web_search' }) }),
    ]));
    expect(body.tools).toHaveLength(4);
  });

  it('Xai provider emits response_format for a jsonSchema request', async () => {
    const provider = new XaiProvider();

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedCreateBody();
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'result', strict: true, schema: { type: 'object' } },
    });
    expect(body.tool_choice).toBe('auto');
  });

  it('Xai provider stays untouched without a constrained request', async () => {
    const provider = new XaiProvider();

    await provider.chat([{ role: 'user', content: 'hi' }], tools);

    const body = capturedCreateBody();
    expect(body.response_format).toBeUndefined();
    expect(body.tool_choice).toBe('auto');
  });

  it('Groq provider emits response_format for a jsonSchema request', async () => {
    const provider = new GroqProvider();

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedCreateBody();
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'result', strict: true, schema: { type: 'object' } },
    });
  });

  it('Groq provider forces tool_choice and strict tools for a forcedToolName request', async () => {
    const provider = new GroqProvider();

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file' },
    });

    const body = capturedCreateBody();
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

  it('Groq provider stays untouched without a constrained request', async () => {
    const provider = new GroqProvider();

    await provider.chat([{ role: 'user', content: 'hi' }], tools);

    const body = capturedCreateBody();
    expect(body.response_format).toBeUndefined();
    expect(body.tool_choice).toBe('auto');
  });

  it('OpenAI provider forces tool_choice and strict tools for a forcedToolName request', async () => {
    const provider = new OpenAIProvider();

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file' },
    });

    const body = capturedCreateBody();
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

  it('OpenRouter provider emits response_format for a jsonSchema request', async () => {
    const provider = new OpenRouterProvider();

    await provider.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
    });

    const body = capturedCreateBody();
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'result', strict: true, schema: { type: 'object' } },
    });
  });
});
