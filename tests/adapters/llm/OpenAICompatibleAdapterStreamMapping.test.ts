import { describe, it, expect } from '@jest/globals';
import { streamOpenAICompatibleCompletion } from '../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleStreaming.js';

async function* payloadStream<T>(payloads: T[]): AsyncIterable<T> {
  for (const payload of payloads) {
    yield payload;
  }
}

async function collect<T>(events: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const event of events) {
    out.push(event);
  }
  return out;
}

describe('streamOpenAICompatibleCompletion (adapter stream mapping)', () => {
  it('keeps the final content chunk that shares its payload with finish_reason', async () => {
    const events = await collect(
      streamOpenAICompatibleCompletion(
        payloadStream([
          { choices: [{ delta: { content: '<tool_call>web_search' }, finish_reason: null }] },
          { choices: [{ delta: { content: '</arg_value>' }, finish_reason: null }] },
          { choices: [{ delta: { content: '</tool_call>' }, finish_reason: 'stop' }] },
        ])
      )
    );

    const done = events[events.length - 1];
    expect(done.type).toBe('done');
    // Regression: the closing tag used to be dropped because the payload that
    // carried finish_reason was skipped entirely, cutting messages mid-token.
    expect(done.response?.content).toBe('<tool_call>web_search</arg_value></tool_call>');
    expect(done.response?.finishReason).toBe('stop');
  });

  it('propagates the provider finish_reason instead of hardcoding stop', async () => {
    const events = await collect(
      streamOpenAICompatibleCompletion(
        payloadStream([{ choices: [{ delta: { content: 'partial' }, finish_reason: 'length' }] }])
      )
    );

    expect(events[events.length - 1].response?.finishReason).toBe('length');
    expect(events[events.length - 1].response?.content).toBe('partial');
  });

  it('emits start and delta events while accumulating content', async () => {
    const events = await collect(
      streamOpenAICompatibleCompletion(
        payloadStream([
          { choices: [{ delta: { content: 'Olá ' }, finish_reason: null }] },
          { choices: [{ delta: { content: 'mundo' }, finish_reason: null }] },
        ])
      )
    );

    expect(events[0].type).toBe('start');
    expect(events.filter((event) => event.type === 'delta')).toHaveLength(2);
    expect(events[events.length - 1].response?.content).toBe('Olá mundo');
    expect(events[events.length - 1].response?.finishReason).toBe('stop');
  });

  it('reassembles fragmented native tool calls into the done response', async () => {
    const events = await collect(
      streamOpenAICompatibleCompletion(
        payloadStream([
          { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_7', function: { name: 'read_file', arguments: '' } }] }, finish_reason: null }] },
          { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"path":' } }] }, finish_reason: null }] },
          { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"package.json"}' } }] }, finish_reason: 'tool_calls' }] },
        ])
      )
    );

    const toolDeltas = events.filter((event) => event.type === 'tool_call_delta');
    expect(toolDeltas.length).toBeGreaterThan(0);
    const done = events[events.length - 1];
    expect(done.response?.toolCalls).toEqual([
      { id: 'call_7', name: 'read_file', arguments: { path: 'package.json' } },
    ]);
    expect(done.response?.finishReason).toBe('tool_calls');
  });

  it('surfaces provide-reported usage from the final chunk onto response.tokens', async () => {
    const events = await collect(
      streamOpenAICompatibleCompletion(
        payloadStream([
          { choices: [{ delta: { content: 'hi' }, finish_reason: null }] },
          {
            choices: [{ delta: {}, finish_reason: 'stop' }],
            usage: {
              prompt_tokens: 1234,
              completion_tokens: 56,
              prompt_tokens_details: { cached_tokens: 1000 },
              completion_tokens_details: { reasoning_tokens: 20 },
            },
          },
        ])
      )
    );

    const done = events[events.length - 1];
    expect(done.response?.tokens).toEqual(
      expect.objectContaining({ input: 1234, output: 56, cacheRead: 1000, reasoning: 20 }),
    );
  });
});
