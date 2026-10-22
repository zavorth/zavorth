import { describe, expect, it } from '@jest/globals';
import { ModeEventBus, isModeEventType } from '../../../src/domain/modes/index.js';

describe('mode event bus', () => {
  it('publishes with monotonic sequence across event types', () => {
    const bus = new ModeEventBus();
    const first = bus.publish('mode.activated', 's1', { modeId: 'core/plan', version: 1 });
    const second = bus.publish('mode.changed', 's1', { from: null, to: 'core/plan', actor: 'user:test' });
    const third = bus.publish('mode.changed', 's2', { from: 'core/plan', to: 'core/build', actor: 'user:test' });
    expect(first.sequence).toBe(1);
    expect(second.sequence).toBe(2);
    expect(third.sequence).toBe(3);
    expect(bus.lastSequence()).toBe(3);
  });

  it('delivers typed subscriptions only for the subscribed event', () => {
    const bus = new ModeEventBus();
    const seen: string[] = [];
    bus.subscribe('mode.switch.approved', (event) => seen.push(`approved:${event.payload.requestId}`));
    bus.publish('mode.switch.rejected', 's1', { requestId: 'msr_1', to: 'core/build', actor: 'user:test' });
    bus.publish('mode.switch.approved', 's1', { requestId: 'msr_2', to: 'core/build', actor: 'user:test' });
    expect(seen).toEqual(['approved:msr_2']);
  });

  it('subscribeAll sees every event and unsubscribe stops delivery', () => {
    const bus = new ModeEventBus();
    const seen: string[] = [];
    const stop = bus.subscribeAll((event) => seen.push(event.type));
    bus.publish('mode.activated', 's1', { modeId: 'core/plan', version: 1 });
    stop();
    bus.publish('mode.disabled', 's1', { modeId: 'core/plan' });
    expect(seen).toEqual(['mode.activated']);
  });

  it('keeps the reserved event vocabulary closed', () => {
    expect(isModeEventType('mode.changed')).toBe(true);
    expect(isModeEventType('mode.switch.pending')).toBe(true);
    expect(isModeEventType('mode.invented.today')).toBe(false);
  });

  it('carries occurrence timestamps and session scoping', () => {
    const bus = new ModeEventBus();
    const at = '2026-10-22T10:00:00.000Z';
    const event = bus.publish('mode.activated', 'sess_9', { modeId: 'core/build', version: 1 }, at);
    expect(event.occurredAt).toBe(at);
    expect(event.sessionId).toBe('sess_9');
  });
});
