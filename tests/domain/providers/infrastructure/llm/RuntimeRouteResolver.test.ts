import {
  RuntimeRouteResolver,
  type RuntimeRouteResolverDeps,
} from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import type { ProviderFactoryRuntimeTarget } from '../../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import type { ModelDefinition } from '../../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import type { RegisteredProvider } from '../../../../../src/domain/providers/catalog/ProviderCatalogRegistry.js';
import { tryParseResolvedModelRoute } from '../../../../../src/contracts/runtime/model/RuntimeContractSchemas.js';

function fakeTarget(overrides: Partial<ProviderFactoryRuntimeTarget> = {}): ProviderFactoryRuntimeTarget {
  return {
    providerName: 'openrouter',
    runtimeSupported: true,
    adapterKind: 'openai_compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey: 'sk-or-super-secret-value',
    modelName: 'openrouter/auto',
    ...overrides,
  };
}

function registeredProvider(overrides: Partial<RegisteredProvider> = {}): RegisteredProvider {
  return {
    id: 'openrouter',
    name: 'OpenRouter',
    category: 'aggregator',
    envKey: 'OPENROUTER_API_KEY',
    defaultModel: 'openrouter/auto',
    protocol: 'openai_compatible',
    runtimeSupported: true,
    custom: false,
    apiKeyEnv: 'OPENROUTER_API_KEY',
    baseUrl: 'https://openrouter.ai/api/v1',
    ...overrides,
  };
}

function modelDefinition(overrides: Partial<ModelDefinition> = {}): ModelDefinition {
  return {
    id: 'm',
    name: 'M',
    providerId: 'openrouter',
    providerName: 'OpenRouter',
    ...overrides,
  };
}

function buildResolver(overrides: Partial<RuntimeRouteResolverDeps> = {}): RuntimeRouteResolver {
  const deps: RuntimeRouteResolverDeps = {
    preferredProviderName: () => 'openrouter',
    normalizeProviderName: (name) => name.toLowerCase().trim(),
    resolveRuntimeTarget: () => fakeTarget(),
    resolveDefaultModel: () => 'openrouter/auto',
    resolveSelection: () => ({ providerId: 'openrouter', modelId: 'openrouter/auto' }),
    lookupModelDefinition: () => null,
    lookupRegisteredProvider: () => registeredProvider(),
    observedToolCalling: () => 'unknown',
    now: () => new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
  return new RuntimeRouteResolver(deps);
}

describe('RuntimeRouteResolver (Phase 2)', () => {
  it('resolves a primary route with protocol, normalized endpoint and credential ref', () => {
    const route = buildResolver().resolve({ providerName: 'openrouter', modelName: 'openrouter/claude' });
    expect(route.contractVersion).toBe('resolved-model-route/v1');
    expect(route.providerId).toBe('openrouter');
    expect(route.modelId).toBe('openrouter/claude');
    expect(route.protocol).toBe('openai_compatible');
    expect(route.baseUrl).toBe('https://openrouter.ai/api/v1');
    expect(route.credentialRef).toBe('env:OPENROUTER_API_KEY');
    expect(route.routeReceiptId).toMatch(/^route-receipt-/);
    expect(route.capabilities.chat).toBe(true);
  });

  it('normalizes trailing slashes on the endpoint', () => {
    const route = buildResolver({
      resolveRuntimeTarget: () => fakeTarget({ baseUrl: 'https://api.openai.com/v1///' }),
    }).resolve({ providerName: 'openai', modelName: 'gpt-4o' });
    expect(route.baseUrl).toBe('https://api.openai.com/v1');
  });

  it('never places the credential value in the route', () => {
    const route = buildResolver().resolve({ providerName: 'openrouter' });
    const serialized = JSON.stringify(route);
    expect(serialized).not.toContain('sk-or-super-secret-value');
    expect(route.credentialRef).toBe('env:OPENROUTER_API_KEY');
  });

  it('produces a schema-valid route (invalid states not representable)', () => {
    const route = buildResolver().resolve({ providerName: 'openrouter', modelName: 'x' });
    expect(tryParseResolvedModelRoute(route)).toEqual(route);
  });

  it('uses late-bound user selection when no provider is given', () => {
    const resolver = buildResolver({
      preferredProviderName: () => '',
      resolveSelection: () => ({ providerId: 'groq', modelId: 'llama-3.3-70b-versatile' }),
      resolveRuntimeTarget: () => fakeTarget({
        providerName: 'groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        modelName: 'llama-3.3-70b-versatile',
      }),
      resolveDefaultModel: () => 'llama-3.3-70b-versatile',
      lookupRegisteredProvider: () => registeredProvider({
        id: 'groq',
        name: 'Groq',
        category: 'cloud',
        envKey: 'GROQ_API_KEY',
        apiKeyEnv: 'GROQ_API_KEY',
        baseUrl: 'https://api.groq.com/openai/v1',
      }),
    });
    const route = resolver.resolve();
    expect(route.providerId).toBe('groq');
    expect(route.modelId).toBe('llama-3.3-70b-versatile');
    expect(route.credentialRef).toBe('env:GROQ_API_KEY');
  });

  it('fails closed with a classified error when no provider is selected', () => {
    const resolver = buildResolver({
      preferredProviderName: () => '',
      resolveSelection: () => ({ providerId: null, modelId: null }),
    });
    expect(() => resolver.resolve()).toThrow(/No provider selected/);
  });

  it('surfaces an unregistered provider as a not_found canonical failure', () => {
    const resolver = buildResolver({
      normalizeProviderName: () => { throw new Error('Provider not registered: nope'); },
    });
    expect(() => resolver.resolve({ providerName: 'nope' })).toThrow(/Provider not registered/);
  });

  it('rejects a provider that cannot serve chat requests', () => {
    const resolver = buildResolver({
      resolveRuntimeTarget: () => fakeTarget({ runtimeSupported: false }),
    });
    expect(() => resolver.resolve({ providerName: 'embed-only' })).toThrow(/cannot serve chat/);
  });

  it('rejects a provider without an HTTP endpoint for canonical routing', () => {
    const resolver = buildResolver({
      resolveRuntimeTarget: () => fakeTarget({ baseUrl: '' }),
    });
    expect(() => resolver.resolve({ providerName: 'bespoke' })).toThrow(/no HTTP endpoint/i);
  });

  it('derives tool calling mode from observed behavior, then catalog, then unknown', () => {
    const observed = buildResolver({ observedToolCalling: () => 'emulated' });
    expect(observed.resolve({ providerName: 'openrouter', modelName: 'm' }).toolCalling).toBe('emulated');

    const catalog = buildResolver({
      observedToolCalling: () => 'unknown',
      lookupModelDefinition: () => modelDefinition({ tool_call: true }),
    });
    expect(catalog.resolve({ providerName: 'openrouter', modelName: 'm' }).toolCalling).toBe('native');

    const unknown = buildResolver({ observedToolCalling: () => 'unknown', lookupModelDefinition: () => null });
    const route = unknown.resolve({ providerName: 'openrouter', modelName: 'm' });
    expect(route.toolCalling).toBe('unknown');
    expect(route.capabilities.tools).toBe(false);
  });

  it('attaches capability evidence for every resolved route', () => {
    const resolver = buildResolver({
      lookupModelDefinition: () => modelDefinition({
        tool_call: true,
        structured_output: true,
        reasoning: true,
        attachment: true,
        limit: { context: 128000, output: 4096 },
      }),
    });
    const route = resolver.resolve({ providerName: 'openrouter', modelName: 'm' });
    const evidence = resolver.capabilityEvidence(route);
    expect(evidence.some((e) => e.capability === 'tools' && e.source === 'catalog')).toBe(true);
    expect(route.capabilities.vision).toBe(true);
    expect(route.capabilities.reasoning).toBe(true);
    expect(route.capabilities.structuredOutput).toBe(true);
    expect(route.capabilities.maxInputTokens).toBe(128000);
    expect(route.capabilities.maxOutputTokens).toBe(4096);
    expect(route.contextWindow).toBe(128000);
    expect(route.structuredOutput).toBe('native');
  });

  it('marks prompt caching only for anthropic-family protocols', () => {
    const anthropic = buildResolver({
      lookupRegisteredProvider: () => registeredProvider({
        id: 'anthropic',
        name: 'Anthropic',
        category: 'cloud',
        envKey: 'ANTHROPIC_API_KEY',
        apiKeyEnv: 'ANTHROPIC_API_KEY',
        protocol: 'claude_native',
        baseUrl: 'https://api.anthropic.com',
      }),
      resolveRuntimeTarget: () => fakeTarget({ providerName: 'anthropic', baseUrl: 'https://api.anthropic.com' }),
    });
    const route = anthropic.resolve({ providerName: 'anthropic', modelName: 'claude-x' });
    expect(route.protocol).toBe('claude_native');
    expect(route.capabilities.promptCaching).toBe(true);
  });

  it('routes a bespoke plugin transport without an HTTP endpoint', () => {
    const resolver = buildResolver({
      resolveRuntimeTarget: () => fakeTarget({ providerName: 'sdk-x', baseUrl: '', adapterKind: 'custom' }),
      pluginMetadataLookup: (providerId) => providerId === 'sdk-x' ? {
        id: 'sdk-x',
        label: 'SDK X',
        protocol: 'bespoke',
        baseUrl: null,
        credentialEnv: null,
        defaultModel: 'sdk-x/model',
        streamingMode: 'native',
      } : null,
    });
    const route = resolver.resolve({ providerName: 'sdk-x', modelName: 'sdk-x/model' });
    expect(route.protocol).toBe('bespoke');
    expect(route.baseUrl).toBe('');
    expect(route.streaming).toBe('native');
    expect(tryParseResolvedModelRoute(route)).toEqual(route);
  });

  it('replaces adapter evidence with fresh live-probe evidence', () => {
    const resolver = buildResolver({
      probeEvidence: () => [{
        capability: 'chat',
        value: true,
        source: 'probe',
        confidence: 0.95,
        observedAt: '2025-12-01T00:00:00.000Z',
      }],
    });
    const route = resolver.resolve({ providerName: 'openrouter', modelName: 'm' });
    const chatEvidence = resolver.capabilityEvidence(route).filter((e) => e.capability === 'chat');
    expect(chatEvidence).toHaveLength(1);
    expect(chatEvidence[0]!.source).toBe('probe');
  });
});
