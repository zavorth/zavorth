import { describe, it, expect, jest, afterEach } from '@jest/globals';

jest.mock('../../../src/domain/security/SafeFetchService.js');
import { safeFetch } from '../../../src/domain/security/SafeFetchService.js';
import { GoogleGenAiAdapter } from '../../../src/domain/providers/infrastructure/adapters/GoogleGenAiAdapter.js';
import type { StreamChunk } from '../../../src/domain/providers/infrastructure/adapters/LLMAdapterContract.js';

const mockedSafeFetch = safeFetch as jest.MockedFunction<typeof safeFetch>;

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

describe('GoogleGenAiAdapter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should instantiate with Gemini defaults', () => {
    const adapter = new GoogleGenAiAdapter({ apiKey: 'test-gemini-key' });
    expect(adapter.id).toBe('google');
    expect(adapter.name).toContain('Google Gemini');
  });

  it('should list models dynamically from the provider endpoint', async () => {
    const adapter = new GoogleGenAiAdapter({ apiKey: 'test-gemini-key' });
    mockedSafeFetch.mockResolvedValue(jsonResponse({
      models: [
        { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' },
        { name: 'models/gemini-2.5-pro' },
      ],
    }));
    const models = await adapter.listModels();
    expect(models.map((m) => m.id)).toEqual(['gemini-2.5-flash', 'gemini-2.5-pro']);
    expect(models[0].displayName).toBe('Gemini 2.5 Flash');
    expect(models[1].displayName).toBe('gemini-2.5-pro');
  });

  it('should return no models when the endpoint is unavailable', async () => {
    const adapter = new GoogleGenAiAdapter();
    mockedSafeFetch.mockResolvedValue(new Response('quota', { status: 403 }));
    expect(await adapter.listModels()).toEqual([]);
  });

  it('stops consuming the stream at the DONE marker', async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode([
          'data: {"candidates":[{"content":{"parts":[{"text":"ready"}]}}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":2}}\n\n',
          'data: [DONE]\n\n',
          'data: {not-json}\n\n',
        ].join('')));
        controller.close();
      },
    });
    mockedSafeFetch.mockResolvedValue(new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    }));
    const adapter = new GoogleGenAiAdapter({ apiKey: 'test-gemini-key' });

    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.streamComplete(
      [{ role: 'user', content: 'hello' }],
      { model: 'gemini-2.5-flash' },
    )) {
      chunks.push(chunk);
    }

    expect(chunks.map((chunk) => chunk.deltaText)).toEqual(['ready', '']);
    expect(chunks.at(-1)?.usage).toEqual({
      promptTokens: 10,
      completionTokens: 2,
      totalTokens: 12,
    });
  });

  it('fails closed when a stream event is malformed', async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {not-json}\n\n'));
        controller.close();
      },
    });
    mockedSafeFetch.mockResolvedValue(new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    }));
    const adapter = new GoogleGenAiAdapter({ apiKey: 'test-gemini-key' });

    await expect(async () => {
      for await (const chunk of adapter.streamComplete(
        [{ role: 'user', content: 'hello' }],
        { model: 'gemini-2.5-flash' },
      )) {
        void chunk;
      }
    }).rejects.toThrow('invalid stream event');
  });
});
