import { ProviderFactory, type ProviderFactoryRuntimeTarget } from '../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import type { ChatMessage, LlmResponse } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { config } from '../../../../src/shared/config/index.js';
import {
  CanonicalModelRuntimeFactory,
  createCanonicalModelRuntime,
} from '../../../../src/domain/providers/infrastructure/llm/CanonicalModelRuntimeFactory.js';
import { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver, type RuntimeRouteResolverDeps } from '../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import type { RegisteredProvider } from '../../../../src/domain/providers/catalog/ProviderCatalogRegistry.js';
import type { ModelDefinition } from '../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import { defaultLlmRuntimeTelemetryService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeTelemetryService.js';
import { ProviderHotPathCircuitBreaker } from '../../../../src/domain/providers/infrastructure/llm/ProviderHotPathCircuitBreaker.js';
import { resetFabricResilienceRuntimeForTests } from '../../../../src/domain/providers/infrastructure/fabric/FabricResilienceRuntime.js';
import { assertCanonicalModelRuntime, CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION } from '../../../../src/contracts/runtime/model/CanonicalModelRuntime.js';
import { NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION, type NormalizedModelRequest } from '../../../../src/contracts/runtime/model/NormalizedModelRequest.js';
import { RuntimeModelFailureError } from '../../../../src/contracts/runtime/model/RuntimeFailureTaxonomy.js';
import { tryParseRuntimeRouteReceipt } from '../../../../src/contracts/runtime/model/RuntimeContractSchemas.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const messages: ChatMessage[] = [{ role: 'user', content: 'hello' }];
const baseResponse: LlmResponse = { content: 'ok', toolCalls: [], finishReason: 'stop' };

function canonicalRequest(overrides: Partial<NormalizedModelRequest> = {}): NormalizedModelRequest {
  return {
    messages,
    stream: false,
    metadata: { requestId: 'req-1', surface: 'test' },
    contractVersion: NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION,
    ...overrides,
  };
}

function targetFor(providerId: string): ProviderFactoryRuntimeTarget {
  return {
    providerName: providerId,
    runtimeSupported: true,
    adapterKind: 'openai_compatible',
    baseUrl: `https://api.${providerId}.test/v1`,
    modelName: `${providerId}/default`,
    apiKey: `secret-${providerId}-value`,
  };
}

function registeredFor(providerId: string): RegisteredProvider {
  return {
    id: providerId,
    name: providerId,
    category: 'cloud',
    envKey: `${providerId.toUpperCase()}_API_KEY`,
    protocol: 'openai_compatible',
    runtimeSupported: true,
    custom: false,
    apiKeyEnv: `${providerId.toUpperCase()}_API_KEY`,
    baseUrl: `https://api.${providerId}.test/v1`,
  };
}

function fakeResolverDeps(preferredProviderName: string): RuntimeRouteResolverDeps {
  const model: ModelDefinition = {
    id: 'm',
    name: 'M',
    providerId: preferredProviderName,
    providerName: preferredProviderName,
  };
  return {
    preferredProviderName: () => preferredProviderName,
    normalizeProviderName: (name) => name.toLowerCase().trim(),
    resolveRuntimeTarget: (providerId) => targetFor(providerId),
    resolveDefaultModel: (providerId) => `${providerId}/default`,
    resolveSelection: () => ({ providerId: preferredProviderName, modelId: null }),
    lookupModelDefinition: () => model,
    lookupRegisteredProvider: (providerId) => registeredFor(providerId),
    observedToolCalling: () => 'unknown',
  };
}

function buildService(preferredProviderName: string, deps: Partial<RuntimeRouteResolverDeps> = {}): LlmRuntimeService {
  const resolver = new RuntimeRouteResolver({ ...fakeResolverDeps(preferredProviderName), ...deps });
  return new LlmRuntimeService(preferredProviderName, {
    routeResolver: resolver,
    defaultAllowFallback: true,
  });
}

function mockProvider(name: string, chat: jest.Mock): void {
  jest.spyOn(ProviderFactory, 'create').mockImplementation((input: string) => {
    if (input === name) {
      return asPartial({ chat });
    }
    throw new Error(`unexpected provider ${input}`);
  });
}

describe('CanonicalModelRuntime (Phase 2 integration)', () => {
  const envBackup = { ...process.env };
  let savedOpenRouterModel = '';
  let savedOpenAiModel = '';

  beforeEach(() => {
    savedOpenRouterModel = config.openRouterModel;
    savedOpenAiModel = config.openaiModel;
    (asPartial(config)).openRouterModel = 'openrouter-default-model';
    (asPartial(config)).openaiModel = 'openai-default-model';
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
    // The execution loop now also records on the Fabric resilience breaker;
    // reset it alongside the hot-path breaker so transient-failure tests stay
    // isolated from each other.
    resetFabricResilienceRuntimeForTests();
    delete process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER;
    delete process.env.ZAVORTH_PROVIDER_FALLBACK_ORDER;
    delete process.env.ZAVORTH_SECONDARY_MODEL_ID;
  });

  afterEach(() => {
    (asPartial(config)).openRouterModel = savedOpenRouterModel;
    (asPartial(config)).openaiModel = savedOpenAiModel;
    jest.restoreAllMocks();
    process.env = { ...envBackup };
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
    resetFabricResilienceRuntimeForTests();
  });

  it('factory produces a runtime that satisfies the canonical contract', () => {
    const runtime = createCanonicalModelRuntime({
      preferredProviderName: 'openrouter',
      routeResolverDeps: fakeResolverDeps('openrouter'),
    });
    expect(() => assertCanonicalModelRuntime(runtime)).not.toThrow();
    expect(runtime.contractVersion).toBe(CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION);
    expect(new CanonicalModelRuntimeFactory().create({
      preferredProviderName: 'openrouter',
      routeResolverDeps: fakeResolverDeps('openrouter'),
    }).contractVersion).toBe(CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION);
  });

  it('runs a primary-provider tool-less call and returns a normalized response + resolved route + single receipt', async () => {
    const chat = jest.fn().mockResolvedValue(baseResponse);
    mockProvider('openrouter', chat);
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest());

    expect(result.response.contractVersion).toBe('normalized-model-response/v1');
    expect(result.response.content).toBe('ok');
    expect(result.response.metadata.toolCallOrigin).toBe('none');
    expect(result.route.providerId).toBe('openrouter');
    expect(result.route.credentialRef).toBe('env:OPENROUTER_API_KEY');
    expect(JSON.stringify(result.route)).not.toContain('secret-openrouter-value');

    const receipt = (result.metadata as { routeReceipt: unknown }).routeReceipt;
    expect(tryParseRuntimeRouteReceipt(receipt)).toBeTruthy();
    expect((receipt as { id: string }).id).toBe(result.route.routeReceiptId);
    expect((receipt as { attempts: Array<{ status: string }> }).attempts).toEqual([
      expect.objectContaining({ providerId: 'openrouter', status: 'succeeded' }),
    ]);
  });

  it('falls back to a secondary model on the primary provider for a transient failure', async () => {
    process.env.ZAVORTH_SECONDARY_MODEL_ID = 'gpt-secondary';
    const chat = jest.fn()
      .mockRejectedValueOnce(Object.assign(new Error('HTTP 503: overloaded'), { status: 503 }))
      .mockResolvedValueOnce({ ...baseResponse, content: 'secondary-answer' });
    mockProvider('openrouter', chat);
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest());
    expect(result.response.content).toBe('secondary-answer');
    expect(chat).toHaveBeenCalledTimes(2);
    expect(chat).toHaveBeenNthCalledWith(1, messages, undefined, { modelName: 'openrouter-default-model' });
    expect(chat).toHaveBeenNthCalledWith(2, messages, undefined, { modelName: 'gpt-secondary' });
  });

  it('uses an authorized provider fallback for a transient failure and records it in the receipt', async () => {
    process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER = 'openai';
    const primaryChat = jest.fn().mockRejectedValue(Object.assign(new Error('HTTP 500: boom'), { status: 500 }));
    const fallbackChat = jest.fn().mockResolvedValue({ ...baseResponse, content: 'from-openai' });
    jest.spyOn(ProviderFactory, 'create').mockImplementation((input: string) => {
      if (input === 'openrouter') return asPartial({ chat: primaryChat });
      if (input === 'openai') return asPartial({ chat: fallbackChat });
      throw new Error(`unexpected provider ${input}`);
    });
    const runtime = buildService('openrouter', {
      resolveSelection: () => ({ providerId: 'openrouter', modelId: null }),
    });
    jest.spyOn(runtime, 'isProviderAvailable').mockImplementation((n: string) => n === 'openrouter' || n === 'openai');

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest());
    expect(result.response.content).toBe('from-openai');
    expect(result.route.providerId).toBe('openai');
    const receipt = (result.metadata as { routeReceipt: { fallbackUsed: boolean; attempts: unknown[] } }).routeReceipt;
    expect(receipt.fallbackUsed).toBe(true);
    expect(receipt.attempts.length).toBe(2);
  });

  it('pins the primary hop (fallback prohibited) when defaultAllowFallback is false', async () => {
    process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER = 'openai';
    const primaryChat = jest.fn().mockRejectedValue(Object.assign(new Error('HTTP 500: boom'), { status: 500 }));
    const fallbackChat = jest.fn().mockResolvedValue(baseResponse);
    jest.spyOn(ProviderFactory, 'create').mockImplementation((input: string) => {
      if (input === 'openrouter') return asPartial({ chat: primaryChat });
      return asPartial({ chat: fallbackChat });
    });
    const runtime = new LlmRuntimeService('openrouter', {
      routeResolver: new RuntimeRouteResolver(fakeResolverDeps('openrouter')),
      defaultAllowFallback: false,
    });
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    await expect(runtime.chatDetailed(messages, undefined, canonicalRequest()))
      .rejects.toThrow(RuntimeModelFailureError);
    expect(fallbackChat).not.toHaveBeenCalled();
  });

  it('never silently switches provider after an authentication failure', async () => {
    process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER = 'openai';
    const primaryChat = jest.fn().mockRejectedValue(Object.assign(new Error('HTTP 401: invalid api key'), { status: 401 }));
    const fallbackChat = jest.fn().mockResolvedValue(baseResponse);
    jest.spyOn(ProviderFactory, 'create').mockImplementation((input: string) => {
      if (input === 'openrouter') return asPartial({ chat: primaryChat });
      return asPartial({ chat: fallbackChat });
    });
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    await expect(runtime.chatDetailed(messages, undefined, canonicalRequest()))
      .rejects.toMatchObject({ name: 'RuntimeModelFailureError' });
    let caught: unknown;
    try { await runtime.chatDetailed(messages, undefined, canonicalRequest()); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(RuntimeModelFailureError);
    expect((caught as { failure: { failureClass: string } }).failure.failureClass).toBe('authentication');
    expect(fallbackChat).not.toHaveBeenCalled();
  });

  it('classifies schema/invalid-request and timeout failures through the canonical path', async () => {
    const cases: Array<{ error: Error & { status?: number }; expected: string; message: string }> = [
      { error: Object.assign(new Error('HTTP 404: model not found'), { status: 404 }), expected: 'not_found', message: 'not found' },
      { error: Object.assign(new Error('HTTP 403: forbidden'), { status: 403 }), expected: 'authorization', message: 'forbidden' },
      { error: Object.assign(new Error('HTTP 500: server error'), { status: 500 }), expected: 'provider_unavailable', message: 'server error' },
    ];
    for (const testCase of cases) {
      const chat = jest.fn().mockRejectedValue(testCase.error);
      mockProvider('openrouter', chat);
      const runtime = new LlmRuntimeService('openrouter', {
        routeResolver: new RuntimeRouteResolver(fakeResolverDeps('openrouter')),
        defaultAllowFallback: false,
      });
      jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
      let caught: unknown;
      try { await runtime.chatDetailed(messages, undefined, canonicalRequest()); } catch (error) { caught = error; }
      expect(caught).toBeInstanceOf(RuntimeModelFailureError);
      expect((caught as { failure: { failureClass: string } }).failure.failureClass).toBe(testCase.expected);
    }
  });

  it('classifies a network timeout as network failure', async () => {
    const chat = jest.fn().mockRejectedValue(new Error('ETIMEDOUT after 30000ms'));
    mockProvider('openrouter', chat);
    const runtime = new LlmRuntimeService('openrouter', {
      routeResolver: new RuntimeRouteResolver(fakeResolverDeps('openrouter')),
      defaultAllowFallback: false,
    });
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    let caught: unknown;
    try { await runtime.chatDetailed(messages, undefined, canonicalRequest()); } catch (error) { caught = error; }
    expect((caught as { failure: { failureClass: string } }).failure.failureClass).toBe('network');
  });

  it('classifies a schema/invalid-request as invalid_request', async () => {
    const chat = jest.fn().mockRejectedValue(new Error('HTTP 400: invalid_request tool schema invalid'));
    mockProvider('openrouter', chat);
    const runtime = new LlmRuntimeService('openrouter', {
      routeResolver: new RuntimeRouteResolver(fakeResolverDeps('openrouter')),
      defaultAllowFallback: false,
    });
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    let caught: unknown;
    try { await runtime.chatDetailed(messages, undefined, canonicalRequest()); } catch (error) { caught = error; }
    expect((caught as { failure: { failureClass: string } }).failure.failureClass).toBe('invalid_request');
  });

  it('skips a provider whose hot-path circuit is open and advances the stack', async () => {
    process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER = 'openai';
    const circuit = ProviderHotPathCircuitBreaker.getInstance();
    for (let i = 0; i < 3; i += 1) {
      await circuit.recordFailure('openrouter', new Error('boom'));
    }
    expect(circuit.canAttempt('openrouter')).toBe(false);

    const fallbackChat = jest.fn().mockResolvedValue({ ...baseResponse, content: 'from-openai' });
    const primaryChat = jest.fn().mockResolvedValue(baseResponse);
    jest.spyOn(ProviderFactory, 'create').mockImplementation((input: string) => {
      if (input === 'openai') return asPartial({ chat: fallbackChat });
      return asPartial({ chat: primaryChat });
    });
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockImplementation((n: string) => n === 'openrouter' || n === 'openai');

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest());
    expect(result.route.providerId).toBe('openai');
    expect(primaryChat).not.toHaveBeenCalled();
    expect(fallbackChat).toHaveBeenCalled();
  });

  it('closes the circuit again after a recovery success', async () => {
    const circuit = ProviderHotPathCircuitBreaker.getInstance();
    for (let i = 0; i < 3; i += 1) {
      await circuit.recordFailure('openrouter', new Error('boom'));
    }
    expect(circuit.canAttempt('openrouter')).toBe(false);
    await circuit.recordSuccess('openrouter');
    expect(circuit.canAttempt('openrouter')).toBe(true);
  });

  it('streams a tool-less call as canonical stream events ending in a done with normalized response', async () => {
    const streamedResponse: LlmResponse = {
      content: 'hello streaming',
      toolCalls: [],
      finishReason: 'stop',
      metadata: { providerNativeTokenStreaming: true },
    };
    const runtime = buildService('openai');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({
      streamChat: async function* () {
        yield { type: 'start', accumulated: '' };
        yield { type: 'delta', delta: 'hello', accumulated: 'hello', chunkIndex: 1 };
        yield { type: 'delta', delta: ' streaming', accumulated: 'hello streaming', chunkIndex: 2 };
        yield { type: 'done', accumulated: 'hello streaming', response: streamedResponse, done: true };
      },
    }));

    const events: Array<{ type: string; delta?: string; done?: boolean; response?: { content: string | null } }> = [];
    for await (const event of runtime.streamChat!(messages, undefined, canonicalRequest({ stream: true }))) {
      events.push(event);
    }
    expect(events.map((event) => event.type)).toEqual(['start', 'delta', 'delta', 'done']);
    expect(events[3].response?.content).toBe('hello streaming');
    expect(events[3].done).toBe(true);
  });

  it('enforces responseFormat through the structured output boundary (repairs or fails, never silent)', async () => {
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({
      chat: jest.fn().mockResolvedValue({ content: '{"answer": 42,}', toolCalls: [], finishReason: 'stop' }),
    }));

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({
      responseFormat: { jsonSchema: { type: 'object', required: ['answer'] }, name: 'answer' },
    }));

    expect(result.response.metadata.repaired).toBe(true);
    expect(result.response.metadata.diagnostics).toEqual(
      expect.objectContaining({ structuredOutput: { schemaName: 'answer', repaired: true } }),
    );
  });

  it('fails a responseFormat call with a canonical malformed_response when repair cannot recover', async () => {
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({
      chat: jest.fn().mockResolvedValue({ content: 'this is not json at all', toolCalls: [], finishReason: 'stop' }),
    }));

    await expect(runtime.chatDetailed(messages, undefined, canonicalRequest({
      responseFormat: { jsonSchema: { type: 'object' }, name: 'answer' },
    }))).rejects.toMatchObject({ name: 'RuntimeModelFailureError', failure: { failureClass: 'malformed_response' } });
  });

  it('resolves a registered custom provider through the real factory and serves a call', async () => {
    const providerId = 'zavorth-canonical-e2e-custom';
    ProviderFactory.registerEphemeralCustomProvider({
      id: providerId,
      name: 'Canonical E2E Custom',
      baseUrl: 'http://127.0.0.1:4009/v1',
      apiKeyEnv: 'ZAVORTH_CANONICAL_E2E_CUSTOM_API_KEY',
      defaultModel: 'custom-model-1',
    });
    // Env model default keeps the resolution independent of the local dynamic
    // catalog cache (registerEphemeralCustomProvider is in-process only).
    process.env.ZAVORTH_CANONICAL_E2E_CUSTOM_MODEL = 'custom-model-1';
    process.env.ZAVORTH_CANONICAL_E2E_CUSTOM_API_KEY = 'custom-secret-abcdef123456';
    const chat = jest.fn().mockResolvedValue({ ...baseResponse, content: 'custom-ok' });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));

    // Real resolver collaborators (normalize + runtime target + registry) via the factory.
    const runtime = createCanonicalModelRuntime({ preferredProviderName: providerId });
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const route = runtime.resolveRoute();
    expect(route.providerId).toBe(providerId);
    expect(route.protocol).toBe('openai_compatible');
    expect(route.baseUrl).toBe('http://127.0.0.1:4009/v1');
    expect(route.credentialRef).toBe('env:ZAVORTH_CANONICAL_E2E_CUSTOM_API_KEY');
    expect(route.modelId).toBe('custom-model-1');
    expect(JSON.stringify(route)).not.toContain('custom-secret-abcdef123456');

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest());
    expect(result.response.content).toBe('custom-ok');
    expect(result.route.providerId).toBe(providerId);
  });

  it('re-reads the preferred provider on every resolution (late binding, no rebuild)', () => {
    let current = 'openrouter';
    const resolver = new RuntimeRouteResolver({
      ...fakeResolverDeps('openrouter'),
      preferredProviderName: () => current,
    });
    expect(resolver.resolve().providerId).toBe('openrouter');
    current = 'groq';
    expect(resolver.resolve().providerId).toBe('groq');
  });

  it('propagates temperature and maxTokens to the provider and records telemetry surface', async () => {
    const chat = jest.fn().mockResolvedValue(baseResponse);
    mockProvider('openrouter', chat);
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ maxTokens: 512, temperature: 0.2 }));
    expect(chat).toHaveBeenCalledWith(messages, undefined, {
      modelName: 'openrouter-default-model',
      maxTokens: 512,
      temperature: 0.2,
    });
    // Canonical route follows the model that actually executed.
    expect(result.route.modelId).toBe('openrouter-default-model');
    expect(result.modelName).toBe('openrouter-default-model');
    const snapshot = defaultLlmRuntimeTelemetryService.buildSnapshot();
    expect(snapshot.recentAttempts[0]).toEqual(expect.objectContaining({
      providerName: 'openrouter',
      surface: 'test',
      traceId: 'req-1',
    }));
  });
});
