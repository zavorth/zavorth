import { describe, expect, test } from '@jest/globals';
import { CompanionVigilanceService } from '../../../src/domain/channels/companion/application/services/CompanionVigilanceService.js';
import {
  COMPANION_EVENT_CYCLE,
  VigilanceCycleError,
  type CompanionEventBusPort,
  type ICompanionApprovalPort,
  type ICompanionLlmPort,
  type IVigilanceSource,
  type VigilanceSignal,
} from '../../../src/domain/channels/companion/contracts/CompanionVigilanceContracts.js';

function makeSignal(overrides: Partial<VigilanceSignal> = {}): VigilanceSignal {
  return {
    id: 'sig-1',
    sourceId: 'test-source',
    kind: 'connector',
    summary: 'New high-priority email arrived',
    riskClass: 'low',
    collectedAt: '2026-10-22T10:00:00.000Z',
    ...overrides,
  };
}

function makeSource(signals: VigilanceSignal[], sourceId = 'test-source'): IVigilanceSource {
  return {
    sourceId,
    collect: async () => signals,
  };
}

function makeLlm(response: string | Error): ICompanionLlmPort & { calls: number } {
  const port = {
    calls: 0,
    chat: async () => {
      port.calls += 1;
      if (response instanceof Error) throw response;
      return { content: response };
    },
  };
  return port;
}

function makeApproval(calls: Array<Record<string, unknown>> = []): ICompanionApprovalPort {
  return {
    requestApproval: async (request) => {
      calls.push(request as unknown as Record<string, unknown>);
      return { permissionId: `perm-${calls.length}`, status: 'pending' };
    },
  };
}

function makeEventBus(events: Array<{ type: string; payload?: Record<string, unknown> }> = []): CompanionEventBusPort {
  return {
    emit: async (type, payload) => {
      events.push({ type, payload });
    },
  };
}

function fixedNow(): () => Date {
  let tick = 0;
  return () => {
    tick += 1;
    return new Date(2026, 9, 22, 10, 0, tick);
  };
}

const VALID_ASK_PAYLOAD = JSON.stringify({
  insights: [
    {
      decision: 'ask',
      title: 'Approve calendar hold',
      reason: 'Conflicting meeting requires a decision',
      suggestedTool: 'calendar_event',
      suggestedArgs: { action: 'hold' },
      sourceId: 'test-source',
    },
  ],
});

describe('CompanionVigilanceService (F0)', () => {
  test('no sources: cycle is a no-op and never touches the LLM', async () => {
    const llm = makeLlm(VALID_ASK_PAYLOAD);
    const service = new CompanionVigilanceService({ llm, now: fixedNow() });

    const result = await service.runVigilanceCycle();

    expect(result.ok).toBe(true);
    expect(result.skipped).toBe('no_sources');
    expect(llm.calls).toBe(0);
    expect(result.insights).toHaveLength(0);
  });

  test('real cycle: sensitive signal becomes an unapproved pending decision and publishes events', async () => {
    const approvalCalls: Array<Record<string, unknown>> = [];
    const events: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const service = new CompanionVigilanceService({
      sources: [makeSource([makeSignal()])],
      llm: makeLlm(VALID_ASK_PAYLOAD),
      approval: makeApproval(approvalCalls),
      eventBus: makeEventBus(events),
      now: fixedNow(),
    });

    const result = await service.runVigilanceCycle();

    expect(result.ok).toBe(true);
    expect(result.skipped).toBeNull();
    expect(result.asked).toBe(1);
    expect(result.told).toBe(0);
    expect(result.insights[0].decision).toBe('ask');
    expect(result.insights[0].permissionId).toBe('perm-1');
    expect(approvalCalls).toHaveLength(1);
    expect(events.some((e) => e.type === COMPANION_EVENT_CYCLE && e.payload?.kind === 'ask')).toBe(true);
    expect(events.some((e) => e.type === COMPANION_EVENT_CYCLE && e.payload?.kind === 'cycle')).toBe(true);
  });

  test('tell insights publish to the brief without any approval', async () => {
    const approvalCalls: Array<Record<string, unknown>> = [];
    const events: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const payload = JSON.stringify({
      insights: [{ decision: 'tell', title: 'Weekly digest ready', reason: 'Aggregated activity' }],
    });
    const service = new CompanionVigilanceService({
      sources: [makeSource([makeSignal()])],
      llm: makeLlm(payload),
      approval: makeApproval(approvalCalls),
      eventBus: makeEventBus(events),
      now: fixedNow(),
    });

    const result = await service.runVigilanceCycle();

    expect(result.told).toBe(1);
    expect(result.asked).toBe(0);
    expect(approvalCalls).toHaveLength(0);
  });

  test('self-throttles: second cycle within the interval is skipped and does not call the LLM', async () => {
    const llm = makeLlm(VALID_ASK_PAYLOAD);
    const service = new CompanionVigilanceService({
      sources: [makeSource([makeSignal()])],
      llm,
      minCycleIntervalMs: 60 * 60 * 1000,
      now: fixedNow(),
    });

    const first = await service.runVigilanceCycle();
    const second = await service.runVigilanceCycle();

    expect(first.skipped).toBeNull();
    expect(second.skipped).toBe('throttled');
    expect(llm.calls).toBe(1);
  });

  test('LLM unavailable: fails fast with a typed error (no silent fallback)', async () => {
    const service = new CompanionVigilanceService({
      sources: [makeSource([makeSignal()])],
      llm: null,
      now: fixedNow(),
    });

    await expect(service.runVigilanceCycle()).rejects.toMatchObject({
      name: 'VigilanceCycleError',
      code: 'LLM_UNAVAILABLE',
    });
    await expect(service.runVigilanceCycle()).rejects.toBeInstanceOf(VigilanceCycleError);
  });

  test('invalid LLM payload: cycle reports invalid_payload without crashing', async () => {
    const service = new CompanionVigilanceService({
      sources: [makeSource([makeSignal()])],
      llm: makeLlm('not json at all'),
      now: fixedNow(),
    });

    const result = await service.runVigilanceCycle();

    expect(result.ok).toBe(false);
    expect(result.skipped).toBe('invalid_payload');
    expect(result.insights).toHaveLength(0);
  });

  test('"ask" without an approval port downgrades to "tell" with a warning (never executes)', async () => {
    const events: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const service = new CompanionVigilanceService({
      sources: [makeSource([makeSignal()])],
      llm: makeLlm(VALID_ASK_PAYLOAD),
      approval: null,
      eventBus: makeEventBus(events),
      now: fixedNow(),
    });

    const result = await service.runVigilanceCycle();

    expect(result.asked).toBe(0);
    expect(result.told).toBe(1);
    expect(result.warnings.some((w) => w.includes('ask_downgraded_to_tell'))).toBe(true);
    expect(events.some((e) => e.type === COMPANION_EVENT_CYCLE && e.payload?.kind === 'tell')).toBe(true);
  });

  test('a failing source is isolated: healthy sources still contribute, failure is surfaced as a warning', async () => {
    const failing: IVigilanceSource = {
      sourceId: 'broken-source',
      collect: async () => {
        throw new Error('connector boom');
      },
    };
    const service = new CompanionVigilanceService({
      sources: [failing, makeSource([makeSignal({ id: 'sig-2', sourceId: 'healthy' })], 'healthy')],
      llm: makeLlm(VALID_ASK_PAYLOAD),
      now: fixedNow(),
    });

    const result = await service.runVigilanceCycle();

    expect(result.ok).toBe(true);
    expect(result.signalsCollected).toBe(1);
    expect(result.warnings.some((w) => w.includes('source_failed') && w.includes('connector boom'))).toBe(true);
  });

  test('invalid signals are dropped at the boundary (Zod), leading to no_signals when nothing valid remains', async () => {
    const service = new CompanionVigilanceService({
      sources: [makeSource([{ id: '', sourceId: '', kind: 'connector' } as unknown as VigilanceSignal])],
      llm: makeLlm(VALID_ASK_PAYLOAD),
      now: fixedNow(),
    });

    const result = await service.runVigilanceCycle();

    expect(result.skipped).toBe('no_signals');
    expect(result.ok).toBe(true);
  });

  test('health summary reflects cycles and registered sources', async () => {
    const service = new CompanionVigilanceService({
      sources: [makeSource([makeSignal()])],
      llm: makeLlm(VALID_ASK_PAYLOAD),
      now: fixedNow(),
    });

    await service.runVigilanceCycle();
    const health = service.getHealthSummary();

    expect(health.cyclesRun).toBe(1);
    expect(health.lastStatus).toBe('ok');
    expect(health.registeredSourceIds).toContain('test-source');
  });
});
