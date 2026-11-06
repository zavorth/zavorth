import { ProviderFactory, type ProviderFactoryRuntimeTarget } from '../../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import type { ChatMessage, ILlmProvider, LlmResponse } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { EmulatedToolCallingProviderDecorator } from '../../../../../src/domain/providers/infrastructure/adapters/EmulatedToolCallingProviderDecorator.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver, type RuntimeRouteResolverDeps } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import { ModelToolCallingCapabilityTracker } from '../../../../../src/domain/providers/infrastructure/llm/ModelToolCallingCapabilityTracker.js';
import { DialectLearningService } from '../../../../../src/domain/providers/infrastructure/llm/emulation/DialectLearningService.js';
import { ProviderHotPathCircuitBreaker } from '../../../../../src/domain/providers/infrastructure/llm/ProviderHotPathCircuitBreaker.js';
import { defaultLlmRuntimeTelemetryService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeTelemetryService.js';
import { config } from '../../../../../src/shared/config/index.js';
import type { RegisteredProvider } from '../../../../../src/domain/providers/catalog/ProviderCatalogRegistry.js';
import { NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION, type NormalizedModelRequest } from '../../../../../src/contracts/runtime/model/NormalizedModelRequest.js';
import { type ToolDefinition } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const messages: ChatMessage[] = [{ role: 'user', content: 'hello' }];
const weatherTool: ToolDefinition = {
  name: 'get_weather',
  description: 'weather lookup',
  parameters: { type: 'object', properties: {} },
};

function canonicalRequest(overrides: Partial<NormalizedModelRequest> = {}): NormalizedModelRequest {
  return {
    messages,
    stream: false,
    metadata: { requestId: 'req-phase3', surface: 'test' },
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
    modelName: `${providerId}-default-model`,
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

/**
 * Route fakes. `resolveDefaultModel` mirrors the config default so the
 * tracker key the decorator records matches the route the runtime resolves.
 */
function fakeResolverDeps(preferredProviderName: string): RuntimeRouteResolverDeps {
  return {
    preferredProviderName: () => preferredProviderName,
    normalizeProviderName: (name) => name.toLowerCase().trim(),
    resolveRuntimeTarget: (providerId) => targetFor(providerId),
    resolveDefaultModel: (providerId) => `${providerId}-default-model`,
    resolveSelection: () => ({ providerId: preferredProviderName, modelId: null }),
    lookupModelDefinition: () => null,
    lookupRegisteredProvider: (providerId) => registeredFor(providerId),
  };
}

function buildService(preferredProviderName: string, depsOverride: Partial<RuntimeRouteResolverDeps> = {}): LlmRuntimeService {
  const resolver = new RuntimeRouteResolver({ ...fakeResolverDeps(preferredProviderName), ...depsOverride });
  return new LlmRuntimeService(preferredProviderName, {
    routeResolver: resolver,
    defaultAllowFallback: true,
  });
}

function mockChat(response: LlmResponse): jest.Mock {
  return jest.fn().mockResolvedValue(response);
}

describe('CanonicalModelRuntime tool calling (Phase 3 integration)', () => {
  const envBackup = { ...process.env };
  let savedOpenRouterModel = '';

  beforeEach(() => {
    savedOpenRouterModel = config.openRouterModel;
    (asPartial(config)).openRouterModel = 'openrouter-default-model';
    ModelToolCallingCapabilityTracker.resetForTests();
    DialectLearningService.resetForTests();
    delete process.env.ZAVORTH_TOOL_CALLING_MODE;
    delete process.env.ZAVORTH_CAPABILITY_STATE_FILE;
    ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    DialectLearningService.getInstance({ stateFilePath: null, learnedDir: null });
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
  });

  afterEach(() => {
    (asPartial(config)).openRouterModel = savedOpenRouterModel;
    jest.restoreAllMocks();
    process.env = { ...envBackup };
    ModelToolCallingCapabilityTracker.resetForTests();
    DialectLearningService.resetForTests();
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
  });

  it('passes a native tool call through validated, origin native', async () => {
    const chat = mockChat({
      content: null,
      finishReason: 'tool_calls',
      toolCalls: [{ id: 'c1', name: 'get_weather', arguments: { city: 'Lisbon' } }],
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    expect(result.response.metadata.toolCallOrigin).toBe('native');
    expect(result.response.toolCalls).toEqual([{ id: 'c1', name: 'get_weather', arguments: { city: 'Lisbon' } }]);
    expect(result.response.metadata.diagnostics?.toolCallValidation).toEqual(
      expect.objectContaining({ validCount: 1, repaired: false, rejected: [] }),
    );
  });

  it('extracts an emulated XML invocation through the real decorator and normalizes it like native', async () => {
    const inner: ILlmProvider = {
      name: 'openrouter',
      chat: async () => ({
        content: 'Let me check.\n<tool_call><name>get_weather</name><parameters>{"city":"Lisbon"}</parameters></tool_call>',
        toolCalls: [],
        finishReason: 'stop',
      }),
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(new EmulatedToolCallingProviderDecorator(inner)));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    expect(result.response.metadata.toolCallOrigin).toBe('emulated');
    expect(result.response.toolCalls).toHaveLength(1);
    expect(result.response.toolCalls[0]).toEqual(expect.objectContaining({ name: 'get_weather', arguments: { city: 'Lisbon' } }));
    expect(result.response.finishReason).toBe('tool_calls');
  });

  it('extracts an emulated JSON-block invocation through the real decorator', async () => {
    const inner: ILlmProvider = {
      name: 'openrouter',
      chat: async () => ({
        content: 'Checking.\n```json\n{"tool":"get_weather","parameters":{"city":"Porto"}}\n```',
        toolCalls: [],
        finishReason: 'stop',
      }),
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(new EmulatedToolCallingProviderDecorator(inner)));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    expect(result.response.metadata.toolCallOrigin).toBe('emulated');
    expect(result.response.toolCalls[0]).toEqual(expect.objectContaining({ name: 'get_weather', arguments: { city: 'Porto' } }));
  });

  it('repairs a broken JSON string argument at the validation boundary', async () => {
    const chat = mockChat({
      content: null,
      finishReason: 'tool_calls',
      toolCalls: [{ id: 'c1', name: 'get_weather', arguments: '{"city": "Lisbon"' } as unknown as { id: string; name: string; arguments: Record<string, unknown> }],
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    expect(result.response.metadata.repaired).toBe(true);
    expect(result.response.toolCalls[0]!.arguments).toEqual({ city: 'Lisbon' });
    expect(result.response.metadata.diagnostics?.toolCallValidation).toEqual(
      expect.objectContaining({ validCount: 1, repaired: true }),
    );
  });

  it('never fabricates a tool call from a textual answer', async () => {
    const chat = mockChat({ content: 'just an answer', finishReason: 'stop', toolCalls: [] });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    expect(result.response.toolCalls).toHaveLength(0);
    expect(result.response.metadata.toolCallOrigin).toBe('none');
    expect(result.response.content).toBe('just an answer');
  });

  it('rejects an unknown tool name instead of forwarding it', async () => {
    const chat = mockChat({
      content: null,
      finishReason: 'tool_calls',
      toolCalls: [{ id: 'x1', name: 'not_declared', arguments: {} }],
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    expect(result.response.toolCalls).toHaveLength(0);
    const diagnostics = result.response.metadata.diagnostics?.toolCallValidation as { rejected: Array<{ reason: string; name: string }> };
    expect(diagnostics.rejected).toEqual([{ index: 0, name: 'not_declared', reason: 'unknown_tool' }]);
  });

  it('rejects arguments that cannot become a plain object', async () => {
    const chat = mockChat({
      content: null,
      finishReason: 'tool_calls',
      toolCalls: [{ id: 'c1', name: 'get_weather', arguments: 'garbage not json' } as unknown as { id: string; name: string; arguments: Record<string, unknown> }],
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    expect(result.response.toolCalls).toHaveLength(0);
    const diagnostics = result.response.metadata.diagnostics?.toolCallValidation as { rejected: Array<{ reason: string }> };
    expect(diagnostics.rejected[0]!.reason).toBe('invalid_arguments');
  });

  it('validates several declared calls in the same turn', async () => {
    const secondTool: ToolDefinition = { name: 'read_file', description: 'r', parameters: { type: 'object', properties: {} } };
    const chat = mockChat({
      content: null,
      finishReason: 'tool_calls',
      toolCalls: [
        { id: 'c1', name: 'get_weather', arguments: { city: 'Lisbon' } },
        { id: 'c2', name: 'read_file', arguments: { path: 'a.txt' } },
      ],
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool, secondTool] }));
    expect(result.response.toolCalls).toHaveLength(2);
    expect(result.response.metadata.diagnostics?.toolCallValidation).toEqual(
      expect.objectContaining({ validCount: 2 }),
    );
  });

  it('forwards tool-call deltas during streaming and terminates with the validated normalized response', async () => {
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({
      streamChat: async function* () {
        yield { type: 'start', accumulated: '' };
        yield {
          type: 'tool_call_delta',
          toolCallDelta: { index: 0, id: 'c1', name: 'get_weather', argumentsDelta: '{"city"' },
        };
        yield {
          type: 'done',
          done: true,
          response: {
            content: null,
            finishReason: 'tool_calls',
            toolCalls: [{ id: 'c1', name: 'get_weather', arguments: { city: 'Lisbon' } }],
          },
        };
      },
    }));

    const events: Array<{ type: string; metadata?: Record<string, unknown>; response?: { toolCalls: Array<{ name: string }> } }> = [];
    for await (const event of runtime.streamChat(messages, undefined, canonicalRequest({ stream: true, tools: [weatherTool] }))) {
      events.push(event);
    }

    expect(events.map((event) => event.type)).toEqual(['start', 'tool_call_delta', 'done']);
    expect((events[1]!.metadata as { toolCallDelta?: { name: string } }).toolCallDelta?.name).toBe('get_weather');
    expect(events[2]!.response?.toolCalls[0]!.name).toBe('get_weather');
  });

  it('learns the emulated capability from observed behavior and serves it as route evidence', async () => {
    const inner: ILlmProvider = {
      name: 'openrouter',
      chat: async () => ({
        content: '<tool_call><name>get_weather</name><parameters>{"city":"Lisbon"}</parameters></tool_call>',
        toolCalls: [],
        finishReason: 'stop',
      }),
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(new EmulatedToolCallingProviderDecorator(inner)));
    const runtime = buildService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    // The tracker resolves a track only after the minimum sample count, so
    // the same emulated behavior must be observed repeatedly to learn it.
    await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));

    // The decorator's observations are now the route's evidence, shared by
    // canonical model identity across providers.
    const learnedRoute = runtime.resolveRoute({ providerName: 'openrouter', modelName: 'openrouter-default-model' });
    expect(learnedRoute.toolCalling).toBe('emulated');
    expect(learnedRoute.capabilities.tools).toBe(true);

    // A second canonical call surfaces the learned evidence with TTL metadata.
    const second = await runtime.chatDetailed(messages, undefined, canonicalRequest({ tools: [weatherTool] }));
    const evidence = (second.metadata as { capabilityEvidence: Array<{ capability: string; source: string; expiresAt?: string }> }).capabilityEvidence;
    const observedTools = evidence.find((entry) => entry.capability === 'tools');
    expect(observedTools?.source).toBe('observed');
    expect(observedTools?.expiresAt).toBeTruthy();
  });
});
