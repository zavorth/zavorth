import {
  SystemLifecycleBus,
  getSystemLifecycleBus,
  resetSystemLifecycleBus,
} from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import type { SystemLifecycleEvents } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

describe('SystemLifecycleBus', () => {
  let bus: SystemLifecycleBus;

  beforeEach(() => {
    resetSystemLifecycleBus();
    bus = new SystemLifecycleBus();
  });

  afterEach(() => {
    bus.clear();
    resetSystemLifecycleBus();
  });

  it('subscribes to lifecycle events and receives emitted payloads', async () => {
    const received: SystemLifecycleEvents['config:proposed'][] = [];
    const unsubscribe = bus.on('config:proposed', (payload) => {
      received.push(payload);
    });

    await bus.emit('config:proposed', {
      proposalId: 'appr-123',
      subsystemId: 'llm_routes',
      actorId: 'agent-main',
      rationale: 'Optimize for low latency',
    });

    expect(received).toHaveLength(1);
    expect(received[0].proposalId).toBe('appr-123');
    expect(received[0].subsystemId).toBe('llm_routes');
    expect(received[0].rationale).toBe('Optimize for low latency');

    unsubscribe();
    await bus.emit('config:proposed', {
      proposalId: 'appr-456',
      subsystemId: 'llm_routes',
      actorId: 'agent-main',
      rationale: 'Another change',
    });

    expect(received).toHaveLength(1);
  });

  it('supports multiple subscribers and isolates handler failures', async () => {
    let callCount = 0;

    bus.on('config:applied', () => {
      callCount++;
      throw new Error('Failing listener');
    });

    bus.on('config:applied', () => {
      callCount++;
    });

    await expect(
      bus.emit('config:applied', {
        proposalId: 'appr-1',
        subsystemId: 'providers',
        choice: 'allow',
        appliedAt: new Date().toISOString(),
      })
    ).resolves.not.toThrow();

    expect(callCount).toBe(2);
  });

  it('tracks listener count and supports clear()', () => {
    expect(bus.listenerCount()).toBe(0);

    const unsub1 = bus.on('grant:conceded', () => {});
    const unsub2 = bus.on('grant:revoked', () => {});

    expect(bus.listenerCount()).toBe(2);
    expect(bus.listenerCount('grant:conceded')).toBe(1);

    unsub1();
    expect(bus.listenerCount('grant:conceded')).toBe(0);
    expect(bus.listenerCount()).toBe(1);

    bus.clear();
    expect(bus.listenerCount()).toBe(0);
    unsub2();
  });

  it('provides singleton lifecycle instance through getSystemLifecycleBus()', () => {
    const instanceA = getSystemLifecycleBus();
    const instanceB = getSystemLifecycleBus();
    expect(instanceA).toBe(instanceB);

    resetSystemLifecycleBus();
    const instanceC = getSystemLifecycleBus();
    expect(instanceC).not.toBe(instanceA);
  });
});
