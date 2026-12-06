import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { OpenAICompatibleAdapter } from '../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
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
    providerId: 'custom-groq',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.groq.test/openai/v1',
    apiKey: 'test-key',
    defaultModel: 'llama-3.3-70b-versatile',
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
const OK_RESPONSE = {
  choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 9, completion_tokens: 3 },
};

describe('OpenAICompatibleAdapter', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('exposes the OpenAI-compatible protocol', () => {
    expect(new OpenAICompatibleAdapter().protocolId).toBe('openai_compatible');
  });

  it('sends the configured defaults to the chat completions endpoint', async () => {
    mockFetch.mockResolvedValue(jsonResponse(OK_RESPONSE));

    await new OpenAICompatibleAdapter().chat(adapterConfig(), USER_MESSAGE, undefined, undefined);

    const { url } = capturedRequest();
    expect(url).toBe('https://api.groq.test/openai/v1/chat/completions');
    expect(capturedHeaders()).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer test-key',
    });
    expect(capturedBody()).toMatchObject({
      model: 'llama-3.3-70b-versatile',
      stream: false,
      messages: [{ role: 'user', content: 'hi' }],
    });
  });

  it('sends no authorization header when the api key is missing', async () => {
    mockFetch.mockResolvedValue(jsonResponse(OK_RESPONSE));

    await new OpenAICompatibleAdapter().chat(
      adapterConfig({ apiKey: '' }),
      USER_MESSAGE,
      undefined,
      undefined,
    );

    expect(capturedHeaders().Authorization).toBeUndefined();
  });

  it('maps the response payload into content and token usage', async () => {
    mockFetch.mockResolvedValue(jsonResponse(OK_RESPONSE));

    const response = await new OpenAICompatibleAdapter().chat(
      adapterConfig(),
      USER_MESSAGE,
      undefined,
      undefined,
    );

    expect(response.content).toBe('ok');
    expect(response.finishReason).toBe('stop');
    expect(response.tokens).toEqual({ input: 9, output: 3 });
  });

  it('sends real audio bytes as OpenAI input_audio content parts', async () => {
    mockFetch.mockResolvedValue(jsonResponse(OK_RESPONSE));
    const audioBase64 = Buffer.from('RIFF....WAVEfmt ').toString('base64');

    await new OpenAICompatibleAdapter().chat(
      adapterConfig({ defaultModel: 'gemini-2.5-flash' }),
      [
        {
          role: 'user',
          content: 'Please listen to the attached audio and respond.',
          inlineData: [{ mimeType: 'audio/wav', data: audioBase64 }],
        },
      ],
      undefined,
      undefined,
    );

    expect(capturedBody().messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Please listen to the attached audio and respond.' },
          {
            type: 'input_audio',
            input_audio: { data: audioBase64, format: 'wav' },
          },
        ],
      },
    ]);
  });

  it('fails when the provider rejects the request', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ error: 'nope' }, false, 400));

    await expect(
      new OpenAICompatibleAdapter().chat(adapterConfig(), USER_MESSAGE, undefined, undefined),
    ).rejects.toThrow();
  });
});
