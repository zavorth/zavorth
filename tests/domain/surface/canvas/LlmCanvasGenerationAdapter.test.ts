/**
 * LlmCanvasGenerationAdapter tests — Marco G2: the concrete LLM adapter on
 * top of a stubbed model client.
 *
 * Covered: request translation into the canonical chat messages (strict
 * pure-JSON system instruction + user request with serialized context),
 * safe JSON parsing of model completions (direct, fenced and prose-wrapped),
 * and transport-error propagation so the G1 service's defensive fallback
 * engages.
 */

import { describe, expect, it } from '@jest/globals';
import {
  CanvasGenerationTransportError,
  LlmCanvasGenerationAdapter,
  type LlmChatClient,
  type LlmChatCompletion,
  type LlmChatMessage,
} from '../../../../src/domain/surface/canvas/infrastructure/adapters/LlmCanvasGenerationAdapter.js';

class StubClient implements LlmChatClient {
  public calls: LlmChatMessage[][] = [];
  public responder: (
    messages: readonly LlmChatMessage[],
  ) => LlmChatCompletion | Promise<LlmChatCompletion> = () => ({
    content: '{}',
  });
  public throwOnChat: Error | null = null;

  public async chat(messages: readonly LlmChatMessage[]): Promise<LlmChatCompletion> {
    this.calls.push([...messages]);
    if (this.throwOnChat) {
      throw this.throwOnChat;
    }
    return this.responder(messages);
  }
}

const REQUEST = {
  prompt: 'incident review canvas with latency metrics',
  context: { entityId: 'entity-42' },
};

describe('LlmCanvasGenerationAdapter — request translation', () => {
  it('builds a strict system message and a user message with prompt and context', async () => {
    const client = new StubClient();
    const adapter = new LlmCanvasGenerationAdapter({ client });

    await adapter.generateCanvasPayload(REQUEST);

    expect(client.calls).toHaveLength(1);
    const messages = client.calls[0] ?? [];
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('PURE JSON only');
    expect(messages[0]?.content).toContain('"container"');
    expect(messages[0]?.content).toContain('"ticker"');
    expect(messages[1]?.role).toBe('user');
    expect(messages[1]?.content).toContain(REQUEST.prompt);
    expect(messages[1]?.content).toContain('"entityId":"entity-42"');
  });

  it('appends the model hint to the system message when provided', async () => {
    const client = new StubClient();
    const adapter = new LlmCanvasGenerationAdapter({ client, modelHint: 'z-canvas-fast' });

    await adapter.generateCanvasPayload(REQUEST);

    expect(client.calls[0]?.[0]?.content).toContain('z-canvas-fast');
  });

  it('omits the context block when the context is empty', async () => {
    const client = new StubClient();
    const adapter = new LlmCanvasGenerationAdapter({ client });

    await adapter.generateCanvasPayload({ prompt: 'no context request' });

    expect(client.calls[0]?.[1]?.content).not.toContain('Context (JSON)');
  });
});

describe('LlmCanvasGenerationAdapter — safe JSON parsing', () => {
  it('parses a clean JSON completion into the payload', async () => {
    const payload = { canvasId: 'c-1', title: 'T', nodes: [] };
    const client = new StubClient();
    client.responder = () => ({ content: JSON.stringify(payload) });
    const adapter = new LlmCanvasGenerationAdapter({ client });

    const result = await adapter.generateCanvasPayload(REQUEST);

    expect(result).toEqual(payload);
  });

  it('extracts JSON wrapped in markdown fences', async () => {
    const payload = { canvasId: 'c-2', title: 'Fenced', nodes: [] };
    const client = new StubClient();
    client.responder = () => ({
      content: '```json\n' + JSON.stringify(payload, null, 2) + '\n```',
    });
    const adapter = new LlmCanvasGenerationAdapter({ client });

    const result = await adapter.generateCanvasPayload(REQUEST);

    expect(result).toEqual(payload);
  });

  it('extracts JSON from prose-wrapped completions (first brace to last brace)', async () => {
    const payload = { canvasId: 'c-3', title: 'Prose', nodes: [] };
    const client = new StubClient();
    client.responder = () => ({
      content: 'Here is the canvas you asked for:\n' + JSON.stringify(payload) + '\nLet me know if you need changes.',
    });
    const adapter = new LlmCanvasGenerationAdapter({ client });

    const result = await adapter.generateCanvasPayload(REQUEST);

    expect(result).toEqual(payload);
  });

  it('throws a transport error when the completion has no parseable JSON', async () => {
    const client = new StubClient();
    client.responder = () => ({ content: 'I cannot generate a canvas right now, sorry.' });
    const adapter = new LlmCanvasGenerationAdapter({ client });

    await expect(adapter.generateCanvasPayload(REQUEST)).rejects.toBeInstanceOf(
      CanvasGenerationTransportError,
    );
  });

  it('throws a transport error on empty completions', async () => {
    const client = new StubClient();
    client.responder = () => ({ content: null });
    const adapter = new LlmCanvasGenerationAdapter({ client });

    await expect(adapter.generateCanvasPayload(REQUEST)).rejects.toThrow('empty completion');
  });
});

describe('LlmCanvasGenerationAdapter — transport propagation', () => {
  it('propagates client failures as transport errors (fallback engages upstream)', async () => {
    const client = new StubClient();
    client.throwOnChat = new Error('socket hang up');
    const adapter = new LlmCanvasGenerationAdapter({ client });

    await expect(adapter.generateCanvasPayload(REQUEST)).rejects.toThrow(
      'canvas generation transport failed: socket hang up',
    );
  });
});
