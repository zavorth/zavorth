import { describe, expect, test, jest, beforeEach } from '@jest/globals';
import { RuntimeBusListenerAdapter } from '../../../src/infrastructure/companion/adapters/RuntimeBusListenerAdapter.js';
import { ChannelBriefDeliveryAdapter } from '../../../src/infrastructure/companion/adapters/ChannelBriefDeliveryAdapter.js';
import type { CompanionBriefResult } from '../../../src/domain/companion/contracts/CompanionBriefContracts.js';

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

describe('ChannelBriefDeliveryAdapter — per-channel limits', () => {
  const baseBrief = (redactedText: string): CompanionBriefResult => ({
    briefId: 'b1',
    generatedAt: '2026-10-23T08:00:00.000Z',
    factsCount: 1,
    redactedText,
    facts: [],
    deliveryTargets: [],
    ok: true,
    llmUsed: false,
    warnings: [],
  });

  let sent: Array<{ channel: string; text: string }>;
  let adapter: ChannelBriefDeliveryAdapter;

  beforeEach(() => {
    sent = [];
    adapter = new ChannelBriefDeliveryAdapter({
      send: async (channel, text) => {
        sent.push({ channel, text });
      },
    });
  });

  test('telegram: oversized brief is truncated under 4096 chars with a pointer to the dashboard', async () => {
    await adapter.deliver(baseBrief('y'.repeat(10_000)), 'telegram');
    expect(sent[0].text.length).toBeLessThanOrEqual(4096);
    expect(sent[0].text).toContain('truncated');
  });

  test('discord: oversized brief is truncated under 2000 chars', async () => {
    await adapter.deliver(baseBrief('z'.repeat(10_000)), 'discord');
    expect(sent[0].text.length).toBeLessThanOrEqual(2000);
  });

  test('small briefs pass through intact', async () => {
    await adapter.deliver(baseBrief('all good'), 'telegram');
    expect(sent[0].text).toContain('all good');
    expect(sent[0].text).not.toContain('truncated');
  });

  test('whatsapp gets bold header; cli gets bordered format; unknown channel gets default', async () => {
    await adapter.deliver(baseBrief('body'), 'whatsapp');
    expect(sent[0].text).toContain('*');
    await adapter.deliver(baseBrief('body'), 'cli');
    expect(sent[1].text).toContain('--- ');
    await adapter.deliver(baseBrief('body'), 'matrix');
    expect(sent[2].text).toContain('body');
  });
});
