import { AdapterFabricRegistry } from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import { FabricCircuitBreaker } from '../../../src/domain/providers/infrastructure/fabric/FabricCircuitBreaker.js';
import { FabricFailoverResolver } from '../../../src/domain/providers/infrastructure/fabric/FabricFailoverResolver.js';
import { FabricResilienceTelemetry } from '../../../src/domain/providers/infrastructure/fabric/FabricResilienceTelemetry.js';
import type { FabricFailoverProposedEvent } from '../../../src/domain/providers/infrastructure/fabric/FabricResilienceTelemetry.js';
import type { FabricAdapterDescriptor } from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricContract.js';

const descriptor = (overrides: Partial<FabricAdapterDescriptor>): FabricAdapterDescriptor => ({
  adapterId: 'tts-a',
  providerId: 'acme',
  modality: 'speech',
  delivery: 'sync',
  inputs: ['text'],
  modelId: null,
  adapter: { name: 'fake-tts' },
  ...overrides,
});

describe('FabricFailoverResolver', () => {
  let now: number;

  const build = (routingEnabled: boolean) => {
    now = 1_000;
    const registry = new AdapterFabricRegistry();
    const telemetry = new FabricResilienceTelemetry({ now: () => now });
    const breaker = new FabricCircuitBreaker({
      failureThreshold: 1,
      openMs: 60_000,
      now: () => now,
      telemetry,
    });
    const resolver = new FabricFailoverResolver(registry, breaker, telemetry, {
      isRoutingEnabled: () => routingEnabled,
    });
    return {
      registry,
      breaker,
      telemetry,
      resolver,
      advance: (ms: number) => {
        now += ms;
      },
    };
  };

  it('stays advisory and records telemetry while routing is disabled', () => {
    const { registry, resolver, telemetry } = build(false);
    registry.register(descriptor({}));

    const result = resolver.propose({ modality: 'speech', reason: 'provider_error' });

    expect(result.status).toBe('routing_disabled');
    expect(result.advisory).toBe(true);
    expect(result.routingEnabled).toBe(false);
    expect(result.candidate).toBeNull();
    expect(result.message).toMatch(/routing_enable/);
    expect(result.considered).toEqual([
      { key: 'acme::tts-a', eligible: false, skipped: 'routing_disabled' },
    ]);
    expect(telemetry.count('routing.advisory')).toBe(1);
  });

  it('proposes the next eligible adapter for the same modality and input shape', () => {
    const { registry, resolver, telemetry } = build(true);
    registry.register(descriptor({ providerId: 'acme', adapterId: 'tts-a' }));
    registry.register(descriptor({ providerId: 'beta', adapterId: 'tts-b', modelId: 'beta-tts-1' }));
    registry.register(
      descriptor({
        providerId: 'gamma',
        adapterId: 'vision-1',
        modality: 'image',
        inputs: ['text', 'image'],
      }),
    );

    const result = resolver.propose({
      modality: 'speech',
      reason: 'provider_error',
      accepts: ['text'],
      excludeKey: 'acme::tts-a',
    });

    expect(result.status).toBe('proposal');
    expect(result.advisory).toBe(true);
    expect(result.candidate).toEqual({
      key: 'beta::tts-b',
      providerId: 'beta',
      adapterId: 'tts-b',
      delivery: 'sync',
      modelId: 'beta-tts-1',
    });
    expect(result.considered).toEqual([
      { key: 'acme::tts-a', eligible: false, skipped: 'failed_adapter' },
      { key: 'beta::tts-b', eligible: true },
    ]);
    expect(telemetry.count('failover.proposed')).toBe(1);
  });

  it('skips the failed provider even when the exclude key names a different adapter', () => {
    // Phase E, batch E4: the loop builds the exclude key from its own protocol
    // id while the registry names chat adapters, so the exact key can miss.
    // Retrying the provider that just failed is not a failover either way.
    const { registry, resolver, telemetry } = build(true);
    registry.register(descriptor({ providerId: 'acme', adapterId: 'tts-a' }));
    registry.register(descriptor({ providerId: 'acme', adapterId: 'chat-1' }));
    registry.register(descriptor({ providerId: 'beta', adapterId: 'tts-b' }));

    const result = resolver.propose({
      modality: 'speech',
      reason: 'provider_error',
      accepts: ['text'],
      excludeKey: 'acme::openai_compatible',
    });

    expect(result.candidate?.providerId).toBe('beta');
    expect(result.considered).toEqual([
      { key: 'acme::tts-a', eligible: false, skipped: 'failed_provider' },
      { key: 'acme::chat-1', eligible: false, skipped: 'failed_provider' },
      { key: 'beta::tts-b', eligible: true },
    ]);
    expect(telemetry.count('failover.proposed')).toBe(1);
  });

  it('skips open circuits and reports no_candidate when nothing else is eligible', () => {
    const { registry, breaker, resolver, telemetry } = build(true);
    registry.register(descriptor({ providerId: 'acme', adapterId: 'tts-a' }));
    registry.register(descriptor({ providerId: 'beta', adapterId: 'tts-b' }));
    breaker.recordFailure('acme', 'tts-a', new Error('timeout'));
    breaker.recordFailure('beta', 'tts-b', new Error('timeout'));

    const result = resolver.propose({ modality: 'speech', reason: 'provider_error' });

    expect(result.status).toBe('no_candidate');
    expect(result.candidate).toBeNull();
    expect(result.considered).toEqual([
      { key: 'acme::tts-a', eligible: false, skipped: 'circuit_open' },
      { key: 'beta::tts-b', eligible: false, skipped: 'circuit_open' },
    ]);
    expect(telemetry.count('failover.unavailable')).toBe(1);
  });

  it('recovers candidates after the open window elapses', () => {
    const { registry, breaker, resolver, advance } = build(true);
    registry.register(descriptor({ providerId: 'acme', adapterId: 'tts-a' }));
    breaker.recordFailure('acme', 'tts-a', new Error('timeout'));

    advance(60_000);
    const result = resolver.propose({ modality: 'speech', reason: 'provider_error' });

    expect(result.status).toBe('proposal');
    expect(result.candidate?.key).toBe('acme::tts-a');
  });

  it('prefers the requested provider when several candidates are eligible', () => {
    const { registry, resolver } = build(true);
    registry.register(descriptor({ providerId: 'acme', adapterId: 'tts-a' }));
    registry.register(descriptor({ providerId: 'beta', adapterId: 'tts-b' }));

    const result = resolver.propose({
      modality: 'speech',
      reason: 'provider_error',
      preferredProviderId: 'beta',
    });

    expect(result.candidate?.providerId).toBe('beta');
  });

  it('never proposes adapters for a different modality', () => {
    const { registry, resolver } = build(true);
    registry.register(
      descriptor({
        providerId: 'gamma',
        adapterId: 'vision-1',
        modality: 'image',
        inputs: ['text', 'image'],
      }),
    );

    const result = resolver.propose({ modality: 'speech', reason: 'provider_error' });

    expect(result.status).toBe('no_candidate');
    expect(result.considered).toEqual([]);
  });

  it('propagates retryAfterMs into the failover.proposed event and the result', () => {
    const { registry, resolver, telemetry } = build(true);
    registry.register(descriptor({}));

    const result = resolver.propose({
      modality: 'speech',
      reason: 'rate_limited',
      retryAfterMs: 2500,
    });

    expect(result.status).toBe('proposal');
    expect(result.retryAfterMs).toBe(2500);
    const proposed = telemetry.recent().find(
      (event): event is FabricFailoverProposedEvent => event.type === 'failover.proposed',
    );
    expect(proposed).toBeDefined();
    expect(proposed?.retryAfterMs).toBe(2500);
  });

  it('omits retryAfterMs from the event and result when the request carries none', () => {
    const { registry, resolver, telemetry } = build(true);
    registry.register(descriptor({}));

    const result = resolver.propose({ modality: 'speech', reason: 'provider_error' });

    expect(result.status).toBe('proposal');
    expect(result.retryAfterMs).toBeUndefined();
    const proposed = telemetry.recent().find(
      (event): event is FabricFailoverProposedEvent => event.type === 'failover.proposed',
    );
    expect(proposed).toBeDefined();
    expect(proposed?.retryAfterMs).toBeUndefined();
  });

  it('mirrors retryAfterMs in the routing-disabled advisory result', () => {
    const { registry, resolver, telemetry } = build(false);
    registry.register(descriptor({}));

    const result = resolver.propose({
      modality: 'speech',
      reason: 'rate_limited',
      retryAfterMs: 2500,
    });

    expect(result.status).toBe('routing_disabled');
    expect(result.retryAfterMs).toBe(2500);
    expect(telemetry.count('routing.advisory')).toBe(1);
    expect(telemetry.count('failover.proposed')).toBe(0);
  });
});
