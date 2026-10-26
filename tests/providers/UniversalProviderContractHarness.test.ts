import { UniversalProviderContractHarness } from '../../src/domain/providers/infrastructure/harness/UniversalProviderContractHarness.js';
import type { ILlmProvider } from '../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

describe('UniversalProviderContractHarness', () => {
  it('passes all checks for a fully conforming provider', async () => {
    const mockProvider: ILlmProvider = {
      name: 'conforming-provider',
      chat: async (messages, tools, options) => {
        if (options?.signal?.aborted) {
          throw new Error('Operation aborted');
        }
        if (options?.modelName?.includes('invalid')) {
          throw new Error('Model not found: ' + options.modelName);
        }
        if (tools && tools.length > 0) {
          return {
            content: null,
            toolCalls: [{ id: 'call_1', name: tools[0].name, arguments: '{"location":"Tokyo"}' }],
            finishReason: 'tool_calls',
          };
        }
        return {
          content: 'PONG',
          finishReason: 'stop',
        };
      },
      streamChat: async function* (messages, tools, options) {
        if (options?.signal?.aborted) {
          throw new Error('Operation aborted');
        }
        yield { type: 'start', accumulated: '', done: false };
        yield { type: 'delta', delta: '1 2 3', accumulated: '1 2 3', chunkIndex: 1, done: false };
        yield {
          type: 'done',
          accumulated: '1 2 3',
          done: true,
          response: { content: '1 2 3', toolCalls: [] },
        };
      },
    };

    const harness = new UniversalProviderContractHarness();
    const report = await harness.execute({
      providerId: 'mock-conforming',
      provider: mockProvider,
      modelId: 'conforming-v1',
      skipCatalogProbe: true,
    });

    expect(report.contractVersion).toBe('zavorth-provider-contract-harness/1');
    expect(report.allPassed).toBe(true);
    expect(report.failedCount).toBe(0);
    expect(report.passedCount).toBeGreaterThanOrEqual(5);
  });

  it('detects and reports failure when provider fails streaming or cancellation', async () => {
    const nonConformingProvider: ILlmProvider = {
      name: 'broken-provider',
      chat: async () => ({ content: 'ok' }), // ignores cancellation signal!
      streamChat: async function* () {
        // yields nothing
      },
    };

    const harness = new UniversalProviderContractHarness();
    const report = await harness.execute({
      providerId: 'mock-broken',
      provider: nonConformingProvider,
      skipCatalogProbe: true,
    });

    expect(report.allPassed).toBe(false);
    expect(report.failedCount).toBeGreaterThan(0);
    expect(report.checks.some((c) => c.id === 'stream_chat' && !c.passed)).toBe(true);
    expect(report.checks.some((c) => c.id === 'cancellation_signal' && !c.passed)).toBe(true);
  });
});
