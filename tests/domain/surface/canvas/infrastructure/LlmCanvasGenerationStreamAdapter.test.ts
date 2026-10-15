/**
 * LlmCanvasGenerationStreamAdapter tests — D3: the streaming canvas adapter
 * over stubbed model clients. Native mode: real deltas surface as ordered
 * chunk events and the terminal done event carries the finish-parsed
 * document; clients without a streaming API degrade honestly to ONE
 * full-text chunk; any client failure maps to a single error event and
 * the iterator NEVER throws. Node environment; no network.
 */

import { describe, expect, it } from '@jest/globals';
import {
  CANVAS_STREAM_ADAPTER_MODE,
  LlmCanvasGenerationStreamAdapter,
} from '../../../../../src/domain/surface/canvas/infrastructure/adapters/LlmCanvasGenerationStreamAdapter.js';
import type {
  LlmChatClient,
  LlmChatCompletion,
  LlmChatMessage,
} from '../../../../../src/domain/surface/canvas/infrastructure/adapters/LlmCanvasGenerationAdapter.js';
import type {
  CanvasGenerationStreamEvent,
} from '../../../../../src/domain/surface/canvas/application/services/CanvasStreamingGenerationService.js';

const DOC = {
  schemaVersion: '1.0.0',
  canvasId: 'canvas-1',
  title: 'Native',
  nodes: [{ id: 'n1', type: 'card', title: 'A', body: 'B' }],
};
const DOC_JSON = JSON.stringify(DOC);

const REQUEST = {
  prompt: 'incident review canvas with latency metrics',
  context: { entityId: 'entity-42' },
};

/** Native-capable stub: streamChat yields delta events, then one done event. */
class StubNativeStreamClient implements LlmChatClient {
  public calls: LlmChatMessage[][] = [];
  public deltas: string[] = [];
  public finalContent: string | null = null;
  public throwInside: Error | null = null;

  public async chat(messages: readonly LlmChatMessage[]): Promise<LlmChatCompletion> {
    this.calls.push([...messages]);
    return { content: this.finalContent };
  }

  public async *streamChat(
    messages: readonly LlmChatMessage[],
  ): AsyncIterable<Record<string, unknown>> {
    this.calls.push([...messages]);
    if (this.throwInside) {
      throw this.throwInside;
    }
    for (const delta of this.deltas) {
      yield { type: 'delta', delta };
    }
    yield { type: 'done', done: true, response: { content: this.finalContent } };
  }
}

/** Lean stub: only the single-shot chat port. */
class StubSingleShotClient implements LlmChatClient {
  public calls: LlmChatMessage[][] = [];
  public finalContent: string | null = null;
  public throwOnChat: Error | null = null;

  public async chat(messages: readonly LlmChatMessage[]): Promise<LlmChatCompletion> {
    this.calls.push([...messages]);
    if (this.throwOnChat) {
      throw this.throwOnChat;
    }
    return { content: this.finalContent };
  }
}

async function collectEvents(
  adapter: LlmCanvasGenerationStreamAdapter,
  request: { prompt: string; context?: Record<string, unknown> } = REQUEST,
): Promise<CanvasGenerationStreamEvent[]> {
  const events: CanvasGenerationStreamEvent[] = [];
  for await (const event of adapter.streamGeneration(request)) {
    events.push(event);
  }
  return events;
}

describe('LlmCanvasGenerationStreamAdapter — adapter mode', () => {
  it('pins the streaming investigation verdict: native APIs found in the runtime', () => {
    expect(CANVAS_STREAM_ADAPTER_MODE).toBe('native');
  });
});

describe('LlmCanvasGenerationStreamAdapter — native streaming', () => {
  it('yields ordered chunk events per real delta and a done event with the parsed document', async () => {
    const client = new StubNativeStreamClient();
    const deltas = [
      '{"schemaVersion":"1.0.0"',
      ',"canvasId":"canvas-1","title":"Native"',
      ',"nodes":[{"id":"n1","type":"card","title":"A","body":"B"}]}',
    ];
    client.deltas = deltas;
    client.finalContent = DOC_JSON;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    const events = await collectEvents(adapter);

    expect(client.calls).toHaveLength(1);
    expect(events).toHaveLength(deltas.length + 1);
    expect(events.slice(0, deltas.length)).toEqual(deltas.map((text) => ({ type: 'chunk', text })));
    const done = events[events.length - 1];
    expect(done?.type).toBe('done');
    if (done?.type === 'done') {
      expect(done.document).toEqual(DOC);
    }
  });

  it('delivers the full completion as ONE honest chunk when the provider emitted no deltas', async () => {
    const client = new StubNativeStreamClient();
    client.finalContent = DOC_JSON;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    const events = await collectEvents(adapter);

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ type: 'chunk', text: DOC_JSON });
    const done = events[1];
    expect(done?.type).toBe('done');
    if (done?.type === 'done') {
      expect(done.document).toEqual(DOC);
    }
  });

  it('emits done with a null document for an empty completion and no chunk events', async () => {
    const client = new StubNativeStreamClient();
    client.finalContent = null;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    const events = await collectEvents(adapter);

    expect(events).toEqual([{ type: 'done', document: null }]);
  });

  it('maps a mid-stream client failure to a single error event and never throws', async () => {
    const client = new StubNativeStreamClient();
    client.deltas = ['{"partial":'];
    client.throwInside = new Error('socket hang up');
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    const events = await collectEvents(adapter);

    expect(events).toHaveLength(1);
    const errorEvent = events[0];
    expect(errorEvent?.type).toBe('error');
    if (errorEvent?.type === 'error') {
      expect(errorEvent.message).toContain('canvas generation stream failed');
      expect(errorEvent.message).toContain('socket hang up');
    }
  });
});

describe('LlmCanvasGenerationStreamAdapter — single-shot fallback', () => {
  it('yields ONE full-text chunk plus done for clients without a streaming API', async () => {
    const client = new StubSingleShotClient();
    client.finalContent = DOC_JSON;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    const events = await collectEvents(adapter);

    expect(client.calls).toHaveLength(1);
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ type: 'chunk', text: DOC_JSON });
    const done = events[1];
    expect(done?.type).toBe('done');
    if (done?.type === 'done') {
      expect(done.document).toEqual(DOC);
    }
  });

  it('maps a single-shot client failure to a single error event and never throws', async () => {
    const client = new StubSingleShotClient();
    client.throwOnChat = new Error('connection reset');
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    const events = await collectEvents(adapter);

    expect(events).toHaveLength(1);
    const errorEvent = events[0];
    expect(errorEvent?.type).toBe('error');
    if (errorEvent?.type === 'error') {
      expect(errorEvent.message).toContain('connection reset');
    }
  });

  it('emits done with a null document for an empty single-shot completion', async () => {
    const client = new StubSingleShotClient();
    client.finalContent = null;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    const events = await collectEvents(adapter);

    expect(events).toEqual([{ type: 'done', document: null }]);
  });
});

describe('LlmCanvasGenerationStreamAdapter — request translation parity', () => {
  it('builds the strict system message and the user message with prompt and context', async () => {
    const client = new StubNativeStreamClient();
    client.finalContent = DOC_JSON;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    await collectEvents(adapter);

    const messages = client.calls[0] ?? [];
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('PURE JSON only');
    expect(messages[0]?.content).toContain('"container"');
    expect(messages[0]?.content).toContain('"ticker"');
    expect(messages[0]?.content).toContain('LANGUAGE REQUIREMENT (STRICT)');
    expect(messages[1]?.role).toBe('user');
    expect(messages[1]?.content).toContain(REQUEST.prompt);
    expect(messages[1]?.content).toContain('"entityId":"entity-42"');
  });

  it('resolves the output language from the request context', async () => {
    const client = new StubNativeStreamClient();
    client.finalContent = DOC_JSON;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    await collectEvents(adapter, { prompt: 'localized canvas', context: { outputLanguage: 'en-US' } });

    expect(client.calls[0]?.[0]?.content).toContain('"en-US"');
  });

  it('appends the model hint to the system message when provided', async () => {
    const client = new StubNativeStreamClient();
    client.finalContent = DOC_JSON;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client, modelHint: 'z-canvas-fast' });

    await collectEvents(adapter);

    expect(client.calls[0]?.[0]?.content).toContain('z-canvas-fast');
  });

  it('omits the context block when the context is empty', async () => {
    const client = new StubSingleShotClient();
    client.finalContent = DOC_JSON;
    const adapter = new LlmCanvasGenerationStreamAdapter({ client });

    await collectEvents(adapter, { prompt: 'no context request' });

    expect(client.calls[0]?.[1]?.content).not.toContain('Context (JSON)');
  });
});
