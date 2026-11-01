import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { GeminiAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/GeminiAdapter.js';
import type { AdapterConfig } from '../../../../../src/domain/providers/infrastructure/protocols/ProtocolAdapter.js';

jest.mock('../../../../../src/domain/security/SanitizedProviderFetch.js', () => ({
  sanitizedProviderFetch: jest.fn(),
}));

import { sanitizedProviderFetch } from '../../../../../src/domain/security/SanitizedProviderFetch.js';

const mockFetch = sanitizedProviderFetch as unknown as jest.Mock;

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    headers: { get: () => null },
  } as unknown as Response;
}

function adapterConfig(model: string): AdapterConfig {
  return {
    providerId: 'test-provider',
    protocol: 'gemini_native',
    baseUrl: 'https://api.test',
    apiKey: 'test-key',
    defaultModel: model,
  };
}

function capturedBody(index = 0): Record<string, unknown> {
  const call = mockFetch.mock.calls[index] as [string, RequestInit];
  return JSON.parse(String(call[1].body)) as Record<string, unknown>;
}

describe('GeminiAdapter thinking budget', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('disables thinking for a reasoning effort of none on a gemini-2.5 model', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
    }));
    const adapter = new GeminiAdapter();

    await adapter.chat(
      adapterConfig('gemini-2.5-flash'),
      [{ role: 'user', content: 'hi' }],
      undefined,
      { reasoningEffort: 'none', maxTokens: 1024, temperature: 0 },
    );

    expect(capturedBody().generationConfig).toEqual(expect.objectContaining({
      thinkingConfig: { thinkingBudget: 0 },
      maxOutputTokens: 1024,
    }));
  });

  it('honours the explicit per-call model when deciding thinking control', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
    }));
    const adapter = new GeminiAdapter();

    await adapter.chat(
      adapterConfig('gemini-1.5-flash'),
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'google/gemini-2.5-flash', reasoningEffort: 'none' },
    );

    expect((capturedBody().generationConfig as Record<string, unknown>).thinkingConfig)
      .toEqual({ thinkingBudget: 0 });
  });

  it('omits thinking control for models without a thinking budget', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
    }));
    const adapter = new GeminiAdapter();

    await adapter.chat(
      adapterConfig('gemini-1.5-flash'),
      [{ role: 'user', content: 'hi' }],
      undefined,
      { reasoningEffort: 'none', maxTokens: 512 },
    );

    expect((capturedBody().generationConfig as Record<string, unknown>).thinkingConfig).toBeUndefined();
  });

  it('leaves the thinking budget untouched when reasoning is requested', async () => {
    mockFetch.mockResolvedValue(jsonResponse({
      candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
    }));
    const adapter = new GeminiAdapter();

    await adapter.chat(
      adapterConfig('gemini-2.5-flash'),
      [{ role: 'user', content: 'hi' }],
      undefined,
      { reasoningEffort: 'high', maxTokens: 512 },
    );

    expect((capturedBody().generationConfig as Record<string, unknown>).thinkingConfig).toBeUndefined();
  });
});
