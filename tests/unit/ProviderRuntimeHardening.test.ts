import { describe, expect, it, vi } from 'vitest';
import { OpenAICompatibleProvider } from '../../src/domain/providers/infrastructure/base/OpenAICompatibleProvider.js';
import { initLogRotation } from '../../src/ai-gateway/lib/logRotation.js';

describe('Waves R0 & R1: Import Stability & Provider Runtime Hardening', () => {
  it('initializes logRotation without circular logger recursion', () => {
    expect(() => initLogRotation()).not.toThrow();
  });

  it('does not retry deterministic 401 auth errors in OpenAICompatibleProvider.chat', async () => {
    const createMock = vi.fn().mockRejectedValue(Object.assign(new Error('Unauthorized'), { status: 401 }));
    const provider = new OpenAICompatibleProvider({
      name: 'test-openai',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'bad-key',
      defaultModel: 'gpt-test',
    });
    (provider as unknown as { client: { chat: { completions: { create: typeof createMock } } } }).client = {
      chat: { completions: { create: createMock } },
    };

    await expect(provider.chat([{ role: 'user', content: 'hi' }])).rejects.toThrow('Unauthorized');
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it('waits for the provider retry-after window before retrying a 429 in chat', async () => {
    const rateLimited = Object.assign(new Error('Too Many Requests'), {
      status: 429,
      headers: { 'retry-after': '1' },
    });
    const createMock = vi.fn()
      .mockRejectedValueOnce(rateLimited)
      .mockResolvedValueOnce({ choices: [{ message: { content: 'ok', tool_calls: [] }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 1 } });
    const provider = new OpenAICompatibleProvider({
      name: 'test-openai',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'key',
      defaultModel: 'gpt-test',
    });
    (provider as unknown as { client: { chat: { completions: { create: typeof createMock } } } }).client = {
      chat: { completions: { create: createMock } },
    };

    const startedAt = Date.now();
    const response = await provider.chat([{ role: 'user', content: 'hi' }]);
    const elapsedMs = Date.now() - startedAt;

    expect(response.content).toBe('ok');
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(elapsedMs).toBeGreaterThanOrEqual(900);
  }, 20_000);

  it('throws on empty choices[0] instead of returning a silent placeholder string', async () => {
    const createMock = vi.fn().mockResolvedValue({ choices: [] });
    const provider = new OpenAICompatibleProvider({
      name: 'test-openai',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'key',
      defaultModel: 'gpt-test',
    });
    (provider as unknown as { client: { chat: { completions: { create: typeof createMock } } } }).client = {
      chat: { completions: { create: createMock } },
    };

    await expect(provider.chat([{ role: 'user', content: 'hi' }])).rejects.toThrow('empty completion response');
  });

  it('forwards options.maxTokens in OpenAICompatibleProvider.streamChat', async () => {
    async function* emptyStream() {
      // yields nothing
    }
    const createMock = vi.fn().mockResolvedValue(emptyStream());
    const provider = new OpenAICompatibleProvider({
      name: 'test-openai',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'key',
      defaultModel: 'gpt-test',
      maxTokens: 8000,
    });
    (provider as unknown as { client: { chat: { completions: { create: typeof createMock } } } }).client = {
      chat: { completions: { create: createMock } },
    };

    for await (const _ of provider.streamChat([{ role: 'user', content: 'hi' }], undefined, { maxTokens: 1234 })) {
      // consume
    }
    expect(createMock).toHaveBeenCalledTimes(1);
    const callArg = createMock.mock.calls[0]?.[0] as { max_tokens?: number };
    expect(callArg.max_tokens).toBe(1234);
  });
});
