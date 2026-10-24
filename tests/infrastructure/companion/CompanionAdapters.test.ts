import { describe, expect, test, jest, beforeEach } from '@jest/globals';
import { RuntimeBusListenerAdapter } from '../../../src/infrastructure/companion/adapters/RuntimeBusListenerAdapter.js';

describe('RuntimeBusListenerAdapter', () => {
  function makeBus() {
    const listeners = new Set<(type: string, payload?: Record<string, unknown>) => void | Promise<void>>();
    return {
      subscribe: (listener: (type: string, payload?: Record<string, unknown>) => void | Promise<void>) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      emit: (type: string, payload?: Record<string, unknown>) => {
        for (const listener of listeners) void listener(type, payload);
      },
      size: () => listeners.size,
    };
  }

  test('forwards event type and payload to the companion listener', () => {
    const bus = makeBus();
    const adapter = new RuntimeBusListenerAdapter(bus);
    const received: Array<{ type: string; payload: Record<string, unknown> }> = [];
    adapter.onEvent((type, payload) => received.push({ type, payload }));

    bus.emit('agent.run.error', { title: 'boom' });

    expect(received).toEqual([{ type: 'agent.run.error', payload: { title: 'boom' } }]);
  });

  test('missing payload is normalized to an empty object', () => {
    const bus = makeBus();
    const adapter = new RuntimeBusListenerAdapter(bus);
    const received: Array<Record<string, unknown>> = [];
    adapter.onEvent((_type, payload) => received.push(payload));

    bus.emit('agent.run.error');

    expect(received).toEqual([{}]);
  });

  test('unsubscribe detaches the listener; other listeners keep receiving', () => {
    const bus = makeBus();
    const adapter = new RuntimeBusListenerAdapter(bus);
    const a: string[] = [];
    const b: string[] = [];
    const offA = adapter.onEvent((type) => a.push(type));
    adapter.onEvent((type) => b.push(type));

    offA();
    expect(bus.size()).toBe(1);

    bus.emit('agent.run.error', {});
    expect(a).toHaveLength(0);
    expect(b).toHaveLength(1);
  });

  test('listener failure is contained: bus and other listeners are unaffected', async () => {
    const warnSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const bus = makeBus();
      const adapter = new RuntimeBusListenerAdapter(bus);
      const b: string[] = [];
      adapter.onEvent(() => {
        throw new Error('companion listener exploded');
      });
      adapter.onEvent((type) => b.push(type));

      expect(() => bus.emit('agent.run.error', {})).not.toThrow();
      await Promise.resolve();
      expect(b).toEqual(['agent.run.error']);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
