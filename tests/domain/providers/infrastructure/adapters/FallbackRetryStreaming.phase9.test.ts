import { ProviderFactory } from '../../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import { RuntimeFailurePolicy } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeFailurePolicy.js';
import { failureReasonFromCanonical } from '../../../../../src/domain/execution/agents/ModelFallbackChain.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import { ProviderHotPathCircuitBreaker } from '../../../../../src/domain/providers/infrastructure/llm/ProviderHotPathCircuitBreaker.js';
import { classifyRuntimeFailure } from '../../../../../src/contracts/runtime/model/RuntimeFailureClassifier.js';
import { config } from '../../../../../src/shared/config/index.js';
import { defaultLlmRuntimeTelemetryService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeTelemetryService.js';
import type { ChatMessage, LlmResponse } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const messages: ChatMessage[] = [{ role: 'user', content: 'hello' }];
const baseResponse: LlmResponse = { content: 'ok', toolCalls: [], finishReason: 'stop' };
const policy = new RuntimeFailurePolicy();
const context = { providerId: 'openrouter', modelId: 'm', protocol: 'openai_compatible' as const };

function httpError(status: number): Error {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

describe('RuntimeFailurePolicy bounded backoff (Phase 9)', () => {
  it('grows exponentially and stays under the hard ceiling', () => {
    const failure = policy.classify(httpError(500), context);
    const delays = [1, 2, 3, 4, 5, 6].map((attempt) => policy.retryDelayMs(failure, attempt));
    expect(delays[0]).toBe(250);
    expect(delays[1]).toBe(500);
    expect(delays[2]).toBe(1000);
    expect(delays[3]).toBe(2000);
    expect(delays[4]).toBe(4000);
    expect(delays[5]).toBe(8000);
    for (const delay of delays) {
      expect(delay).toBeLessThanOrEqual(8000);
    }
  });

  it('honors Retry-After first and caps it at the ceiling', () => {
    const capped = policy.classify(
      Object.assign(httpError(429), { retryAfterMs: 2500 }),
      context,
    );
    expect(policy.retryDelayMs(capped, 1)).toBe(2500);

    const huge = policy.classify(
      Object.assign(httpError(429), { retryAfterMs: 60_000 }),
      context,
    );
    expect(policy.retryDelayMs(huge, 1)).toBe(8000);
  });

  it('never waits for non-retryable failures', () => {
    const auth = policy.classify(httpError(401), context);
    expect(policy.retryDelayMs(auth, 3)).toBe(0);
    const schema = policy.classify(new Error('HTTP 400: schema invalid'), context);
    expect(policy.retryDelayMs(schema, 3)).toBe(0);
    const aborted = policy.classify(Object.assign(new Error('aborted'), { name: 'AbortError' }), context);
    expect(policy.retryDelayMs(aborted, 1)).toBe(0);
  });
});

describe('Circuit breaker per provider route (Phase 9)', () => {
  afterEach(() => {
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
  });

  it('opens per provider: a route in cooldown does not block another provider', async () => {
    const breaker = ProviderHotPathCircuitBreaker.getInstance();
    for (let i = 0; i < 3; i += 1) {
      await breaker.recordFailure('openrouter', new Error('boom'));
    }
    expect(breaker.canAttempt('openrouter')).toBe(false);
    expect(breaker.canAttempt('openai')).toBe(true);
  });
});

describe('Fallback without credential/model cross-contamination (Phase 9)', () => {
  const envBackup = { ...process.env };
  let savedOpenRouterModel = '';
  let savedOpenAiModel = '';

  beforeEach(() => {
    savedOpenRouterModel = config.openRouterModel;
    savedOpenAiModel = config.openaiModel;
    (asPartial(config)).openRouterModel = 'openrouter-pinned-model';
    (asPartial(config)).openaiModel = 'openai-default-model';
    process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER = 'openai';
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
  });

  afterEach(() => {
    (asPartial(config)).openRouterModel = savedOpenRouterModel;
    (asPartial(config)).openaiModel = savedOpenAiModel;
    jest.restoreAllMocks();
    process.env = { ...envBackup };
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
  });

  it('fallback provider keeps its own credential ref and default model (no cross-wiring)', async () => {
    const primaryChat = jest.fn().mockRejectedValue(Object.assign(new Error('HTTP 503: overloaded'), { status: 503 }));
    const fallbackChat = jest.fn().mockResolvedValue(baseResponse);
    jest.spyOn(ProviderFactory, 'create').mockImplementation((input: string) => {
      if (input === 'openrouter') return asPartial({ chat: primaryChat });
      return asPartial({ chat: fallbackChat });
    });
    const resolver = new RuntimeRouteResolver({
      preferredProviderName: () => 'openrouter',
      normalizeProviderName: (name) => name.toLowerCase().trim(),
      resolveRuntimeTarget: (providerId) => ({
        providerName: providerId,
        runtimeSupported: true,
        adapterKind: 'openai_compatible',
        baseUrl: `https://api.${providerId}.test/v1`,
        modelName: `${providerId}-default-model`,
        apiKey: `secret-${providerId}-value`,
      }),
      resolveDefaultModel: (providerId) => `${providerId}-default-model`,
      resolveSelection: () => ({ providerId: 'openrouter', modelId: null }),
      lookupModelDefinition: () => null,
      lookupRegisteredProvider: (providerId) => ({
        id: providerId,
        name: providerId,
        category: 'cloud',
        envKey: `${providerId.toUpperCase()}_API_KEY`,
        protocol: 'openai_compatible',
        runtimeSupported: true,
        custom: false,
        apiKeyEnv: `${providerId.toUpperCase()}_API_KEY`,
        baseUrl: `https://api.${providerId}.test/v1`,
      }),
    });
    const runtime = new LlmRuntimeService('openrouter', { routeResolver: resolver });
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, { providerName: 'openrouter', modelName: 'openrouter-pinned-model' });

    expect(result.providerName).toBe('openai');
    expect(result.modelName).toBe('openai-default-model');
    expect(result.route.providerName).toBe('openai');
    expect(result.route.attempts).toEqual([
      expect.objectContaining({ providerName: 'openrouter', modelName: 'openrouter-pinned-model', status: 'failed' }),
      expect.objectContaining({ providerName: 'openai', modelName: 'openai-default-model', status: 'succeeded' }),
    ]);
    const serializedFallbackCall = JSON.stringify(fallbackChat.mock.calls[0]);
    expect(serializedFallbackCall).not.toContain('openrouter-pinned-model');
    expect(serializedFallbackCall).not.toContain('secret-openrouter-value');
    expect(fallbackChat).toHaveBeenCalledWith(messages, undefined, { modelName: 'openai-default-model' });
  });
});

describe('Canonical streaming matrix (Phase 9)', () => {
  const streamingEnv = { ...process.env };
  // The catalog default is resolved from config/env. A fresh CI checkout has
  // neither, so pin the provider default instead of depending on the host.
  const savedOpenRouterModel = config.openRouterModel;

  beforeEach(() => {
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
    (asPartial(config)).openRouterModel = 'openrouter-test-model';
    process.env.LLM_PROVIDER = 'openrouter';
    process.env.OPENROUTER_API_KEY = 'test-key-1234567890';
  });

  afterEach(() => {
    (asPartial(config)).openRouterModel = savedOpenRouterModel;
    process.env = { ...streamingEnv };
    jest.restoreAllMocks();
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
  });

  it('native stream: provider deltas flow through the canonical stream events', async () => {
    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({
      streamChat: async function* () {
        yield { type: 'start', accumulated: '' };
        yield { type: 'delta', delta: 'Olá ', accumulated: 'Olá ', chunkIndex: 1 };
        yield {
          type: 'done',
          done: true,
          response: { content: 'Olá mundo', toolCalls: [], finishReason: 'stop' },
        };
      },
    }));

    const events: Array<{ type: string; delta?: string }> = [];
    for await (const event of runtime.streamChat(messages, undefined, {
      messages,
      stream: true,
      metadata: { requestId: 'r1', surface: 'test' },
      contractVersion: 'normalized-model-request/v1' as const,
    } as never)) {
      events.push(event);
    }
    expect(events.map((event) => event.type)).toEqual(['start', 'delta', 'done']);
    expect(events[1]!.delta).toBe('Olá ');
  });

  it('adapted stream: a chat-only provider projects into a single terminal event', async () => {
    const chat = jest.fn().mockResolvedValue({ content: 'non-streaming answer', toolCalls: [], finishReason: 'stop' });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const events: Array<{ type: string; delta?: string; response?: { content: string | null } }> = [];
    for await (const event of runtime.streamChat(messages, undefined, {
      messages,
      stream: true,
      metadata: { requestId: 'r2', surface: 'test' },
      contractVersion: 'normalized-model-request/v1' as const,
    } as never)) {
      events.push(event);
    }
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('done');
    expect(events[0]!.response?.content).toBe('non-streaming answer');
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it('stream without support: stream off keeps the call on the plain chat path', async () => {
    const chat = jest.fn().mockResolvedValue(baseResponse);
    const streamChat = jest.fn();
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat, streamChat }));
    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    await runtime.chatDetailed(messages, undefined, { providerName: 'openrouter', stream: { mode: 'off' } });
    expect(chat).toHaveBeenCalled();
    expect(streamChat).not.toHaveBeenCalled();
  });

  it('emulated tool call in the final stream event normalizes to the shared shape', async () => {
    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({
      streamChat: async function* () {
        yield { type: 'start', accumulated: '' };
        yield {
          type: 'done',
          done: true,
          response: {
            content: 'checking',
            toolCalls: [{ id: 'e1', name: 'read_file', arguments: { path: 'a.txt' } }],
            finishReason: 'tool_calls',
            metadata: { emulatedToolCalling: true },
          },
        };
      },
    }));

    const events: Array<{ type: string; response?: { toolCalls: Array<{ name: string }>; metadata: { toolCallOrigin: string } } }> = [];
    for await (const event of runtime.streamChat(messages, undefined, {
      messages,
      stream: true,
      metadata: { requestId: 'r3', surface: 'test' },
      contractVersion: 'normalized-model-request/v1' as const,
    } as never)) {
      events.push(event);
    }
    const done = events[events.length - 1]!;
    expect(done.response?.metadata.toolCallOrigin).toBe('emulated');
    expect(done.response?.toolCalls[0]!.name).toBe('read_file');
  });

  it('abort during a stream surfaces the AbortError and never falls back', async () => {
    const controller = new AbortController();
    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    jest.spyOn(ProviderFactory, 'create').mockImplementation(((input: string) => {
      if (input === 'openrouter') {
        return asPartial({
          streamChat: async function* () {
            yield { type: 'start', accumulated: '' };
            controller.abort();
            throw Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
          },
        });
      }
      throw new Error(`unexpected provider ${input}`);
    }) as never);

    await expect((async () => {
      for await (const event of runtime.streamChat(messages, undefined, {
        messages,
        stream: true,
        signal: controller.signal,
        metadata: { requestId: 'r4', surface: 'test' },
        contractVersion: 'normalized-model-request/v1' as const,
      } as never)) {
        void event;
      }
    })()).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('ModelFallbackChain canonical mapping (Phase 9)', () => {
  it('maps canonical failure classes onto chain cooldown reasons', () => {
    expect(failureReasonFromCanonical(classifyRuntimeFailure({
      error: httpError(429), providerId: 'p', modelId: null, protocol: 'custom',
    }).failureClass)).toBe('rate_limit');
    expect(failureReasonFromCanonical(classifyRuntimeFailure({
      error: httpError(401), providerId: 'p', modelId: null, protocol: 'custom',
    }).failureClass)).toBe('auth_error');
    expect(failureReasonFromCanonical(classifyRuntimeFailure({
      error: new Error('ETIMEDOUT'), providerId: 'p', modelId: null, protocol: 'custom',
    }).failureClass)).toBe('timeout');
    expect(failureReasonFromCanonical(classifyRuntimeFailure({
      error: httpError(503), providerId: 'p', modelId: null, protocol: 'custom',
    }).failureClass)).toBe('server_error');
    expect(failureReasonFromCanonical('unknown')).toBe('unknown');
  });
});


