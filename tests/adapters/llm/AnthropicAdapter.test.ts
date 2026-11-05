import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { AnthropicAdapter } from '../../../src/domain/providers/infrastructure/adapters/AnthropicAdapter.js';
import type { AdapterConfig } from '../../../src/domain/providers/infrastructure/protocols/ProtocolAdapter.js';

jest.mock('../../../src/domain/security/SanitizedProviderFetch.js', () => ({
  sanitizedProviderFetch: jest.fn(),
}));

import { sanitizedProviderFetch } from '../../../src/domain/security/SanitizedProviderFetch.js';

const mockFetch = sanitizedProviderFetch as unknown as jest.Mock;

function jsonResponse(payload: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    headers: { get: () => null },
  } as unknown as Response;
}

function adapterConfig(overrides: Partial<AdapterConfig> = {}): AdapterConfig {
  return {
    providerId: 'anthropic',
    protocol: 'claude_native',
    baseUrl: 'https://api.anthropic.test',
    apiKey: 'test-key',
    defaultModel: 'claude-sonnet-4-0',
    ...overrides,
  };
}

function capturedRequest(index = 0): { url: string; init: RequestInit } {
  const call = mockFetch.mock.calls[index] as [string, RequestInit];
  return { url: call[0], init: call[1] };
}

function capturedHeaders(index = 0): Record<string, string> {
  return (capturedRequest(index).init.headers || {}) as Record<string, string>;
}

function capturedBody(index = 0): Record<string, unknown> {
  return JSON.parse(String(capturedRequest(index).init.body)) as Record<string, unknown>;
}

const USER_MESSAGE = [{ role: 'user' as const, content: 'hi' }];

describe('AnthropicAdapter', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('exposes the native Claude protocol', () => {
    expect(new AnthropicAdapter().protocolId).toBe('claude_native');
  });

  it('sends the Claude defaults to the messages endpoint', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      content: [{ type: 'text', text: 'ok' }],
      stop_reason: 'end_turn',
    }));

    await new AnthropicAdapter().chat(adapterConfig(), USER_MESSAGE, undefined, undefined);

    const { url } = capturedRequest();
    expect(url).toBe('https://api.anthropic.test/messages');
    expect(capturedHeaders()).toMatchObject({
      'Content-Type': 'application/json',
      'x-api-key': 'test-key',
      'anthropic-version': '2023-06-01',
    });
    expect(capturedBody()).toMatchObject({ model: 'claude-sonnet-4-0', stream: false });
  });

  it('sends no credential header when the api key is missing', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      content: [{ type: 'text', text: 'ok' }],
      stop_reason: 'end_turn',
    }));

    await new AnthropicAdapter().chat(adapterConfig({ apiKey: '' }), USER_MESSAGE, undefined, undefined);

    expect(capturedHeaders()['x-api-key']).toBeUndefined();
  });

  it('maps the response payload into content, tool calls and token usage', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      content: [
        { type: 'text', text: 'hello' },
        { type: 'tool_use', id: 'call_1', name: 'read_file', input: { filePath: 'README.md' } },
      ],
      stop_reason: 'tool_use',
      usage: { input_tokens: 12, output_tokens: 5 },
    }));

    const response = await new AnthropicAdapter().chat(adapterConfig(), USER_MESSAGE, undefined, undefined);

    expect(response.content).toBe('hello');
    expect(response.finishReason).toBe('tool_use');
    expect(response.toolCalls).toEqual([
      { id: 'call_1', name: 'read_file', arguments: { filePath: 'README.md' } },
    ]);
    expect(response.tokens).toEqual({ input: 12, output: 5 });
  });

  it('fails when the provider rejects the request', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ error: 'nope' }, false, 401));

    await expect(
      new AnthropicAdapter().chat(adapterConfig(), USER_MESSAGE, undefined, undefined),
    ).rejects.toThrow(/Anthropic API Error: 401/);
  });

  it('fails when the request never reaches the provider', async () => {
    mockFetch.mockRejectedValue(new Error('network down'));

    await expect(
      new AnthropicAdapter().chat(adapterConfig(), USER_MESSAGE, undefined, undefined),
    ).rejects.toThrow('network down');
  });
});
