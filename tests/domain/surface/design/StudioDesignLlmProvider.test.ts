/**
 * The adapter from the canonical LLM runtime to the design provider port.
 * Every option the design service decides must reach the runtime unchanged.
 */

import { createStudioLlmProvider } from '../../../../src/domain/surface/design/StudioDesignLlmProvider.js';
import type { LlmResponse } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

const RESPONSE: LlmResponse = {
  content: '<html lang="en"></html>',
  toolCalls: [],
  finishReason: 'stop',
};

describe('Studio design LLM provider adapter', () => {
  it('forwards the generation options to the runtime', async () => {
    const chat = jest.fn(async () => RESPONSE);
    const provider = createStudioLlmProvider({ chat });
    const controller = new AbortController();

    const response = await provider.chat(
      [{ role: 'user', content: 'Build a dashboard' }],
      undefined,
      {
        modelName: 'minimaxai/minimax-m3.1-flash',
        temperature: 0.2,
        maxTokens: 8192,
        reasoningEffort: 'low',
        signal: controller.signal,
      },
    );

    expect(response).toBe(RESPONSE);
    expect(chat).toHaveBeenCalledWith(
      [{ role: 'user', content: 'Build a dashboard' }],
      undefined,
      {
        modelName: 'minimaxai/minimax-m3.1-flash',
        temperature: 0.2,
        maxTokens: 8192,
        reasoningEffort: 'low',
        signal: controller.signal,
      },
    );
    expect(provider.name).toBe('zavorth-studio-llm-runtime');
  });
});
