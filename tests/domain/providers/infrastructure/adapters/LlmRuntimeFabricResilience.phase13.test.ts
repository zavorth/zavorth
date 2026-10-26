import { ProviderFactory } from '../../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import { ProviderHotPathCircuitBreaker } from '../../../../../src/domain/providers/infrastructure/llm/ProviderHotPathCircuitBreaker.js';
import { defaultLlmRuntimeTelemetryService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeTelemetryService.js';
import {
  getFabricResilienceRuntime,
  resetFabricResilienceRuntimeForTests,
} from '../../../../../src/domain/providers/infrastructure/fabric/FabricResilienceRuntime.js';
import { adapterFabric } from '../../../../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import type { FabricFailoverProposedEvent } from '../../../../../src/domain/providers/infrastructure/fabric/FabricResilienceTelemetry.js';
import type { ChatMessage, LlmResponse } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/**
 * Phase 13: the Fabric resilience layer wired into the REAL execution loop.
 * The loop records success/failure on the fabric breaker, skips providers on
 * OPEN fabric circuits (same skip semantics as the hot-path breaker), and
 * publishes advisory failover proposals into the real resilience telemetry.
 * ctx.failurePolicy stays the sole retry/fallback authority: proposals are
 * telemetry only and routing is opt-in.
 */

const messages: ChatMessage[] = [{ role: 'user', content: 'hello' }];
const baseResponse: LlmResponse = { content: 'ok', toolCalls: [], finishReason: 'stop' };

/** The fake resolver below reports this protocol for every provider. */
const FAKE_PROTOCOL = 'openai_compatible';

function httpError(status: number): Error {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

function fakeResolver(): RuntimeRouteResolver {
  return new RuntimeRouteResolver({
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
}

function runtimeWithMocks(
  chatByProvider: Record<string, jest.Mock>,
): LlmRuntimeService {
  jest.spyOn(ProviderFactory, 'create').mockImplementation((input: string) => {
    const chat = chatByProvider[input];
    if (!chat) {
      throw new Error(`unexpected provider ${input}`);
    }
    return asPartial({ chat });
  });
  const runtime = new LlmRuntimeService('openrouter', { routeResolver: fakeResolver() });
  jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
  return runtime;
}

/** Register a second chat adapter in the Fabric so proposals have a candidate. */
function registerFallbackChatAdapter(): void {
  adapterFabric.register({
    adapterId: 'chat:openai',
    providerId: 'openai',
    modality: 'chat',
    delivery: 'sync',
    inputs: ['text'],
    modelId: 'openai-fake-model',
    adapter: { name: 'fake-chat-adapter' },
  });
}

describe('LlmRuntime Fabric resilience wiring (Phase 13)', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    resetFabricResilienceRuntimeForTests();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
    defaultLlmRuntimeTelemetryService.clear();
    process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER = 'openai';
    delete process.env.ZAVORTH_FABRIC_ROUTING;
    delete process.env.ZAVORTH_FABRIC_CB_FAILURE_THRESHOLD;
  });

  afterEach(() => {
    adapterFabric.unregister('openai', 'chat:openai');
    jest.restoreAllMocks();
    process.env = { ...envBackup };
    resetFabricResilienceRuntimeForTests();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
    defaultLlmRuntimeTelemetryService.clear();
  });

  it('records the fabric circuit key after a failed hop and a successful fallback', async () => {
    const runtime = runtimeWithMocks({
      openrouter: jest.fn().mockRejectedValue(httpError(503)),
      openai: jest.fn().mockResolvedValue(baseResponse),
    });

    const result = await runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
    });

    expect(result.providerName).toBe('openai');
    const fabric = getFabricResilienceRuntime();
    const snapshots = fabric.breaker.snapshots();
    const failedHop = snapshots.find((entry) => entry.key === `openrouter::${FAKE_PROTOCOL}`);
    expect(failedHop).toMatchObject({ state: 'CLOSED', consecutiveFailures: 1 });
    const succeededHop = snapshots.find((entry) => entry.key === `openai::${FAKE_PROTOCOL}`);
    expect(succeededHop).toMatchObject({ state: 'CLOSED', consecutiveFailures: 0 });
    const fabricCircuits = (result.metadata?.fabricCircuits ?? []) as Array<{ key: string }>;
    expect(Array.isArray(fabricCircuits)).toBe(true);
    expect(fabricCircuits.some((entry) => entry.key === `openrouter::${FAKE_PROTOCOL}`)).toBe(true);
  });

  it('closes the fabric circuit back after a later success on the same key', async () => {
    delete process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER;
    const chat = jest.fn().mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce(baseResponse);
    const runtime = runtimeWithMocks({ openrouter: chat });

    await expect(
      runtime.chatDetailed(messages, undefined, { providerName: 'openrouter' }),
    ).rejects.toThrow();
    const afterFailure = getFabricResilienceRuntime().breaker.snapshot('openrouter', FAKE_PROTOCOL);
    expect(afterFailure).toMatchObject({ state: 'CLOSED', consecutiveFailures: 1 });

    const result = await runtime.chatDetailed(messages, undefined, { providerName: 'openrouter' });

    expect(result.providerName).toBe('openrouter');
    expect(getFabricResilienceRuntime().breaker.snapshot('openrouter', FAKE_PROTOCOL)).toMatchObject({
      state: 'CLOSED',
      consecutiveFailures: 0,
    });
  });

  it('skips the provider when the fabric circuit is OPEN even with the hot-path breaker CLOSED', async () => {
    const fabric = getFabricResilienceRuntime();
    const openrouterChat = jest.fn().mockResolvedValue(baseResponse);
    const openaiChat = jest.fn().mockResolvedValue(baseResponse);
    const runtime = runtimeWithMocks({ openrouter: openrouterChat, openai: openaiChat });
    // Trip the fabric circuit only; the hot-path breaker stays untouched.
    for (let i = 0; i < 3; i += 1) {
      fabric.breaker.recordFailure('openrouter', FAKE_PROTOCOL, httpError(503));
    }
    expect(fabric.breaker.canAttempt('openrouter', FAKE_PROTOCOL)).toBe(false);
    expect(ProviderHotPathCircuitBreaker.getInstance().canAttempt('openrouter')).toBe(true);

    const result = await runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
    });

    expect(openrouterChat).not.toHaveBeenCalled();
    expect(result.providerName).toBe('openai');
    expect(result.route.attempts[0]).toMatchObject({
      providerName: 'openrouter',
      status: 'skipped_unavailable',
      error: 'circuit_breaker_open',
    });
    expect(result.route.attempts[1]).toMatchObject({
      providerName: 'openai',
      status: 'succeeded',
    });
  });

  it('emits routing.advisory in the real telemetry for a classified failure (routing disabled by default)', async () => {
    const runtime = runtimeWithMocks({
      openrouter: jest.fn().mockRejectedValue(httpError(503)),
    });
    delete process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER;

    await expect(
      runtime.chatDetailed(messages, undefined, { providerName: 'openrouter' }),
    ).rejects.toThrow();

    const fabric = getFabricResilienceRuntime();
    expect(fabric.telemetry.count('routing.advisory')).toBe(1);
    expect(fabric.telemetry.count('failover.proposed')).toBe(0);
    expect(fabric.telemetry.recent()[0]).toMatchObject({ type: 'routing.advisory' });
  });

  it('emits failover.proposed in the real telemetry when routing is opt-in enabled', async () => {
    process.env.ZAVORTH_FABRIC_ROUTING = 'enabled';
    registerFallbackChatAdapter();
    const runtime = runtimeWithMocks({
      openrouter: jest.fn().mockRejectedValue(httpError(503)),
      openai: jest.fn().mockResolvedValue(baseResponse),
    });

    const result = await runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
    });

    // Advisory only: the proposal never dispatches, the fallback comes from
    // the user stack and the failure policy.
    expect(result.providerName).toBe('openai');
    const fabric = getFabricResilienceRuntime();
    expect(fabric.telemetry.count('failover.proposed')).toBe(1);
    const proposed = fabric.telemetry.recent().find(
      (event): event is FabricFailoverProposedEvent => event.type === 'failover.proposed',
    );
    expect(proposed).toMatchObject({
      modality: 'chat',
      reason: 'provider_unavailable',
      fromKey: `openrouter::${FAKE_PROTOCOL}`,
      toKey: 'openai::chat:openai',
      advisory: true,
    });
  });

  it('does not propose failover for aborted failures', async () => {
    const runtime = runtimeWithMocks({
      openrouter: jest.fn().mockRejectedValue(
        Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }),
      ),
    });
    delete process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER;

    await expect(
      runtime.chatDetailed(messages, undefined, { providerName: 'openrouter' }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    const fabric = getFabricResilienceRuntime();
    expect(fabric.telemetry.count('routing.advisory')).toBe(0);
    expect(fabric.telemetry.count('failover.proposed')).toBe(0);
    expect(fabric.telemetry.count('failover.unavailable')).toBe(0);
  });

  it('does not propose failover for a failure classified as aborted', async () => {
    // 'aborte' as a standalone word reaches classification (class 'aborted')
    // without tripping the loop's abort pre-check, exercising the guard:
    // a caller cancellation is never a provider defect, so nothing proposes.
    const runtime = runtimeWithMocks({
      openrouter: jest.fn().mockRejectedValue(new Error('Request aborte')),
    });
    delete process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER;

    await expect(
      runtime.chatDetailed(messages, undefined, { providerName: 'openrouter' }),
    ).rejects.toThrow(/abort/);

    const fabric = getFabricResilienceRuntime();
    expect(fabric.telemetry.count('routing.advisory')).toBe(0);
    expect(fabric.telemetry.count('failover.proposed')).toBe(0);
    expect(fabric.telemetry.count('failover.unavailable')).toBe(0);
  });

  it('carries retryAfterMs into the failover.proposed event when the provider supplies one', async () => {
    process.env.ZAVORTH_FABRIC_ROUTING = 'enabled';
    registerFallbackChatAdapter();
    const runtime = runtimeWithMocks({
      openrouter: jest.fn().mockRejectedValue(
        Object.assign(httpError(429), { retryAfterMs: 1200 }),
      ),
      openai: jest.fn().mockResolvedValue(baseResponse),
    });

    await runtime.chatDetailed(messages, undefined, { providerName: 'openrouter' });

    const fabric = getFabricResilienceRuntime();
    const proposed = fabric.telemetry.recent().find(
      (event): event is FabricFailoverProposedEvent => event.type === 'failover.proposed',
    );
    expect(proposed).toMatchObject({
      reason: 'rate_limited',
      retryAfterMs: 1200,
    });
  });
});
