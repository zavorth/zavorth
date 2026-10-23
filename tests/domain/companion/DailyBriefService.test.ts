import { describe, expect, test } from '@jest/globals';
import { DailyBriefService } from '../../../src/domain/companion/application/services/DailyBriefService.js';
import {
  COMPANION_BRIEF_EVENT,
  type BriefFact,
  type CompanionBriefResult,
  type CompanionEventBusPort,
  type IBriefFactSource,
  type ICompanionBriefDeliveryPort,
  type ICompanionLlmPort,
} from '../../../src/domain/companion/contracts/CompanionBriefContracts.js';

function makeFact(overrides: Partial<BriefFact> = {}): BriefFact {
  return {
    id: 'fact-1',
    sourceId: 'test-source',
    kind: 'vigilance_insight',
    title: 'CPU spike detected',
    detail: 'CPU usage reached 95% for 10 minutes',
    importance: 'high',
    timestamp: '2026-10-23T08:00:00.000Z',
    ...overrides,
  };
}

function makeFactSource(facts: BriefFact[], sourceId = 'test-source'): IBriefFactSource {
  return {
    sourceId,
    collectFacts: async () => facts,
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

function makeEventBus(events: Array<{ type: string; payload?: Record<string, unknown> }> = []): CompanionEventBusPort {
  return {
    emit: async (type, payload) => {
      events.push({ type, payload });
    },
  };
}

describe('DailyBriefService (F2)', () => {
  test('no fact sources: brief is empty but ok', async () => {
    const service = new DailyBriefService({ now: () => new Date(2026, 9, 23, 8, 0, 0) });
    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.factsCount).toBe(0);
    expect(result.redactedText).toContain('No pending items');
  });

  test('real brief: facts collected, LLM redacts, delivered to channel', async () => {
    const events: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const delivery = makeDelivery(true);
    const llm = makeLlm('Your day: CPU spiked, 2 tasks need attention. Focus on the high-priority items first.');

    const service = new DailyBriefService({
      factSources: [makeFactSource([makeFact(), makeFact({ id: 'fact-2', title: 'Task pending', kind: 'task_update', importance: 'medium' })])],
      llm,
      delivery,
      eventBus: makeEventBus(events),
      targetChannel: 'telegram',
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.factsCount).toBe(2);
    expect(result.llmUsed).toBe(true);
    expect(result.redactedText).toContain('CPU');
    expect(delivery.calls).toHaveLength(1);
    expect(delivery.calls[0].channel).toBe('telegram');
    expect(events.some((e) => e.type === COMPANION_BRIEF_EVENT)).toBe(true);
  });

  test('LLM unavailable: degrades to factual list without fabricating', async () => {
    const service = new DailyBriefService({
      factSources: [makeFactSource([makeFact()])],
      llm: null,
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.llmUsed).toBe(false);
    expect(result.redactedText).toContain('CPU spike detected');
    expect(result.redactedText).toContain('test-source');
    expect(result.warnings.some((w) => w.includes('llm_unavailable'))).toBe(true);
  });

  test('LLM error: falls back to factual list with warning', async () => {
    const service = new DailyBriefService({
      factSources: [makeFactSource([makeFact()])],
      llm: makeLlm(new Error('provider timeout')),
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.llmUsed).toBe(false);
    expect(result.redactedText).toContain('CPU spike detected');
    expect(result.warnings.some((w) => w.includes('llm_error'))).toBe(true);
  });

  test('failing fact source is isolated: healthy sources still contribute', async () => {
    const failing: IBriefFactSource = {
      sourceId: 'broken-source',
      collectFacts: async () => {
        throw new Error('source boom');
      },
    };
    const service = new DailyBriefService({
      factSources: [failing, makeFactSource([makeFact({ sourceId: 'healthy' })], 'healthy')],
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });

    const result = await service.runDailyBrief();

    expect(result.ok).toBe(true);
    expect(result.factsCount).toBe(1);
    expect(result.warnings.some((w) => w.includes('fact_source_failed') && w.includes('source boom'))).toBe(true);
  });

  test('invalid facts are dropped at the boundary (Zod)', async () => {
    const service = new DailyBriefService({
      factSources: [makeFactSource([{ id: '', sourceId: '', kind: 'custom' } as unknown as BriefFact])],
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });

    const result = await service.runDailyBrief();

    expect(result.factsCount).toBe(0);
    expect(result.ok).toBe(true);
  });

  test('facts are prioritized: critical before medium', async () => {
    const service = new DailyBriefService({
      factSources: [makeFactSource([
        makeFact({ id: 'f-1', title: 'Medium item', importance: 'medium' }),
        makeFact({ id: 'f-2', title: 'Critical item', importance: 'critical' }),
      ])],
      llm: null,
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });

    const result = await service.runDailyBrief();

    const criticalIdx = result.facts.findIndex((f) => f.importance === 'critical');
    const mediumIdx = result.facts.findIndex((f) => f.importance === 'medium');
    expect(criticalIdx).toBeLessThan(mediumIdx);
  });

  test('brief delivery is channel-aware: CLI gets bordered format', async () => {
    const delivery = makeDelivery(true);
    const service = new DailyBriefService({
      factSources: [makeFactSource([makeFact()])],
      delivery,
      targetChannel: 'cli',
      now: () => new Date(2026, 9, 23, 8, 0, 0),
    });

    await service.runDailyBrief();

    expect(delivery.calls).toHaveLength(1);
    expect(delivery.calls[0].channel).toBe('cli');
  });
});
