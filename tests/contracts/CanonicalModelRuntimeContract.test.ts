import { toProviderProtocol } from '../../src/contracts/runtime/model/ProviderProtocol.js';
import { ProviderProtocolSchema, ModelCapabilitiesSchema, CapabilityEvidenceSchema, parseResolvedModelRoute, tryParseResolvedModelRoute, parseRuntimeRouteReceipt, tryParseRuntimeRouteReceipt, parseModelCapabilities, parseCapabilityEvidence, parseRouteAttempt } from '../../src/contracts/runtime/model/RuntimeContractSchemas.js';
import { type ResolvedModelRoute } from '../../src/contracts/runtime/model/ResolvedModelRoute.js';
import { type ModelCapabilities } from '../../src/contracts/runtime/model/ModelCapabilities.js';
import { type RuntimeRouteReceipt } from '../../src/contracts/runtime/model/RuntimeRouteReceipt.js';
import { ResolvedModelRouteSchema, RuntimeRouteReceiptSchema } from '../../src/contracts/runtime/model/RuntimeContractSchemas.js';
import { isRetryableFailureClass, isFallbackEligibleFailureClass, RuntimeModelFailureError, type RuntimeFailureClass } from '../../src/contracts/runtime/model/RuntimeFailureTaxonomy.js';
import { classifyRuntimeFailure } from '../../src/contracts/runtime/model/RuntimeFailureClassifier.js';
import { mapLegacyRouteReceipt, buildRuntimeMetadata, newRouteReceiptId } from '../../src/contracts/runtime/model/RuntimeMetadataMapper.js';
import { normalizeModelResponse, normalizeFinishReason } from '../../src/contracts/runtime/model/NormalizedModelResponseMapper.js';
import { assertCanonicalModelRuntime, CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION, type CanonicalModelRuntime } from '../../src/contracts/runtime/model/CanonicalModelRuntime.js';
import { type LlmRuntimeRouteReceipt } from '../../src/domain/providers/infrastructure/llm/runtime-service/LlmRuntimeContracts.js';

function buildRoute(overrides: Partial<ResolvedModelRoute> = {}): ResolvedModelRoute {
  return {
    providerId: 'openai',
    modelId: 'gpt-4o',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1',
    credentialRef: 'env:OPENAI_API_KEY',
    toolCalling: 'native',
    streaming: 'native',
    structuredOutput: 'native',
    capabilities: {
      chat: true,
      tools: true,
      structuredOutput: true,
      streaming: true,
      vision: true,
      reasoning: true,
      promptCaching: true,
    },
    routeReceiptId: 'route-receipt-test',
    contractVersion: 'resolved-model-route/v1',
    ...overrides,
  };
}

function buildCapabilities(overrides: Partial<ModelCapabilities> = {}): ModelCapabilities {
  return {
    chat: true,
    tools: true,
    structuredOutput: true,
    streaming: true,
    vision: false,
    reasoning: true,
    promptCaching: false,
    ...overrides,
  };
}

function buildReceipt(): RuntimeRouteReceipt {
  return {
    id: 'route-receipt-test',
    contractVersion: 'runtime-route-receipt/v1',
    source: 'CanonicalModelRuntime',
    requestedProviderId: 'openai',
    primaryProviderId: 'openai',
    resolvedProviderId: 'openai',
    resolvedModelId: 'gpt-4o',
    fallbackAllowed: true,
    fallbackUsed: false,
    providerChain: ['openai'],
    attempts: [
      {
        providerId: 'openai',
        modelId: 'gpt-4o',
        protocol: 'openai_compatible',
        status: 'succeeded',
        fallback: false,
        durationMs: 25,
      },
    ],
    route: buildRoute(),
    request: {
      messageCount: 2,
      toolCount: 1,
      inputChars: 42,
    },
    generatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('CanonicalModelRuntime contracts (Phase 1)', () => {
  describe('ProviderProtocol', () => {
    it('normalizes known protocol strings', () => {
      expect(toProviderProtocol('openai_compatible')).toBe('openai_compatible');
      expect(toProviderProtocol('claude-native')).toBe('claude_native');
      expect(toProviderProtocol(' OpenAI_Compatible ')).toBe('openai_compatible');
      expect(toProviderProtocol('gateway')).toBe('gateway');
      expect(toProviderProtocol('custom')).toBe('custom');
    });

    it('rejects unknown protocol strings', () => {
      expect(toProviderProtocol('nvidia-magic')).toBeNull();
      expect(toProviderProtocol('')).toBeNull();
      expect(toProviderProtocol(null)).toBeNull();
    });

    it('schema validates every canonical protocol', () => {
      for (const protocol of ProviderProtocolSchema.options) {
        expect(ProviderProtocolSchema.safeParse(protocol).success).toBe(true);
      }
    });
  });

  describe('ResolvedModelRoute schema', () => {
    it('accepts a valid route', () => {
      const route = buildRoute();
      expect(() => parseResolvedModelRoute(route)).not.toThrow();
      expect(tryParseResolvedModelRoute(route)).toEqual(route);
    });

    it('normalizes trailing slashes on baseUrl', () => {
      const parsed = parseResolvedModelRoute(buildRoute({
        baseUrl: 'https://api.openai.com/v1///',
      }));
      expect(parsed.baseUrl).toBe('https://api.openai.com/v1');
    });

  it('rejects non-http baseUrl', () => {
    expect(tryParseResolvedModelRoute(buildRoute({ baseUrl: 'ftp://api.openai.com' }))).toBeNull();
    expect(tryParseResolvedModelRoute(buildRoute({ baseUrl: '' }))).toBeNull();
  });

  it('allows a URL-less route only for the bespoke protocol', () => {
    const bespoke = tryParseResolvedModelRoute(buildRoute({ protocol: 'bespoke', baseUrl: '' }));
    expect(bespoke).not.toBeNull();
    expect(bespoke?.baseUrl).toBe('');
    expect(tryParseResolvedModelRoute(buildRoute({ protocol: 'custom', baseUrl: '' }))).toBeNull();
  });

    it('rejects empty providerId or modelId', () => {
      expect(tryParseResolvedModelRoute(buildRoute({ providerId: '' }))).toBeNull();
      expect(tryParseResolvedModelRoute(buildRoute({ modelId: '' }))).toBeNull();
    });

    it('rejects invalid tool calling mode', () => {
      expect(tryParseResolvedModelRoute(buildRoute({
        toolCalling: 'sometimes' as ResolvedModelRoute['toolCalling'],
      }))).toBeNull();
    });

    it('rejects wrong contract version', () => {
      expect(tryParseResolvedModelRoute(buildRoute({
        contractVersion: 'resolved-model-route/v0' as ResolvedModelRoute['contractVersion'],
      }))).toBeNull();
    });

    it('rejects unknown extra fields (invalid states not representable)', () => {
      const routeWithExtra = { ...buildRoute(), apiKey: 'sk-test12345678901234567890' };
      const parsed = tryParseResolvedModelRoute(routeWithExtra);
      expect(parsed).toBeNull();
    });

    it('allows empty credentialRef for local providers', () => {
      const route = buildRoute({
        providerId: 'ollama',
        protocol: 'ollama_native',
        baseUrl: 'http://localhost:11434/v1',
        credentialRef: '',
      });
      expect(tryParseResolvedModelRoute(route)).not.toBeNull();
    });
  });

  describe('ModelCapabilities schema', () => {
    it('accepts a complete capability set', () => {
      const capabilities = buildCapabilities();
      expect(() => parseModelCapabilities(capabilities)).not.toThrow();
    });

    it('accepts optional token bounds', () => {
      const parsed = parseModelCapabilities(buildCapabilities({
        maxInputTokens: 128000,
        maxOutputTokens: 4096,
      }));
      expect(parsed.maxInputTokens).toBe(128000);
      expect(parsed.maxOutputTokens).toBe(4096);
    });

    it('rejects non-positive token bounds', () => {
      expect(ModelCapabilitiesSchema.safeParse(buildCapabilities({ maxInputTokens: 0 })).success).toBe(false);
      expect(ModelCapabilitiesSchema.safeParse(buildCapabilities({ maxInputTokens: 1.5 })).success).toBe(false);
    });

    it('rejects missing capability fields', () => {
      const partial = { chat: true } as unknown as ModelCapabilities;
      expect(() => parseModelCapabilities(partial)).toThrow();
    });
  });

  describe('CapabilityEvidence schema', () => {
    it('accepts evidence with all sources', () => {
      for (const source of ['catalog', 'adapter', 'probe', 'observed'] as const) {
        const evidence = {
          capability: 'tools',
          value: true,
          source,
          confidence: 0.9,
          observedAt: '2026-01-01T00:00:00.000Z',
        };
        expect(() => parseCapabilityEvidence(evidence)).not.toThrow();
      }
    });

    it('rejects out-of-range confidence', () => {
      const evidence = {
        capability: 'tools',
        value: true,
        source: 'observed' as const,
        confidence: 1.5,
        observedAt: '2026-01-01T00:00:00.000Z',
      };
      expect(CapabilityEvidenceSchema.safeParse(evidence).success).toBe(false);
    });

    it('supports ttl via expiresAt', () => {
      const evidence = {
        capability: 'tools',
        value: true,
        source: 'observed' as const,
        confidence: 0.8,
        observedAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2026-01-01T00:10:00.000Z',
      };
      expect(parseCapabilityEvidence(evidence).expiresAt).toBe('2026-01-01T00:10:00.000Z');
    });
  });

  describe('RuntimeRouteReceipt schema', () => {
    it('accepts a valid receipt', () => {
      const receipt = buildReceipt();
      expect(() => parseRuntimeRouteReceipt(receipt)).not.toThrow();
      expect(tryParseRuntimeRouteReceipt(receipt)).toEqual(receipt);
    });

    it('rejects receipts with unknown source', () => {
      const receipt = buildReceipt();
      const invalid = { ...receipt, source: 'LlmRuntimeService' };
      expect(tryParseRuntimeRouteReceipt(invalid)).toBeNull();
    });

    it('rejects negative duration attempts', () => {
      const receipt = buildReceipt();
      receipt.attempts[0]!.durationMs = -5;
      expect(RuntimeRouteReceiptSchema.safeParse(receipt).success).toBe(false);
    });

    it('roundtrips route attempt parsing', () => {
      const attempt = buildReceipt().attempts[0]!;
      expect(parseRouteAttempt(attempt)).toEqual(attempt);
    });

    it('strict route schema rejects unknown extra fields', () => {
      const routeWithExtra = { ...buildRoute(), apiKey: 'sk-test12345678901234567890' };
      expect(ResolvedModelRouteSchema.safeParse(routeWithExtra).success).toBe(false);
    });
  });

  describe('failure taxonomy', () => {
    it('marks retryable classes', () => {
      const retryable: RuntimeFailureClass[] = ['rate_limited', 'provider_unavailable', 'network'];
      for (const failureClass of retryable) {
        expect(isRetryableFailureClass(failureClass)).toBe(true);
      }
      const notRetryable: RuntimeFailureClass[] = [
        'authentication',
        'authorization',
        'not_found',
        'invalid_request',
        'malformed_response',
        'aborted',
        'unknown',
      ];
      for (const failureClass of notRetryable) {
        expect(isRetryableFailureClass(failureClass)).toBe(false);
      }
    });

    it('marks fallback-eligible classes', () => {
      const eligible: RuntimeFailureClass[] = ['rate_limited', 'provider_unavailable', 'network', 'not_found'];
      for (const failureClass of eligible) {
        expect(isFallbackEligibleFailureClass(failureClass)).toBe(true);
      }
      expect(isFallbackEligibleFailureClass('authentication')).toBe(false);
      expect(isFallbackEligibleFailureClass('invalid_request')).toBe(false);
    });

    it('failure error exposes the classified failure', () => {
      const failure = classifyRuntimeFailure({
        error: new Error('boom'),
        providerId: 'openai',
        modelId: 'gpt-4o',
        protocol: 'openai_compatible',
      });
      const error = new RuntimeModelFailureError(failure);
      expect(error.failure.failureClass).toBe('unknown');
      expect(error.message).toBe('boom');
    });
  });

  describe('failure classification', () => {
    const classificationCases: Array<{
      error: unknown;
      expected: RuntimeFailureClass;
      name: string;
    }> = [
      { error: new Error('Request failed with status code 401'), expected: 'authentication', name: '401' },
      { error: new Error('Request failed with status code 403'), expected: 'authorization', name: '403' },
      { error: new Error('model not found: bad-model'), expected: 'not_found', name: '404/model missing' },
      { error: new Error('Request failed with status code 429'), expected: 'rate_limited', name: '429' },
      { error: new Error('invalid_request: tool schema is invalid'), expected: 'invalid_request', name: 'schema' },
      { error: new Error('Request failed with status code 503'), expected: 'provider_unavailable', name: '503' },
      { error: new Error('ETIMEDOUT after 30000ms'), expected: 'network', name: 'timeout' },
      {
        error: Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }),
        expected: 'aborted',
        name: 'abort',
      },
    ];

    it.each(classificationCases)('classifies $name', ({ error, expected }) => {
      const failure = classifyRuntimeFailure({
        error,
        providerId: 'openai',
        modelId: 'gpt-4o',
        protocol: 'openai_compatible',
      });
      expect(failure.failureClass).toBe(expected);
      expect(failure.providerId).toBe('openai');
      expect(failure.modelId).toBe('gpt-4o');
      expect(failure.contractVersion).toBe('runtime-failure-taxonomy/v1');
    });

    it('uses http status field on the error object when message is ambiguous', () => {
      const error = Object.assign(new Error('Request failed'), { status: 429 });
      const failure = classifyRuntimeFailure({
        error,
        providerId: 'openai',
        modelId: 'gpt-4o',
        protocol: 'openai_compatible',
      });
      expect(failure.failureClass).toBe('rate_limited');
      expect(failure.httpStatus).toBe(429);
    });

    it('sanitizes secrets from the failure message', () => {
      const failure = classifyRuntimeFailure({
        error: new Error('invalid api key sk-test12345678901234567890'),
        providerId: 'openai',
        modelId: 'gpt-4o',
        protocol: 'openai_compatible',
      });
      expect(failure.failureClass).toBe('authentication');
      expect(failure.message).not.toContain('sk-test12345678901234567890');
    });

    it('extracts retry-after hints when present', () => {
      const error = Object.assign(new Error('Request failed with status code 429'), {
        retryAfterMs: 2500,
      });
      const failure = classifyRuntimeFailure({
        error,
        providerId: 'openai',
        modelId: 'gpt-4o',
        protocol: 'openai_compatible',
      });
      expect(failure.retryAfterMs).toBe(2500);
    });
  });

  describe('runtime metadata mapper', () => {
    it('maps a legacy route receipt to the canonical receipt', () => {
      const legacy: LlmRuntimeRouteReceipt = {
        source: 'LlmRuntimeService',
        requestedProviderName: 'openai',
        primaryProviderName: 'openai',
        providerName: 'openai',
        modelName: 'gpt-4o',
        fallbackAllowed: true,
        fallbackUsed: false,
        providerChain: ['openai'],
        attempts: [
          {
            providerName: 'openai',
            modelName: 'gpt-4o',
            status: 'succeeded',
            fallback: false,
            durationMs: 12,
          },
        ],
        request: {
          messageCount: 2,
          toolCount: 0,
          inputChars: 42,
        },
      };
      const route = buildRoute();
      const receipt = mapLegacyRouteReceipt(legacy, route);

      expect(receipt.contractVersion).toBe('runtime-route-receipt/v1');
      expect(receipt.source).toBe('CanonicalModelRuntime');
      expect(receipt.resolvedProviderId).toBe('openai');
      expect(receipt.attempts[0]).toEqual(expect.objectContaining({
        providerId: 'openai',
        modelId: 'gpt-4o',
        status: 'succeeded',
        fallback: false,
      }));
      expect(() => parseRuntimeRouteReceipt(receipt)).not.toThrow();
    });

    it('sanitizes attempt errors during mapping', () => {
      const legacy: LlmRuntimeRouteReceipt = {
        source: 'LlmRuntimeService',
        requestedProviderName: 'openai',
        primaryProviderName: 'openai',
        providerName: 'openai',
        modelName: 'gpt-4o',
        fallbackAllowed: true,
        fallbackUsed: false,
        providerChain: ['openai'],
        attempts: [
          {
            providerName: 'openai',
            modelName: 'gpt-4o',
            status: 'failed',
            fallback: false,
            durationMs: 12,
            error: 'failed with token sk-test12345678901234567890',
          },
        ],
        request: { messageCount: 1, toolCount: 0, inputChars: 5 },
      };
      const receipt = mapLegacyRouteReceipt(legacy, buildRoute());
      expect(receipt.attempts[0]!.error).not.toContain('sk-test12345678901234567890');
      expect(JSON.stringify(receipt)).not.toContain('sk-test12345678901234567890');
    });

    it('builds runtime metadata with tool call origin and repair flag', () => {
      const route = buildRoute();
      const metadata = buildRuntimeMetadata({
        route,
        response: { content: 'ok', toolCalls: [], finishReason: 'stop' },
        toolCallOrigin: 'emulated',
        repaired: true,
      });
      expect(metadata.route).toBe(route);
      expect(metadata.toolCallOrigin).toBe('emulated');
      expect(metadata.repaired).toBe(true);
    });

    it('generates unique receipt ids', () => {
      const ids = new Set(Array.from({ length: 50 }, () => newRouteReceiptId()));
      expect(ids.size).toBe(50);
    });
  });

  describe('normalized response mapper', () => {
    it('normalizes a native tool call response', () => {
      const route = buildRoute();
      const normalized = normalizeModelResponse({
        route,
        response: {
          content: null,
          toolCalls: [{ id: 'call-1', name: 'get_weather', arguments: { city: 'Lisbon' } }],
          finishReason: 'tool_calls',
          tokens: { input: 120, output: 12 },
        },
      });
      expect(normalized.toolCalls).toEqual([
        { id: 'call-1', name: 'get_weather', arguments: { city: 'Lisbon' } },
      ]);
      expect(normalized.finishReason).toBe('tool_calls');
      expect(normalized.metadata.toolCallOrigin).toBe('native');
      expect(normalized.metadata.repaired).toBe(false);
      expect(normalized.providerId).toBe('openai');
      expect(normalized.modelId).toBe('gpt-4o');
      expect(normalized.tokens).toEqual({ input: 120, output: 12 });
    });

    it('preserves cache and reasoning token categories during normalization', () => {
      const normalized = normalizeModelResponse({
        route: buildRoute(),
        response: {
          content: 'ok',
          toolCalls: [],
          finishReason: 'stop',
          tokens: {
            input: 120,
            output: 12,
            cacheRead: 64,
            cacheWrite: 8,
            reasoning: 20,
          },
        },
      });

      expect(normalized.tokens).toEqual({
        input: 120,
        output: 12,
        cacheRead: 64,
        cacheWrite: 8,
        reasoning: 20,
      });
    });

    it('normalizes an emulated tool call response to the same internal shape', () => {
      const route = buildRoute();
      const normalized = normalizeModelResponse({
        route,
        response: {
          content: 'Let me check that.',
          toolCalls: [{ id: 'emu-1', name: 'get_weather', arguments: { city: 'Lisbon' } }],
          finishReason: 'tool_calls',
          metadata: { emulatedToolCalling: true, emulatedToolCount: 1 },
        },
      });
      expect(normalized.toolCalls).toEqual([
        { id: 'emu-1', name: 'get_weather', arguments: { city: 'Lisbon' } },
      ]);
      expect(normalized.metadata.toolCallOrigin).toBe('emulated');
      expect(normalized.finishReason).toBe('tool_calls');
    });

    it('marks repaired structured output', () => {
      const normalized = normalizeModelResponse({
        route: buildRoute(),
        repaired: true,
        response: {
          content: '{"ok": true}',
          toolCalls: [],
          finishReason: 'stop',
        },
      });
      expect(normalized.metadata.repaired).toBe(true);
      expect(normalized.metadata.toolCallOrigin).toBe('none');
    });

    it('normalizes unknown finish reasons to stop', () => {
      expect(normalizeFinishReason('end_turn')).toBe('stop');
      expect(normalizeFinishReason('max_tokens')).toBe('length');
      expect(normalizeFinishReason('something_new')).toBe('stop');
      expect(normalizeFinishReason(undefined)).toBe('stop');
    });

    it('carries reasoning content when the provider reports it', () => {
      const normalized = normalizeModelResponse({
        route: buildRoute(),
        response: {
          content: 'ok',
          toolCalls: [],
          finishReason: 'stop',
          metadata: { reasoningContent: 'thinking trace' },
        },
      });
      expect(normalized.reasoningContent).toBe('thinking trace');
    });
  });

  describe('CanonicalModelRuntime contract guard', () => {
    it('accepts an object implementing the contract', () => {
      const runtime: CanonicalModelRuntime = {
        contractVersion: CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION,
        chatDetailed: async () => {
          throw new Error('not implemented in contract test');
        },
        resolveRoute: () => buildRoute(),
        getCapabilities: () => buildCapabilities(),
        getPreferredProviderName: () => 'openai',
      };
      expect(() => assertCanonicalModelRuntime(runtime)).not.toThrow();
    });

    it('rejects objects without the contract version marker', () => {
      expect(() => assertCanonicalModelRuntime({})).toThrow();
      expect(() => assertCanonicalModelRuntime(null)).toThrow();
      expect(() =>
        assertCanonicalModelRuntime({
          contractVersion: 'canonical-model-runtime/v2',
          chatDetailed: async () => {
            throw new Error('not implemented');
          },
        }),
      ).toThrow();
    });
  });
});
