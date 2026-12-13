import { ProviderFactory } from '../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import { AdapterRegistry } from '../../../src/domain/providers/infrastructure/adapters/AdapterRegistry.js';
import type { LLMAdapter } from '../../../src/domain/providers/infrastructure/adapters/LLMAdapterContract.js';
import { AgentLLMRuntime } from '../../../src/domain/execution/infrastructure/agent/AgentLLMRuntime.js';
import type { LlmRuntimeService } from '../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const PROVIDER_ENV_KEYS = ['LLM_PROVIDER', 'ZAVORTH_PROVIDER', 'ZAVORTH_LLM_PROVIDER', 'ZAVORTH_MODEL_ID', 'ZAVORTH_MODEL'];

function configureCanonicalProvider(): void {
  process.env.LLM_PROVIDER = 'openrouter';
  process.env.OPENROUTER_API_KEY = 'test-key-1234567890';
}

function clearProviderSelection(): void {
  for (const key of PROVIDER_ENV_KEYS) {
    delete process.env[key];
  }
  delete process.env.OPENROUTER_API_KEY;
}

function legacyAdapter(content: string): LLMAdapter {
  return {
    id: 'openai',
    name: 'OpenAI',
    complete: jest.fn().mockResolvedValue({
      content,
      finishReason: 'stop',
      usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 },
      model: 'gpt-4o',
      provider: 'OpenAI',
      latencyMs: 3,
      costUsd: 0,
    }),
    streamComplete: async function* () {
      yield { deltaText: content };
    },
    listModels: async () => [],
    validateConfig: async () => ({ valid: true }),
  } as unknown as LLMAdapter;
}

describe('AgentLLMRuntime compatibility facade (Phase 5)', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    clearProviderSelection();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...envBackup };
  });

  it('delegates to the canonical runtime by default (no registry required)', async () => {
    const chat = jest.fn().mockResolvedValue({
      content: 'canonical default answer',
      toolCalls: [],
      finishReason: 'stop',
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    configureCanonicalProvider();

    const runtime = new AgentLLMRuntime();
    const result = await runtime.complete([{ role: 'user', content: 'hi' }], { model: 'gpt-4o' });

    expect(result).toEqual(expect.objectContaining({
      content: 'canonical default answer',
      provider: 'openrouter',
      finishReason: 'stop',
      model: 'gpt-4o',
    }));
    expect(typeof result.latencyMs).toBe('number');
    expect(result.usage).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
    expect(chat).toHaveBeenCalledWith([{ role: 'user', content: 'hi' }], undefined, { modelName: 'gpt-4o' });
    expect(runtime.getUsageMetrics()).toEqual(expect.objectContaining({
      canonicalCompleteCalls: 1,
      legacyAdapterCompleteCalls: 0,
    }));
  });

  it('preserves the facade contract: registry, message preparation and usage metrics', async () => {
    const chat = jest.fn().mockResolvedValue({ content: 'ok', toolCalls: [], finishReason: 'stop' });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    configureCanonicalProvider();

    const runtime = new AgentLLMRuntime();
    expect(runtime.getRegistry()).toBeTruthy();
    const prepared = runtime.prepareMessages([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'hi' },
    ]);
    expect(prepared.map((message) => message.role)).toEqual(['system', 'user']);

    await runtime.complete([{ role: 'user', content: 'hi' }], { model: 'gpt-4o' });
    const metrics = runtime.getUsageMetrics();
    expect(metrics.canonicalCompleteCalls).toBe(1);
    expect(metrics.lastLegacyAdapterCallAt).toBeNull();
  });

  it('keeps tool calls working through the canonical path with the adapter tool-call shape', async () => {
    const chat = jest.fn().mockResolvedValue({
      content: null,
      toolCalls: [{ id: 'c1', name: 'read_file', arguments: { path: 'a.txt' } }],
      finishReason: 'tool_calls',
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    configureCanonicalProvider();

    const runtime = new AgentLLMRuntime();
    const result = await runtime.complete([{ role: 'user', content: 'read a.txt' }], { model: 'gpt-4o' });

    expect(result.finishReason).toBe('tool_calls');
    expect(result.toolCalls).toEqual([{
      id: 'c1',
      type: 'function',
      function: { name: 'read_file', arguments: JSON.stringify({ path: 'a.txt' }) },
    }]);
  });

  it('streams canonical deltas and a terminal chunk with finish reason and usage', async () => {
    const runtime = new AgentLLMRuntime();
    const streamChat = async function* () {
      yield { type: 'start', accumulated: '' };
      yield { type: 'delta', delta: 'Olá ', accumulated: 'Olá ', chunkIndex: 1 };
      yield { type: 'delta', delta: 'mundo', accumulated: 'Olá mundo', chunkIndex: 2 };
      yield {
        type: 'done',
        done: true,
        response: { content: 'Olá mundo', toolCalls: [], finishReason: 'stop', tokens: { input: 7, output: 3 } },
      };
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({
      streamChat,
      chat: jest.fn(),
    }));
    configureCanonicalProvider();

    const chunks: Array<{ deltaText: string; finishReason?: string | null; usage?: { totalTokens: number } }> = [];
    for await (const chunk of runtime.streamComplete([{ role: 'user', content: 'hi' }], { model: 'gpt-4o' })) {
      chunks.push(chunk);
    }

    expect(chunks.map((chunk) => chunk.deltaText).join('')).toBe('Olá mundo');
    const terminal = chunks[chunks.length - 1]!;
    expect(terminal.finishReason).toBe('stop');
    expect(terminal.usage?.totalTokens).toBe(10);
    expect(runtime.getUsageMetrics()).toEqual(expect.objectContaining({
      canonicalStreamCalls: 1,
      legacyAdapterStreamCalls: 0,
    }));
  });

  it('gives a legacy injected-registry consumer equivalent behavior when the canonical path fails', async () => {
    clearProviderSelection();
    const adapter = legacyAdapter('adapter output');
    const registry = new AdapterRegistry();
    registry.register(adapter);

    const runtime = new AgentLLMRuntime({ registry });
    const result = await runtime.complete([{ role: 'user', content: 'hi' }], { model: 'gpt-4o' });

    expect(result.content).toBe('adapter output');
    expect(result.provider).toBe('OpenAI');
    const metrics = runtime.getUsageMetrics();
    expect(metrics.legacyAdapterCompleteCalls).toBe(1);
    expect(metrics.canonicalCompleteCalls).toBe(0);
    expect(metrics.lastLegacyAdapterCallAt).toBeTruthy();
  });

  it('never selects the old path silently when the canonical call succeeds', async () => {
    const chat = jest.fn().mockResolvedValue({ content: 'canonical wins', toolCalls: [], finishReason: 'stop' });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    configureCanonicalProvider();
    const adapter = legacyAdapter('adapter output');
    const registry = new AdapterRegistry();
    registry.register(adapter);

    const runtime = new AgentLLMRuntime({ registry });
    const result = await runtime.complete([{ role: 'user', content: 'hi' }], { model: 'gpt-4o' });

    expect(result.content).toBe('canonical wins');
    expect(adapter.complete).not.toHaveBeenCalled();
    expect(runtime.getUsageMetrics().legacyAdapterCompleteCalls).toBe(0);
  });

  it('rethrows the canonical failure instead of silently using adapters when no registry was injected', async () => {
    clearProviderSelection();
    const runtime = new AgentLLMRuntime();

    await expect(runtime.complete([{ role: 'user', content: 'hi' }], { model: 'gpt-4o' }))
      .rejects.toThrow(/No provider/i);
    expect(runtime.getUsageMetrics()).toEqual(expect.objectContaining({
      canonicalCompleteCalls: 0,
      legacyAdapterCompleteCalls: 0,
    }));
  });

  it('still honors an explicitly injected canonical runtime service', async () => {
    const chatDetailed = jest.fn().mockResolvedValue({
      providerName: 'injected',
      modelName: 'injected-model',
      response: { content: 'injected answer', toolCalls: [], finishReason: 'stop' },
      route: { providerName: 'injected', fallbackUsed: false },
      metadata: undefined,
    });
    const injected = { chatDetailed } as unknown as LlmRuntimeService;
    const runtime = new AgentLLMRuntime({ llmRuntimeService: injected });

    const result = await runtime.complete([{ role: 'user', content: 'hi' }], { model: 'm1' });

    expect(result.content).toBe('injected answer');
    expect(result.provider).toBe('injected');
    expect(chatDetailed).toHaveBeenCalledTimes(1);
  });
});
