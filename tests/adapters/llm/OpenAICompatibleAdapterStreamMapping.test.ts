import { describe, it, expect } from '@jest/globals';
import { mapChatCompletionStream } from '../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';

async function* payloadStream(payloads: unknown[]): AsyncIterable<unknown> {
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

describe('mapChatCompletionStream', () => {
  it('keeps the final content chunk that shares its payload with finish_reason', async () => {
    const events = await collect(
      mapChatCompletionStream(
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
      mapChatCompletionStream(
        payloadStream([{ choices: [{ delta: { content: 'partial' }, finish_reason: 'length' }] }])
      )
    );

    expect(events[events.length - 1].response?.finishReason).toBe('length');
    expect(events[events.length - 1].response?.content).toBe('partial');
  });

  it('emits start and delta events while accumulating content', async () => {
    const events = await collect(
      mapChatCompletionStream(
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
});
