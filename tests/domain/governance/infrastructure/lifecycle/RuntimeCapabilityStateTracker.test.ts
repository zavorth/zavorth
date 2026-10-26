import { RuntimeCapabilityStateTracker } from '../../../../../src/domain/governance/infrastructure/lifecycle/RuntimeCapabilityStateTracker.js';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

describe('RuntimeCapabilityStateTracker', () => {
  const now = () => new Date('2026-09-28T12:00:00.000Z');

  it('records the latest state per capability with the record timestamp', () => {
    const tracker = new RuntimeCapabilityStateTracker({ now });

    tracker.record({ capabilityId: 'sample-channel', category: 'channels', label: 'Sample', state: 'active' });
    tracker.record({ capabilityId: 'sample-channel', category: 'channels', label: 'Sample', state: 'degraded', detail: 'probe failed' });

    expect(tracker.snapshot()).toEqual([
      {
        capabilityId: 'sample-channel',
        state: 'degraded',
        detail: 'probe failed',
        recordedAt: '2026-09-28T12:00:00.000Z',
      },
    ]);
    expect(tracker.resolve('sample-channel')?.state).toBe('degraded');
    expect(tracker.resolve('unknown-channel')).toBeNull();
  });

  it('subscribes to capability state publications while started and stops listening after stop', () => {
    const bus = new SystemLifecycleBus();
    const tracker = new RuntimeCapabilityStateTracker({ lifecycleBus: bus, now });

    tracker.start();
    void bus.publish('capability:state', {
      capabilityId: 'sample-channel',
      category: 'channels',
      label: 'Sample',
      state: 'active',
      detail: 'gateway reported its own started state',
    });
    expect(tracker.resolve('sample-channel')?.state).toBe('active');

    tracker.stop();
    void bus.publish('capability:state', {
      capabilityId: 'another-channel',
      category: 'channels',
      label: 'Another',
      state: 'dormant',
    });
    expect(tracker.resolve('another-channel')).toBeNull();
    expect(bus.listenerCount('capability:state')).toBe(0);
  });

  it('tolerates start without a lifecycle bus', () => {
    const tracker = new RuntimeCapabilityStateTracker({ now });
    tracker.start();
    expect(tracker.snapshot()).toEqual([]);
    tracker.stop();
  });
});
