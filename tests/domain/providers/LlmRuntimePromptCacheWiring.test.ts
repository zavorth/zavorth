import { ProviderFactory } from '../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import { LlmRuntimeService } from '../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { ProviderPluginSeam } from '../../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import { UniversalPromptCacheOptimizerService } from '../../../src/domain/providers/application/services/UniversalPromptCacheOptimizerService.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  ToolDefinition,
} from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const baseResponse: LlmResponse = {
  content: 'ok',
  toolCalls: [],
  finishReason: 'stop',
};

const sampleTools: ToolDefinition[] = [
  {
    name: 'zulu_tool',
    description: 'Last alphabetically on purpose',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Target path' },
      },
      required: ['path'],
    },
  },
  {
    name: 'alpha_tool',
    description: 'First alphabetically on purpose',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Target path' },
      },
      required: ['path'],
    },
  },
];

const promptWithSystem: ChatMessage[] = [
  { role: 'system', content: 'You are a cache wiring probe.' },
  { role: 'user', content: 'hello' },
];

function plainClient(reply: string): ILlmProvider {
  return {
    name: 'acme-client',
    chat: jest.fn().mockResolvedValue({ ...baseResponse, content: reply }),
  };
}

/**
 * H7 wiring proof: the UniversalPromptCacheOptimizerService runs on the LLM
 * runtime hot path BEFORE the provider adapter call. The strategy is chosen
 * through the providers registry (plugin-declared structured capabilities +
 * protocol) and a factory mock captures what the adapter actually receives —
 * no hardcoded vendor calls anywhere.
 */
describe('LlmRuntimeService prompt cache optimizer wiring', () => {
  const envBackup = { ...process.env };

  afterEach(() => {
    ProviderPluginSeam.resetForTests();
    jest.restoreAllMocks();
    process.env = { ...envBackup };
  });

  it('annotates the prompt for a registry provider that reports real structured cache support', async () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-cache',
        label: 'Acme Cache',
        protocol: 'claude_native',
        baseUrl: 'https://api.acme.test/v1',
        credentialEnv: null,
        defaultModel: 'acme/model-1',
        capabilities: { promptCaching: true },
      },
      createProvider: () => plainClient('cache answer'),
    });

    const optimizer = new UniversalPromptCacheOptimizerService();
    const optimizeSpy = jest.spyOn(optimizer, 'optimize');

    const providerMock = plainClient('cache answer');
    const chatSpy = asPartial<jest.Mock>(providerMock.chat);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(providerMock));

    const engine = new LlmRuntimeService('acme-cache', { promptCacheOptimizer: optimizer });
    const result = await engine.chatDetailed(promptWithSystem, sampleTools, {
      providerName: 'acme-cache',
    });

    // The optimizer was consulted on the hot path with structured data from
    // the providers registry: protocol + capability, never a vendor name.
    expect(optimizeSpy).toHaveBeenCalledTimes(1);
    const [partition, context] = optimizeSpy.mock.calls[0];
    expect(partition.tierA_systemInstruction).toBe('You are a cache wiring probe.');
    expect(partition.tierB_canonicalTools).toEqual(sampleTools);
    expect(asPartial<{ provider?: string }>(context).provider).toBe('acme-cache');
    expect(asPartial<{ protocol?: string }>(context).protocol).toBe('claude_native');
    expect(asPartial<{ supportsPromptCache?: boolean }>(context).supportsPromptCache).toBe(true);

    // The optimizer ran strictly BEFORE the adapter call.
    expect(optimizeSpy.mock.invocationCallOrder[0]).toBeLessThan(chatSpy.mock.invocationCallOrder[0]);

    // The adapter received the annotated, strategy-optimized prompt.
    const [sentMessages, sentTools] = chatSpy.mock.calls[0];
    expect(asPartial<ChatMessage[]>(sentMessages)[0]).toEqual({
      role: 'system',
      content: 'You are a cache wiring probe.',
      cacheBreakpoint: true,
    });
    expect(asPartial<ToolDefinition[]>(sentTools).map((tool) => tool.name)).toEqual([
      'alpha_tool',
      'zulu_tool',
    ]);

    // Evidence of the applied strategy rides the result metadata.
    expect(result.metadata?.promptCache).toEqual(
      expect.objectContaining({
        strategy: 'ephemeral-breakpoint',
        cacheControlPoints: expect.any(Number),
        estimatedSavingsUsd: expect.any(Number),
      }),
    );
  });

  it('passes the prompt through verbatim when the registry provider reports no cache support', async () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-plain',
        label: 'Acme Plain',
        protocol: 'gemini_native',
        baseUrl: 'https://api.acme.test/v1',
        credentialEnv: null,
        defaultModel: 'acme/model-2',
      },
      createProvider: () => plainClient('plain answer'),
    });

    const optimizer = new UniversalPromptCacheOptimizerService();
    const optimizeSpy = jest.spyOn(optimizer, 'optimize');

    const providerMock = plainClient('plain answer');
    const chatSpy = asPartial<jest.Mock>(providerMock.chat);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(providerMock));

    const engine = new LlmRuntimeService('acme-plain', { promptCacheOptimizer: optimizer });
    const result = await engine.chatDetailed(promptWithSystem, sampleTools, {
      providerName: 'acme-plain',
    });

    // The optimizer was still consulted (hot path), but the structured
    // capability report says no cache support and the protocol is not in the
    // strategy registry: strict pass-through.
    expect(optimizeSpy).toHaveBeenCalledTimes(1);
    const context = optimizeSpy.mock.calls[0][1];
    expect(asPartial<{ protocol?: string }>(context).protocol).toBe('gemini_native');
    expect(asPartial<{ supportsPromptCache?: boolean }>(context).supportsPromptCache).toBe(false);

    // The adapter received the original prompt untouched: no annotation,
    // no tool reordering.
    const [sentMessages, sentTools] = chatSpy.mock.calls[0];
    expect(sentMessages).toEqual(promptWithSystem);
    expect(sentTools).toEqual(sampleTools);

    // No prompt-cache metadata: nothing was claimed that did not happen.
    expect(result.metadata?.promptCache).toBeUndefined();
  });

  it('wires the universal optimizer by default (no explicit dependency required)', async () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'acme-default-wiring',
        label: 'Acme Default Wiring',
        protocol: 'openai_compatible',
        baseUrl: 'https://api.acme.test/v1',
        credentialEnv: null,
        defaultModel: 'acme/model-3',
      },
      createProvider: () => plainClient('default answer'),
    });

    const providerMock = plainClient('default answer');
    const chatSpy = asPartial<jest.Mock>(providerMock.chat);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(providerMock));

    // No deps: the runtime must construct the universal optimizer itself.
    const engine = new LlmRuntimeService('acme-default-wiring');
    const result = await engine.chatDetailed(promptWithSystem, undefined, {
      providerName: 'acme-default-wiring',
    });

    expect(result.response.content).toBe('default answer');
    // openai_compatible protocol without a real cache-support report is a
    // pass-through: the prompt stays untouched.
    expect(chatSpy.mock.calls[0][0]).toEqual(promptWithSystem);
    expect(result.metadata?.promptCache).toBeUndefined();
  });
});
