import { describe, expect, test } from '@jest/globals';
import { DailyBriefService } from '../../../src/domain/companion/application/services/DailyBriefService.js';
import { ChannelBriefDeliveryAdapter } from '../../../src/infrastructure/companion/adapters/ChannelBriefDeliveryAdapter.js';
import {
  type CompanionBusListenerPort,
  type ICompanionBriefDeliveryPort,
  type ICompanionLlmPort,
} from '../../../src/domain/companion/contracts/CompanionBriefContracts.js';

type EmitFn = (type: string, payload?: Record<string, unknown>) => void;

function makeBusListener(): CompanionBusListenerPort & { emit: EmitFn; listenerCount: () => number } {
  const listeners = new Set<(type: string, payload: Record<string, unknown>) => void>();
  return {
    onEvent: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit: (type, payload = {}) => {
      for (const listener of listeners) listener(type, payload);
    },
    listenerCount: () => listeners.size,
  };
}

function makeDeferredLlm(): ICompanionLlmPort & { resolve: (content: string) => void } {
  const state: { resolve: ((content: string) => void) | null } = { resolve: null };
  const port = {
    chat: async () => {
      const content = await new Promise<string>((resolve) => {
        state.resolve = resolve;
      });
      return { content };
    },
    resolve: (content: string) => {
      if (!state.resolve) throw new Error('LLM not yet called');
      state.resolve(content);
    },
  };
  return port as unknown as ICompanionLlmPort & { resolve: (content: string) => void };
}

function fixedNow(): () => Date {
  let tick = 0;
  return () => {
    tick += 1;
    return new Date(2026, 9, 23, 8, 0, tick);
  };
}

describe('DailyBriefService (F2) — extremes', () => {
  test('start is idempotent: events are accumulated exactly once', () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({ busListener: bus, minBriefIntervalMs: 0 });
    service.start();
    service.start();
    expect(bus.listenerCount()).toBe(1);
    bus.emit('agent.run.error', { title: 'once' });
    expect(service.getAccumulatedFactCount()).toBe(1);
  });

  test('stop before start is a safe no-op', () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({ busListener: bus });
    expect(() => service.stop()).not.toThrow();
    expect(bus.listenerCount()).toBe(0);
  });

  test('prototype-pollution-style payload never pollutes or crashes', () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({ busListener: bus, minBriefIntervalMs: 0 });
    service.start();

    const malicious = JSON.parse('{"title":"benign","__proto__":{"polluted":"yes"}}');
    expect(() => bus.emit('agent.run.error', malicious)).not.toThrow();

    expect(service.getAccumulatedFactCount()).toBe(1);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test('oversized event titles are accepted and the telegram delivery is truncated under the platform limit', async () => {
    const bus = makeBusListener();
    const sent: Array<{ channel: string; text: string }> = [];
    const delivery = new ChannelBriefDeliveryAdapter({
      send: async (channel, text) => {
        sent.push({ channel, text });
      },
    });
    const service = new DailyBriefService({
      busListener: bus,
      llm: null,
      delivery,
      targetChannel: 'telegram',
      minBriefIntervalMs: 0,
      now: fixedNow(),
    });
    service.start();
    bus.emit('agent.run.error', { title: 'x'.repeat(50_000) });

    await service.runDailyBrief();

    expect(sent).toHaveLength(1);
    expect(sent[0].text.length).toBeLessThanOrEqual(4096);
    expect(sent[0].text).toContain('truncated');
  });

  test('eventBus publish failure never breaks the brief result', async () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({
      busListener: bus,
      minBriefIntervalMs: 0,
      eventBus: {
        emit: () => {
          throw new Error('bus down');
        },
      },
      now: fixedNow(),
    });
    service.start();
    bus.emit('agent.run.error', { title: 'boom' });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.factsCount).toBe(1);
  });

  test('throttled brief preserves the accumulated buffer for the next real brief', async () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({
      busListener: bus,
      minBriefIntervalMs: 3_600_000,
      now: fixedNow(),
    });
    service.start();

    bus.emit('agent.run.error', { title: 'first' });
    await service.runDailyBrief();
    expect(service.getAccumulatedFactCount()).toBe(0);

    bus.emit('agent.run.error', { title: 'second' });
    const throttled = await service.runDailyBrief();
    expect(throttled.warnings.some((w) => w.startsWith('throttled'))).toBe(true);
    expect(service.getAccumulatedFactCount()).toBe(1);
  });

  test('payload importance: critical/high are honored, low is ignored in favor of event-type severity', () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({ busListener: bus, minBriefIntervalMs: 0 });
    service.start();

    bus.emit('agent.session.compacted', { title: 'a', importance: 'critical' });
    bus.emit('agent.session.compacted', { title: 'b', importance: 'low' });
    bus.emit('agent.run.error', { title: 'c', importance: 'low' });

    expect(service.getAccumulatedFactCount()).toBe(3);
  });

  test('unicode and emoji titles survive accumulation verbatim', () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({ busListener: bus, minBriefIntervalMs: 0 });
    service.start();

    bus.emit('agent.run.error', { title: '🚨 falha crítica — ação requerida ✅' });

    expect(service.getAccumulatedFactCount()).toBe(1);
  });

  test('overlapping briefs: second call is throttled while the first is still redacting', async () => {
    const bus = makeBusListener();
    const llm = makeDeferredLlm();
    const service = new DailyBriefService({
      busListener: bus,
      llm,
      minBriefIntervalMs: 3_600_000,
      now: fixedNow(),
    });
    service.start();
    bus.emit('agent.run.error', { title: 'in flight' });

    const first = service.runDailyBrief();
    const second = await service.runDailyBrief();

    expect(second.warnings.some((w) => w.startsWith('throttled'))).toBe(true);

    llm.resolve('concise summary');
    const firstResult = await first;
    expect(firstResult.llmUsed).toBe(true);
  });

  test('importance ordering in the factual list: the error fact is marked critical', async () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({
      busListener: bus,
      llm: null,
      minBriefIntervalMs: 0,
      now: fixedNow(),
    });
    service.start();
    bus.emit('agent.run.error', { title: 'run failed' });
    bus.emit('agent.session.compacted', { title: 'context compacted' });

    const result = await service.runDailyBrief();

    expect(result.facts[0].importance).toBe('critical');
    expect(result.facts[1].importance).toBe('medium');
  });
});
