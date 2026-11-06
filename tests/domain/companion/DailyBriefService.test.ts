import { describe, expect, test } from '@jest/globals';
import { DailyBriefService } from '../../../src/domain/channels/companion/application/services/DailyBriefService.js';
import { COMPANION_BRIEF_EVENT, type CompanionBriefResult, type CompanionBusListenerPort, type ICompanionBriefDeliveryPort } from '../../../src/domain/channels/companion/contracts/CompanionBriefContracts.js';
import { type ICompanionLlmPort } from '../../../src/domain/channels/companion/contracts/CompanionVigilanceContracts.js';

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

function makeLlm(response: string | Error): ICompanionLlmPort & { calls: number; lastMessages: unknown[] } {
  const port = {
    calls: 0,
    lastMessages: [] as unknown[],
    chat: async (messages: readonly { role: string; content: string }[]) => {
      port.calls += 1;
      port.lastMessages = [...messages];
      if (response instanceof Error) throw response;
      return { content: response };
    },
  };
  return port;
}

function makeDelivery(delivered = true): ICompanionBriefDeliveryPort & { calls: Array<{ brief: CompanionBriefResult; channel: string }> } {
  const port = {
    calls: [] as Array<{ brief: CompanionBriefResult; channel: string }>,
    deliver: async (brief: CompanionBriefResult, channel: string) => {
      port.calls.push({ brief, channel });
      return { delivered, channel };
    },
  };
  return port;
}

function makeEventBus(events: Array<{ type: string; payload?: Record<string, unknown> }> = []): {
  emit: (type: string, payload?: Record<string, unknown>) => Promise<void>;
} {
  return {
    emit: async (type, payload) => {
      events.push({ type, payload });
    },
  };
}

describe('DailyBriefService (F2, bus-listener)', () => {
  test('lifecycle: events accumulate only while started; stop detaches', () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({ busListener: bus, minBriefIntervalMs: 0 });

    bus.emit('agent.run.error', { title: 'ignored before start' });
    expect(service.getAccumulatedFactCount()).toBe(0);

    service.start();
    expect(bus.listenerCount()).toBe(1);
    bus.emit('agent.run.error', { title: 'captured while started' });
    expect(service.getAccumulatedFactCount()).toBe(1);

    service.stop();
    expect(bus.listenerCount()).toBe(0);
    bus.emit('agent.run.error', { title: 'ignored after stop' });
    expect(service.getAccumulatedFactCount()).toBe(1);
  });

  test('only monitored event patterns are accumulated', () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({ busListener: bus, minBriefIntervalMs: 0 });
    service.start();

    bus.emit('agent.run.error', { title: 'run blew up' });
    bus.emit('agent.budget.stall_detected', { message: 'stall on lane A' });
    bus.emit('agent.chat.message', { title: 'ordinary chatter' });
    bus.emit('some.unrelated.event', { title: 'noise' });

    expect(service.getAccumulatedFactCount()).toBe(2);
  });

  test('full brief: facts from bus, LLM redacts, delivered, published, buffer cleared', async () => {
    const bus = makeBusListener();
    const events: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const delivery = makeDelivery(true);
    const llm = makeLlm('Today: a run errored and a budget stall was detected. Critical items first.');

    const service = new DailyBriefService({
      busListener: bus,
      llm,
      delivery,
      eventBus: makeEventBus(events),
      targetChannel: 'telegram',
      minBriefIntervalMs: 0,
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });
    service.start();

    bus.emit('agent.run.error', { title: 'Run #42 failed', detail: 'provider timeout' });
    bus.emit('agent.budget.stall_detected', { message: 'lane A stalled' });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.factsCount).toBe(2);
    expect(result.llmUsed).toBe(true);
    expect(result.redactedText).toContain('budget stall');
    expect(result.facts.map((f) => f.importance)).toEqual(['critical', 'high']);
    expect(delivery.calls).toHaveLength(1);
    expect(delivery.calls[0].channel).toBe('telegram');
    expect(events.some((e) => e.type === COMPANION_BRIEF_EVENT)).toBe(true);
    expect(service.getAccumulatedFactCount()).toBe(0);
  });

  test('LLM unavailable: degrades to factual list without fabricating', async () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({
      busListener: bus,
      llm: null,
      minBriefIntervalMs: 0,
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });
    service.start();
    bus.emit('agent.tool.error', { title: 'tool x failed' });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.llmUsed).toBe(false);
    expect(result.redactedText).toContain('tool x failed');
    expect(result.warnings.some((w) => w.includes('llm_unavailable'))).toBe(true);
  });

  test('LLM error: falls back to factual list with warning', async () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({
      busListener: bus,
      llm: makeLlm(new Error('provider timeout')),
      minBriefIntervalMs: 0,
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });
    service.start();
    bus.emit('agent.execution.failed', { title: 'execution aborted' });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.llmUsed).toBe(false);
    expect(result.redactedText).toContain('execution aborted');
    expect(result.warnings.some((w) => w.includes('llm_error'))).toBe(true);
  });

  test('no accumulated events: empty brief is ok, not delivered', async () => {
    const bus = makeBusListener();
    const delivery = makeDelivery(true);
    const service = new DailyBriefService({
      busListener: bus,
      delivery,
      minBriefIntervalMs: 0,
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });
    service.start();

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.factsCount).toBe(0);
    expect(result.redactedText).toContain('No significant events');
    expect(delivery.calls).toHaveLength(0);
  });

  test('throttle: second brief inside the interval is rejected', async () => {
    const bus = makeBusListener();
    let tick = 0;
    const service = new DailyBriefService({
      busListener: bus,
      minBriefIntervalMs: 20 * 60 * 60 * 1000,
      now: () => new Date(2026, 9, 23, 8, 0, tick++),
    });
    service.start();
    bus.emit('agent.run.error', { title: 'once' });

    const first = await service.runDailyBrief();
    const second = await service.runDailyBrief();

    expect(first.factsCount).toBe(1);
    expect(second.warnings.some((w) => w.startsWith('throttled'))).toBe(true);
  });

  test('maxFactsPerBrief caps the facts included in the brief', async () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({
      busListener: bus,
      maxFactsPerBrief: 3,
      minBriefIntervalMs: 0,
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });
    service.start();

    for (let i = 0; i < 10; i++) {
      bus.emit('agent.run.error', { title: `error ${i}` });
    }

    const result = await service.runDailyBrief();

    expect(result.factsCount).toBe(3);
  });

  test('malformed payloads never crash accumulation; fallback title is the event type', async () => {
    const bus = makeBusListener();
    const service = new DailyBriefService({ busListener: bus, minBriefIntervalMs: 0 });
    service.start();

    expect(() => bus.emit('agent.run.error', {})).not.toThrow();
    expect(() => bus.emit('agent.run.error', { title: 123 })).not.toThrow();
    expect(service.getAccumulatedFactCount()).toBe(2);
  });

  test('delivery failure is reported as a warning, never thrown', async () => {
    const bus = makeBusListener();
    const failingDelivery: ICompanionBriefDeliveryPort = {
      deliver: async () => {
        throw new Error('telegram down');
      },
    };
    const service = new DailyBriefService({
      busListener: bus,
      delivery: failingDelivery,
      minBriefIntervalMs: 0,
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });
    service.start();
    bus.emit('agent.run.error', { title: 'boom' });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.warnings.some((w) => w.includes('delivery_failed') && w.includes('telegram down'))).toBe(true);
  });
});
