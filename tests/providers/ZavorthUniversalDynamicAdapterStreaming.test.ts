import { ZavorthUniversalDynamicAdapter } from '../../src/providers/ZavorthUniversalDynamicAdapter.js';
import type { LlmStreamEvent } from '../../src/providers/ILlmProvider.js';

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

describe('ZavorthUniversalDynamicAdapter native streaming', () => {
  it('streams openai-compatible SSE deltas and a terminal done with tokens', async () => {
    const calls: Array<{ body: string }> = [];
    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'openai',
      baseUrl: 'https://api.test/v1',
      apiKey: 'sk-x',
      defaultModel: 'gpt-x',
      protocol: 'openai_compatible',
      fetchImpl: async (_url, init) => {
        calls.push({ body: String(init?.body ?? '') });
        return sseResponse([
          'data: {"choices":[{"delta":{"content":"Hel"}}]}',
          'data: {"choices":[{"delta":{"content":"lo"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":2}}',
          'data: [DONE]',
          '',
        ]);
      },
    });

    const events = await collect(adapter.streamChat([{ role: 'user', content: 'hi' }], undefined, { modelName: 'gpt-x' }));
    expect(JSON.parse(calls[0]!.body)).toEqual(expect.objectContaining({ stream: true, model: 'gpt-x' }));
    expect(events.map((event) => event.type)).toEqual(['start', 'delta', 'delta', 'done']);
    expect(events[events.length - 1]!.response?.content).toBe('Hello');
    expect(events[events.length - 1]!.response?.tokens).toEqual({ input: 3, output: 2 });
    expect(events[events.length - 1]!.response?.metadata).toEqual(
      expect.objectContaining({ providerNativeTokenStreaming: true }),
    );
  });

  it('streams ollama NDJSON and captures eval counts on the final line', async () => {
    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      apiKey: '',
      defaultModel: 'llama',
      protocol: 'ollama_native',
      fetchImpl: async () => sseResponse([
        '{"message":{"content":"partial"},"done":false}',
        '{"message":{"content":" answer"},"done":true,"prompt_eval_count":11,"eval_count":5}',
      ]),
    });

    const events = await collect(adapter.streamChat([{ role: 'user', content: 'hi' }]));
    expect(events[events.length - 1]!.response?.content).toBe('partial answer');
    expect(events[events.length - 1]!.response?.tokens).toEqual({ input: 11, output: 5 });
  });

  it('surfaces provider reasoning_content deltas as stream metadata', async () => {
    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'openrouter',
      baseUrl: 'https://openrouter.test/v1',
      apiKey: '',
      defaultModel: 'r',
      protocol: 'openai_compatible',
      fetchImpl: async () => sseResponse([
        'data: {"choices":[{"delta":{"reasoning_content":"thinking"}}]}',
        'data: {"choices":[{"delta":{"content":"final"},"finish_reason":"stop"}]}',
        'data: [DONE]',
        '',
      ]),
    });

    const events = await collect(adapter.streamChat([{ role: 'user', content: 'hi' }]));
    const reasoningEvent = events.find((event) => event.metadata?.reasoningContent === 'thinking');
    expect(reasoningEvent).toBeTruthy();
    expect(events[events.length - 1]!.response?.content).toBe('final');
  });

  it('fails the stream visibly on a non-ok response (no silent empty answer)', async () => {
    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'openai',
      baseUrl: 'https://api.test/v1',
      apiKey: 'sk-x',
      defaultModel: 'gpt-x',
      protocol: 'openai_compatible',
      fetchImpl: async () => new Response('upstream exploded', { status: 503 }),
    });
    await expect(collect(adapter.streamChat([{ role: 'user', content: 'hi' }]))).rejects.toThrow(/HTTP 503/);
  });

  it('gemini/claude protocols expose the single-event terminal projection', async () => {
    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      apiKey: 'sk-x',
      defaultModel: 'claude-x',
      protocol: 'claude_native',
      fetchImpl: async () => new Response(JSON.stringify({
        content: [{ type: 'text', text: 'claude says hi' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 2 },
      }), { status: 200 }),
    });

    const events = await collect(adapter.streamChat([{ role: 'user', content: 'hi' }]));
    expect(events.map((event) => event.type)).toEqual(['start', 'done']);
    expect(events[1]!.response?.content).toBe('claude says hi');
  });
});
