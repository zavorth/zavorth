import { describe, expect, test, jest } from '@jest/globals';
import { RuntimeLlmPortAdapter } from '../../../src/infrastructure/companion/adapters/RuntimeLlmPortAdapter.js';
import type {
  CompanionLlmMessage,
  CompanionLlmUsage,
} from '../../../src/domain/channels/companion/contracts/CompanionVigilanceContracts.js';
import { countTokens } from '../../../src/utils/tokenCounter.js';

/** Structural mirror of the real runtime response (`LlmResponse` plus tolerant extras). */
type FakeRuntimeResponse = {
  content: string | null;
  tokens?: {
    input?: number;
    output?: number;
    cacheRead?: number;
    cacheWrite?: number;
  };
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    prompt_tokens?: number;
    completion_tokens?: number;
  };
};

function makeRuntime(result: FakeRuntimeResponse | Error) {
  return {
    chat: async (): Promise<FakeRuntimeResponse> => {
      if (result instanceof Error) throw result;
      return result;
    },
  };
}

const MESSAGES: readonly CompanionLlmMessage[] = [
  { role: 'system', content: 'You are the Zavorth Companion vigilance plane.' },
  { role: 'user', content: 'Signal summary: new high-priority email arrived for the operator.' },
];

describe('RuntimeLlmPortAdapter usage stamping', () => {
  test('maps real runtime usage (tokens.input/output) verbatim and notifies onUsage', async () => {
    const received: CompanionLlmUsage[] = [];
    const adapter = new RuntimeLlmPortAdapter(
      makeRuntime({ content: 'ok', tokens: { input: 10, output: 5 } }),
      { onUsage: (usage) => received.push(usage) },
    );

    const result = await adapter.chat(MESSAGES);

    expect(result.content).toBe('ok');
    expect(result.usage).toEqual({ promptTokens: 10, completionTokens: 5 });
    expect(received).toEqual([{ promptTokens: 10, completionTokens: 5 }]);
  });

  test('real runtime cache counters stay out of the two-sided usage but travel separately', async () => {
    const adapter = new RuntimeLlmPortAdapter(
      makeRuntime({ content: 'ok', tokens: { input: 10, output: 5, cacheRead: 3, cacheWrite: 0 } }),
    );

    const result = await adapter.chat(MESSAGES);

    expect(result.usage?.promptTokens).toBe(10);
    expect(result.usage?.completionTokens).toBe(5);
    expect(result.usage?.cacheReadTokens).toBe(3);
    // A zero cache counter is a no-data placeholder, not a measurement.
    expect(result.usage?.cacheWriteTokens).toBeUndefined();
  });

  test('estimates both sides via countTokens when the runtime reports no usage', async () => {
    const adapter = new RuntimeLlmPortAdapter(makeRuntime({ content: 'ok' }));

    const result = await adapter.chat(MESSAGES);

    const expectedPrompt = MESSAGES.reduce((sum, message) => sum + countTokens(message.content), 0);
    const expectedCompletion = countTokens('ok');
    expect(result.usage?.promptTokens).toBe(expectedPrompt);
    expect(result.usage?.completionTokens).toBe(expectedCompletion);
    expect(result.usage?.promptTokens).toBeGreaterThan(0);
    expect(result.usage?.completionTokens).toBeGreaterThan(0);
  });

  test('estimation fills only the blank side; reported numbers are never replaced', async () => {
    const adapter = new RuntimeLlmPortAdapter(makeRuntime({ content: 'ok', tokens: { input: 42 } }));

    const result = await adapter.chat(MESSAGES);

    expect(result.usage?.promptTokens).toBe(42);
    expect(result.usage?.completionTokens).toBe(countTokens('ok'));
  });

  test('onUsage throwing is contained: one loud error log, chat still resolves', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const adapter = new RuntimeLlmPortAdapter(
        makeRuntime({ content: 'ok', tokens: { input: 10, output: 5 } }),
        {
          onUsage: () => {
            throw new Error('ledger exploded');
          },
        },
      );

      const result = await adapter.chat(MESSAGES);

      expect(result.content).toBe('ok');
      expect(result.usage).toEqual({ promptTokens: 10, completionTokens: 5 });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(String(errorSpy.mock.calls[0]?.[0])).toContain('onUsage observer failed');
      expect(JSON.stringify(errorSpy.mock.calls[0]?.[1])).toContain('ledger exploded');
    } finally {
      errorSpy.mockRestore();
    }
  });

  test('maps tolerant alternate usage spellings to the companion contract', async () => {
    const snakeCaseAdapter = new RuntimeLlmPortAdapter(
      makeRuntime({ content: 'ok', usage: { prompt_tokens: 11, completion_tokens: 6 } }),
    );
    expect((await snakeCaseAdapter.chat(MESSAGES)).usage).toEqual({
      promptTokens: 11,
      completionTokens: 6,
    });

    const camelCaseAdapter = new RuntimeLlmPortAdapter(
      makeRuntime({ content: 'ok', usage: { inputTokens: 12, outputTokens: 7 } }),
    );
    expect((await camelCaseAdapter.chat(MESSAGES)).usage).toEqual({
      promptTokens: 12,
      completionTokens: 7,
    });

    const contractNamedAdapter = new RuntimeLlmPortAdapter(
      makeRuntime({ content: 'ok', usage: { promptTokens: 13, completionTokens: 8 } }),
    );
    expect((await contractNamedAdapter.chat(MESSAGES)).usage).toEqual({
      promptTokens: 13,
      completionTokens: 8,
    });

    const totalAdapter = new RuntimeLlmPortAdapter(
      makeRuntime({ content: 'ok', usage: { completionTokens: 4, totalTokens: 14 } }),
    );
    expect((await totalAdapter.chat(MESSAGES)).usage).toEqual({ promptTokens: 10, completionTokens: 4 });
  });

  test('runtime failure propagates and stamps no usage', async () => {
    const received: CompanionLlmUsage[] = [];
    const adapter = new RuntimeLlmPortAdapter(makeRuntime(new Error('provider down')), {
      onUsage: (usage) => received.push(usage),
    });

    await expect(adapter.chat(MESSAGES)).rejects.toThrow('provider down');
    expect(received).toEqual([]);
  });

  test('backward compatible: consumers destructuring { content } keep working without options', async () => {
    const adapter = new RuntimeLlmPortAdapter(
      makeRuntime({ content: 'ok', tokens: { input: 10, output: 5 } }),
    );

    const { content } = await adapter.chat(MESSAGES);

    expect(content).toBe('ok');
  });
});
