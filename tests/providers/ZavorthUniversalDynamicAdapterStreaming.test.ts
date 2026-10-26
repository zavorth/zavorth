import '../../src/domain/providers/infrastructure/protocols/index.js'; // side-effect: registers built-in protocols
import { sanitizedProviderFetch } from '../../src/domain/security/SanitizedProviderFetch.js';
import { ZavorthUniversalAdapter } from '../../src/domain/providers/infrastructure/adapters/ZavorthUniversalAdapter.js';
import type { LlmStreamEvent } from '../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

jest.mock('../../src/domain/security/SanitizedProviderFetch.js', () => ({
  sanitizedProviderFetch: jest.fn(),
}));

const fetchMock = sanitizedProviderFetch as jest.MockedFunction<typeof sanitizedProviderFetch>;

function sseResponse(lines: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) {
        controller.enqueue(encoder.encode(`${line}\n`));
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

async function collect(gen: AsyncIterable<LlmStreamEvent>): Promise<LlmStreamEvent[]> {
  const events: LlmStreamEvent[] = [];
  for await (const event of gen) {
    events.push(event);
  }
  return events;
}

describe('ZavorthUniversalAdapter native streaming', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('streams openai-compatible SSE deltas and a terminal done with tokens', async () => {
    const calls: Array<{ body: string }> = [];
    fetchMock.mockImplementation(async (_url, init) => {
      calls.push({ body: String(init?.body ?? '') });
      return sseResponse([
        'data: {"choices":[{"delta":{"content":"Hel"}}]}',
        'data: {"choices":[{"delta":{"content":"lo"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":2}}',
        'data: [DONE]',
        '',
      ]);
    });
    const adapter = new ZavorthUniversalAdapter({
      providerId: 'openai',
      baseUrl: 'https://api.test/v1',
      apiKey: 'sk-x',
      defaultModel: 'gpt-x',
      protocol: 'openai_compatible',
    });

    const events = await collect(adapter.streamChat([{ role: 'user', content: 'hi' }], undefined, { modelName: 'gpt-x' }));
    expect(JSON.parse(calls[0]!.body)).toEqual(expect.objectContaining({ stream: true, model: 'gpt-x' }));
    expect(events.map((event) => event.type)).toEqual(['start', 'delta', 'delta', 'done']);
    expect(events[events.length - 1]!.response?.content).toBe('Hello');
    expect(events[events.length - 1]!.response?.metadata).toEqual(
      expect.objectContaining({ providerNativeTokenStreaming: true }),
    );
  });

  it('streams ollama NDJSON and captures eval counts on the final line', async () => {
    fetchMock.mockImplementation(async () => sseResponse([
      '{"message":{"content":"partial"},"done":false}',
      '{"message":{"content":" answer"},"done":false}',
      '{"done":true,"prompt_eval_count":11,"eval_count":5}',
    ]));
    const adapter = new ZavorthUniversalAdapter({
      providerId: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      apiKey: '',
      defaultModel: 'llama',
      protocol: 'ollama_native',
    });

    const events = await collect(adapter.streamChat([{ role: 'user', content: 'hi' }]));
    expect(events[events.length - 1]!.response?.content).toBe('partial answer');
    expect(events[events.length - 1]!.response?.tokens).toEqual({ input: 11, output: 5 });
  });

  it('never surfaces provider reasoning_content deltas as the answer text', async () => {
    fetchMock.mockImplementation(async () => sseResponse([
      'data: {"choices":[{"delta":{"reasoning_content":"thinking"}}]}',
      'data: {"choices":[{"delta":{"content":"final"},"finish_reason":"stop"}]}',
      'data: [DONE]',
      '',
    ]));
    const adapter = new ZavorthUniversalAdapter({
      providerId: 'openrouter',
      baseUrl: 'https://openrouter.test/v1',
      apiKey: '',
      defaultModel: 'r',
      protocol: 'openai_compatible',
    });

    const events = await collect(adapter.streamChat([{ role: 'user', content: 'hi' }]));
    const reasoningEvent = events.find((event) => (event.delta ?? '').includes('thinking'));
    expect(reasoningEvent).toBeUndefined();
    expect(events[events.length - 1]!.response?.content).toBe('final');
  });

  it('fails the stream visibly on a non-ok response (no silent empty answer)', async () => {
    fetchMock.mockImplementation(async () => new Response('upstream exploded', { status: 503 }));
    const adapter = new ZavorthUniversalAdapter({
      providerId: 'openai',
      baseUrl: 'https://api.test/v1',
      apiKey: 'sk-x',
      defaultModel: 'gpt-x',
      protocol: 'openai_compatible',
    });
    await expect(collect(adapter.streamChat([{ role: 'user', content: 'hi' }]))).rejects.toThrow(/503/);
  });

  it('gemini/claude protocols expose the single-event terminal projection', async () => {
    fetchMock.mockImplementation(async () => sseResponse([
      'data: {"type":"message_start","message":{"usage":{"input_tokens":1,"output_tokens":0}}}',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"claude says hi"}}',
      'data: {"type":"content_block_stop"}',
      'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}',
      'data: {"type":"message_stop"}',
    ]));
    const adapter = new ZavorthUniversalAdapter({
      providerId: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      apiKey: 'sk-x',
      defaultModel: 'claude-x',
      protocol: 'claude_native',
    });

    const events = await collect(adapter.streamChat([{ role: 'user', content: 'hi' }]));
    expect(events.map((event) => event.type)).toEqual(['start', 'delta', 'done']);
    expect(events[events.length - 1]!.response?.content).toBe('claude says hi');
    expect(events[events.length - 1]!.response?.tokens).toEqual({ input: 1, output: 2 });
  });
});
