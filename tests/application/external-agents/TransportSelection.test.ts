import { ExternalAgentTransportAdapterRegistry } from '../../../src/application/external-agents/ExternalAgentTransportAdapterRegistry.js';
import { TransportSelectionPolicy } from '../../../src/application/external-agents/TransportSelectionPolicy.js';
import {
  getSharedExternalAgentGateway,
  resetSharedExternalAgentGatewayForTests,
} from '../../../src/domain/execution/application/ExternalAgentGatewayCompositionRoot.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import { ExternalAgentInvocationQueueAdapter } from '../../../src/shared/infrastructure/external-agents/ExternalAgentInvocationQueueAdapter.js';
import { MemoryAgentWorkflowQueueStore } from '../../../src/domain/execution/infrastructure/agent/AgentWorkflowQueueStore.js';

function createTestQueueAdapter(): ExternalAgentInvocationQueueAdapter {
  return new ExternalAgentInvocationQueueAdapter(new MemoryAgentWorkflowQueueStore());
}

describe('TransportSelectionPolicy (Phase P1.a)', () => {
  const policy = new TransportSelectionPolicy();

  it('selects the richest declared-healthy transport deterministically', () => {
    const decision = policy.select([
      { kind: 'cli' as const, supported: true, healthy: true },
      { kind: 'acp' as const, supported: true, healthy: true },
      { kind: 'mcp' as const, supported: true, healthy: true },
    ]);
    expect(decision.selected).toBe('acp');
    expect(decision.fallbackOrder).toEqual(['acp', 'mcp', 'cli']);
    expect(decision.reason).toContain("Selected 'acp'");
    expect(decision.reason).toContain('acp -> mcp -> cli');
  });

  it('ranks unprobed declared transports after healthy ones as fallback', () => {
    const decision = policy.select([
      { kind: 'acp' as const, supported: true },
      { kind: 'mcp' as const, supported: true, healthy: true },
    ]);
    expect(decision.selected).toBe('mcp');
    expect(decision.fallbackOrder).toEqual(['mcp', 'acp']);
  });

  it('excludes undeclared and unhealthy transports fail-closed', () => {
    const decision = policy.select([
      { kind: 'acp' as const, supported: false },
      { kind: 'http' as const, supported: true, healthy: false },
      { kind: 'cli' as const, supported: true, healthy: true },
    ]);
    expect(decision.selected).toBe('cli');
    expect(decision.fallbackOrder).toEqual(['cli']);
    expect(decision.reason).toContain('Excluded fail-closed: acp (undeclared), http (unhealthy)');
  });

  it('is deterministic: identical inputs produce identical decisions', () => {
    const input = [
      { kind: 'mcp' as const, supported: true, healthy: true },
      { kind: 'cli' as const, supported: true },
    ];
    expect(policy.select(input)).toEqual(policy.select(input));
  });

  it('returns a fail-closed null selection when nothing is usable', () => {
    const decision = policy.select([{ kind: 'cli' as const, supported: true, healthy: false }]);
    expect(decision.selected).toBeNull();
    expect(decision.fallbackOrder).toEqual([]);
    expect(decision.reason).toContain('fail-closed selection');
  });
});

describe('ExternalAgentTransportAdapterRegistry (Phase P1.a)', () => {
  const adapter = (kind: 'acp' | 'mcp' | 'http' | 'cli', available = true) => ({
    kind,
    label: `${kind}-test`,
    isAvailable: () => available,
  });

  it('registers, resolves and lists deterministically (richest first)', () => {
    const registry = new ExternalAgentTransportAdapterRegistry();
    registry.register(adapter('cli'));
    registry.register(adapter('mcp'));
    registry.register(adapter('acp'));
    expect(registry.size).toBe(3);
    expect(registry.listKinds()).toEqual(['acp', 'mcp', 'cli']);
    expect(registry.resolve('mcp')?.label).toBe('mcp-test');
    expect(registry.resolve('http')).toBeNull();
  });

  it('rejects duplicate registration fail-closed', () => {
    const registry = new ExternalAgentTransportAdapterRegistry();
    registry.register(adapter('acp'));
    expect(() => registry.register(adapter('acp'))).toThrow(/already registered/);
  });

  it('unregisters adapters', () => {
    const registry = new ExternalAgentTransportAdapterRegistry();
    registry.register(adapter('cli'));
    expect(registry.unregister('cli')).toBe(true);
    expect(registry.resolve('cli')).toBeNull();
    expect(registry.unregister('cli')).toBe(false);
  });
});

describe('ExternalAgentGatewayCompositionRoot (Phase P1.a)', () => {
  beforeEach(() => {
    resetSharedExternalAgentGatewayForTests();
  });

  it('returns the same managed instance across surfaces (singleton proof)', () => {
    const first = getSharedExternalAgentGateway({ queueAdapter: createTestQueueAdapter() });
    const second = getSharedExternalAgentGateway();
    const third = getSharedExternalAgentGateway({ registryFile: 'ignored-second-options.json' });
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(first).toBeInstanceOf(ZavorthExternalAgentGatewayService);
  });

  it('first-wins: later options never reconfigure the shared instance', () => {
    const first = getSharedExternalAgentGateway({
      registryFile: 'first-wins.json',
      queueAdapter: createTestQueueAdapter(),
    });
    const second = getSharedExternalAgentGateway({ registryFile: 'other.json' });
    expect(second).toBe(first);
    resetSharedExternalAgentGatewayForTests();
    const recreated = getSharedExternalAgentGateway({ queueAdapter: createTestQueueAdapter() });
    expect(recreated).not.toBe(first);
  });
});
