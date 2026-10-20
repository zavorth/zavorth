import {
  getFabricResilienceRuntime,
  resetFabricResilienceRuntimeForTests,
} from '../../../src/domain/providers/infrastructure/fabric/FabricResilienceRuntime.js';
import { FabricCircuitBreaker } from '../../../src/domain/providers/infrastructure/fabric/FabricCircuitBreaker.js';
import { adapterFabric } from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import type { FabricAdapterDescriptor } from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricContract.js';

const chatDescriptor = (providerId: string, adapterId: string): FabricAdapterDescriptor => ({
  adapterId,
  providerId,
  modality: 'chat',
  delivery: 'sync',
  inputs: ['text'],
  modelId: `${providerId}-chat-model`,
  adapter: { name: 'fake-chat' },
});

describe('FabricResilienceRuntime (composition root)', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    resetFabricResilienceRuntimeForTests();
    delete process.env.ZAVORTH_FABRIC_ROUTING;
  });

  afterEach(() => {
    adapterFabric.unregister('runtime-test', 'chat:runtime-test');
    adapterFabric.unregister('runtime-test', 'chat:runtime-test-alt');
    resetFabricResilienceRuntimeForTests();
    process.env = { ...envBackup };
  });

  it('returns one wired trio across calls and reuses the breaker singleton', () => {
    const runtime = getFabricResilienceRuntime();

    expect(getFabricResilienceRuntime()).toBe(runtime);
    expect(runtime.breaker).toBe(FabricCircuitBreaker.getInstance());
    expect(runtime.telemetry).toBe(getFabricResilienceRuntime().telemetry);
    expect(runtime.resolver).toBe(getFabricResilienceRuntime().resolver);
  });

  it('wires breaker transitions into the resilience telemetry stream', () => {
    const { breaker, telemetry } = getFabricResilienceRuntime();

    for (let i = 0; i < 3; i += 1) {
      breaker.recordFailure('acme', 'tts-a', new Error('timeout'));
    }

    const last = telemetry.recent().at(-1);
    expect(last).toMatchObject({
      type: 'circuit.transition',
      key: 'acme::tts-a',
      to: 'OPEN',
      reason: 'threshold_reached',
    });
    expect(telemetry.count('circuit.transition')).toBe(1);
  });

  it('wires the resolver over the adapterFabric registry singleton and the opt-in env switch', () => {
    adapterFabric.register(chatDescriptor('runtime-test', 'chat:runtime-test'));
    const { resolver } = getFabricResilienceRuntime();

    const disabled = resolver.propose({
      modality: 'chat',
      reason: 'provider_unavailable',
      excludeKey: 'other::chat',
    });
    expect(disabled.status).toBe('routing_disabled');

    // The switch is read live from the env at proposal time.
    process.env.ZAVORTH_FABRIC_ROUTING = 'enabled';
    const enabled = resolver.propose({
      modality: 'chat',
      reason: 'provider_unavailable',
      excludeKey: 'other::chat',
    });
    expect(enabled.status).toBe('proposal');
    expect(enabled.candidate?.key).toBe('runtime-test::chat:runtime-test');
  });

  it('applies construction options only on the first wiring', () => {
    const first = getFabricResilienceRuntime({ capacity: 3 });
    const again = getFabricResilienceRuntime({ capacity: 999 });

    expect(again).toBe(first);
    for (let i = 0; i < 5; i += 1) {
      first.telemetry.record({ type: 'routing.advisory', note: `advisory-${i}` });
    }
    expect(first.telemetry.recent()).toHaveLength(3);
  });

  it('reset rewires a fresh trio with clean singleton state', () => {
    const first = getFabricResilienceRuntime();
    first.breaker.recordFailure('acme', 'tts-a', new Error('timeout'));

    resetFabricResilienceRuntimeForTests();

    const second = getFabricResilienceRuntime();
    expect(second).not.toBe(first);
    expect(second.breaker).not.toBe(first.breaker);
    expect(second.breaker).toBe(FabricCircuitBreaker.getInstance());
    expect(second.telemetry.recent()).toHaveLength(0);
    expect(second.breaker.canAttempt('acme', 'tts-a')).toBe(true);
  });
});
