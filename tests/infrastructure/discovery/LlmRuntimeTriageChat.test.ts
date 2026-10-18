import { LlmRuntimeTriageChat } from '../../../src/infrastructure/discovery/LlmRuntimeTriageChat.js';
import type { LlmRuntimeService } from '../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { ChatMessage } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

describe('LlmRuntimeTriageChat (Frente P production wiring)', () => {
  it('routes one prompt through the canonical runtime chat and returns the assistant text', async () => {
    const seen: ChatMessage[][] = [];
    const runtime = {
      chat: async (messages: ChatMessage[]) => {
        seen.push(messages);
        return { content: '{"assessments":[]}', toolCalls: [], finishReason: 'stop' };
      },
    } as unknown as Pick<LlmRuntimeService, 'chat'>;
    const chat = new LlmRuntimeTriageChat(runtime);

    const text = await chat.complete('classify these candidates');

    expect(text).toBe('{"assessments":[]}');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual([{ role: 'user', content: 'classify these candidates' }]);
  });

  it('degrades null model content into an empty string (triage rejects it fail-closed upstream)', async () => {
    const runtime = {
      chat: async () => ({ content: null, toolCalls: [], finishReason: 'stop' }),
    } as unknown as Pick<LlmRuntimeService, 'chat'>;
    const chat = new LlmRuntimeTriageChat(runtime);
    expect(await chat.complete('prompt')).toBe('');
  });

  it('propagates runtime failures so the triage soft-fails loudly upstream', async () => {
    const runtime = {
      chat: async () => {
        throw new Error('no provider route');
      },
    } as unknown as Pick<LlmRuntimeService, 'chat'>;
    const chat = new LlmRuntimeTriageChat(runtime);
    await expect(chat.complete('prompt')).rejects.toThrow('no provider route');
  });
});
