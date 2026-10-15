/**
 * LlmCanvasLocaleTranslationAdapter tests — the concrete LLM adapter
 * behind ICanvasLocaleTranslationPort on a stubbed model client.
 *
 * Covered: request translation into the canonical chat messages (strict
 * translation contract system message + JSON user payload), tolerant
 * fenced/raw JSON extraction, key-completeness validation and the
 * never-throws error outcomes (empty completion, prose without JSON,
 * throwing client).
 */

import { describe, expect, it } from '@jest/globals';
import { LlmCanvasLocaleTranslationAdapter } from '../../../../../src/domain/surface/canvas/infrastructure/adapters/LlmCanvasLocaleTranslationAdapter.js';
import type { CanvasLocaleTranslationRequest } from '../../../../../src/domain/surface/canvas/application/services/CanvasDynamicLocaleService.js';
import type {
  LlmChatClient,
  LlmChatCompletion,
  LlmChatMessage,
} from '../../../../../src/domain/surface/canvas/infrastructure/adapters/LlmCanvasGenerationAdapter.js';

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

const REQUEST: CanvasLocaleTranslationRequest = {
  targetLocale: 'pt-BR',
  entries: [
    { key: 'regenerate', value: 'Regenerate' },
    { key: 'consoleTitle', value: 'Console' },
  ],
};

const TRANSLATIONS = { regenerate: 'Re-gerar', consoleTitle: 'Console da previa' };

describe('LlmCanvasLocaleTranslationAdapter — request translation', () => {
  it('builds a strict system contract and a JSON user payload', async () => {
    const client = new StubClient();
    const adapter = new LlmCanvasLocaleTranslationAdapter({ client });

    await adapter.translate(REQUEST);

    expect(client.calls).toHaveLength(1);
    const messages = client.calls[0] ?? [];
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('STRICT JSON');
    expect(messages[0]?.content).toContain('BCP-47');
    expect(messages[1]?.role).toBe('user');
    expect(messages[1]?.content).toContain('"targetLocale":"pt-BR"');
    expect(messages[1]?.content).toContain('"regenerate"');
  });

  it('appends the model hint to the system message when provided', async () => {
    const client = new StubClient();
    const adapter = new LlmCanvasLocaleTranslationAdapter({ client, modelHint: 'z-locale-fast' });

    await adapter.translate(REQUEST);

    expect(client.calls[0]?.[0]?.content).toContain('z-locale-fast');
  });
});

describe('LlmCanvasLocaleTranslationAdapter — response parsing', () => {
  it('parses a fenced json completion into ready translations', async () => {
    const client = new StubClient();
    client.responder = () => ({
      content: '```json\n' + JSON.stringify(TRANSLATIONS, null, 2) + '\n```',
    });
    const adapter = new LlmCanvasLocaleTranslationAdapter({ client });

    const result = await adapter.translate(REQUEST);

    expect(result.status).toBe('ready');
    expect(result.translations).toEqual(TRANSLATIONS);
  });

  it('parses a raw JSON completion without fences', async () => {
    const client = new StubClient();
    client.responder = () => ({ content: JSON.stringify(TRANSLATIONS) });
    const adapter = new LlmCanvasLocaleTranslationAdapter({ client });

    const result = await adapter.translate(REQUEST);

    expect(result.status).toBe('ready');
    expect(result.translations).toEqual(TRANSLATIONS);
  });

  it('resolves an error outcome for prose without JSON', async () => {
    const client = new StubClient();
    client.responder = () => ({ content: 'I cannot translate these strings right now.' });
    const adapter = new LlmCanvasLocaleTranslationAdapter({ client });

    const result = await adapter.translate(REQUEST);

    expect(result.status).toBe('error');
    expect(result.translations).toBeUndefined();
    expect(result.message).toBeDefined();
  });

  it('resolves an error outcome when a requested key is missing or empty', async () => {
    const client = new StubClient();
    client.responder = () => ({
      content: JSON.stringify({ regenerate: 'Re-gerar', consoleTitle: '   ' }),
    });
    const adapter = new LlmCanvasLocaleTranslationAdapter({ client });

    const result = await adapter.translate(REQUEST);

    expect(result.status).toBe('error');
    expect(result.message).toContain('consoleTitle');
  });

  it('resolves an error outcome on empty completions', async () => {
    const client = new StubClient();
    client.responder = () => ({ content: null });
    const adapter = new LlmCanvasLocaleTranslationAdapter({ client });

    const result = await adapter.translate(REQUEST);

    expect(result.status).toBe('error');
    expect(result.message).toContain('empty');
  });

  it('resolves an error outcome when the client throws (never throws itself)', async () => {
    const client = new StubClient();
    client.throwOnChat = new Error('socket hang up');
    const adapter = new LlmCanvasLocaleTranslationAdapter({ client });

    const result = await adapter.translate(REQUEST);

    expect(result.status).toBe('error');
    expect(result.message).toContain('socket hang up');
  });
});
