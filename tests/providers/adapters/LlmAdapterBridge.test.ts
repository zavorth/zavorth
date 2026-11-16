import { describe, expect, it } from '@jest/globals';
import { LlmAdapterBridge } from '../../../src/domain/providers/infrastructure/adapters/LlmAdapterBridge.js';
import type {
  AdapterConfig,
  ProtocolAdapter,
  ProviderMetrics,
} from '../../../src/domain/providers/infrastructure/protocols/ProtocolAdapter.js';

function config(): AdapterConfig {
  return {
    providerId: 'test-provider',
    protocol: 'test',
    baseUrl: 'https://provider.invalid',
    apiKey: '',
    defaultModel: 'test-model',
  };
}

describe('LlmAdapterBridge', () => {
  it('normalizes invalid provider token counts before crossing the adapter boundary', async () => {
    const adapter: ProtocolAdapter = {
      protocolId: 'test',
      chat: async () => ({
        content: 'done',
        toolCalls: [],
        finishReason: 'stop',
        tokens: {
          input: -10,
          output: 2,
          reasoning: Number.NaN,
        },
      }),
      streamChat: async function* () {
        yield { type: 'done' };
      },
    };
    const bridge = new LlmAdapterBridge(adapter, { id: 'test', name: 'Test', config: config() });

    const result = await bridge.complete(
      [{ role: 'user', content: 'hello' }],
      { model: 'test-model' },
    );

    expect(result.usage).toEqual({
      promptTokens: 0,
      completionTokens: 2,
      totalTokens: 2,
      reasoningTokens: 0,
    });
  });

  it('reports a failed stream as an unsuccessful provider metric', async () => {
    const metrics: ProviderMetrics[] = [];
    const adapter: ProtocolAdapter = {
      protocolId: 'test',
      chat: async () => ({
        content: '',
        toolCalls: [],
        finishReason: 'stop',
      }),
      streamChat: async function* () {
        yield { type: 'delta', delta: 'partial' };
        throw new Error('stream failed');
      },
    };
    const bridge = new LlmAdapterBridge(adapter, {
      id: 'test',
      name: 'Test',
      config: config(),
      onMetrics: (metric) => metrics.push(metric),
    });

    await expect(async () => {
      for await (const chunk of bridge.streamComplete(
        [{ role: 'user', content: 'hello' }],
        { model: 'test-model' },
      )) {
        void chunk;
      }
    }).rejects.toThrow('stream failed');

    expect(metrics).toHaveLength(1);
    expect(metrics[0]?.success).toBe(false);
  });
});
