import { describe, expect, it } from '@jest/globals';
import { ZavorthMemoryLearningLoopService } from '../../../../../src/domain/memory/application/ZavorthMemoryLearningLoopService.js';
import { MemoryDreamService } from '../../../../../src/domain/memory/application/dreaming/MemoryDreamService.js';
import { createMemoryDreamTickListener } from '../../../../../src/domain/memory/application/dreaming/MemoryDreamTickListener.js';
import { MEMORY_DREAM_POLICY } from '../../../../../src/domain/memory/application/dreaming/dreamPolicy.js';

const BASE = new Date('2026-10-27T12:00:00.000Z');

function clock(hoursAfterBase: number): () => Date {
  return () => new Date(BASE.getTime() + hoursAfterBase * 60 * 60 * 1000);
}

/** Seed one session-layer occurrence with an explicit origin and phrasing. */
async function seedSession(
  loop: ZavorthMemoryLearningLoopService,
  options: {
    key: string;
    content: string;
    sessionId: string;
    originClass: 'owner' | 'agent' | 'system' | 'untrusted';
    hoursAgo: number;
  },
): Promise<void> {
  const receipt = await loop.remember({
    layer: 'session',
    key: options.key,
    content: options.content,
    userId: 'operator',
    sessionId: options.sessionId,
    source: 'seeded',
    confidence: 0.8,
    risk: 'low',
    ttlMs: 24 * 60 * 60 * 1000,
    metadata: { originClass: options.originClass, seededAtHoursAgo: options.hoursAgo },
  });
  expect(receipt.decision).toBe('accepted_session_only');
}

describe('memory origin classification', () => {
  it('classifies writes by source, identity and explicit override, failing closed', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock(0));

    await loop.remember({
      layer: 'session', key: 'agent:learned', content: 'learned via os',
      userId: 'operator', source: 'adaptive-learning-os',
    });
    await loop.remember({
      layer: 'session', key: 'owner:said', content: 'user said',
      userId: 'operator', source: 'conversation',
    });
    await loop.remember({
      layer: 'session', key: 'system:thing', content: 'no identity',
      source: 'unknown-pipeline',
    });
    await loop.remember({
      layer: 'session', key: 'ext:thing', content: 'from outside',
      userId: 'operator', source: 'external-channel',
    });
    await loop.remember({
      layer: 'session', key: 'odd:thing', content: 'unrecognized',
      userId: 'operator', source: 'who-knows',
    });

    const entries = await loop.listEntries('session', { limit: 100 });
    const byKey = new Map(entries.map((entry) => [entry.key, entry.originClass]));
    expect(byKey.get('agent:learned')).toBe('agent');
    expect(byKey.get('owner:said')).toBe('owner');
    expect(byKey.get('system:thing')).toBe('system');
    expect(byKey.get('ext:thing')).toBe('untrusted');
    expect(byKey.get('odd:thing')).toBe('untrusted');
  });

  it('listEntries respects the layer and the since bound', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock(0));
    await seedSession(loop, { key: 'recent:one', content: 'a', sessionId: 's1', originClass: 'agent', hoursAgo: 1 });
    const since = new Date(BASE.getTime() + 2 * 60 * 60 * 1000).toISOString();
    const filtered = await loop.listEntries('session', { sinceIso: since, limit: 100 });
    expect(filtered).toHaveLength(0);
    const all = await loop.listEntries('session', { limit: 100 });
    expect(all).toHaveLength(1);
  });
});

describe('memory dream sweep', () => {
  it('promotes recurring agent knowledge with provenance and dream metadata', async () => {
    let current = BASE;
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(() => current);
    const seed = (hoursAgo: number, content: string, sessionId: string): Promise<unknown> => {
      current = new Date(BASE.getTime() - hoursAgo * 60 * 60 * 1000);
      return loop.remember({
        layer: 'session',
        key: 'user-preference:response-style',
        content,
        userId: 'operator',
        sessionId,
        source: 'adaptive-learning-os',
        confidence: 0.8,
        risk: 'low',
        ttlMs: 24 * 60 * 60 * 1000,
        metadata: { originClass: 'agent' as const },
      });
    };
    await seed(30, 'User prefers concise evidence.', 's1');
    await seed(10, 'User prefers concise evidence.', 's2');
    await seed(1, 'User prefers concise evidence with sources.', 's3');

    const dream = new MemoryDreamService({ memoryLoop: loop, now: () => BASE });
    const report = await dream.sweep();

    expect(report.promotions).toContain('user-preference:response-style');
    expect(report.candidates[0].occurrences).toBe(3);
    expect(report.candidates[0].promotable).toBe(true);

    const persistent = await loop.listEntries('persistent', { limit: 100 });
    const promoted = persistent.find((entry) => entry.key === 'user-preference:response-style');
    expect(promoted).toBeDefined();
    expect(promoted!.originClass).toBe('agent');
    expect(promoted!.metadata.promotedFromSession).toBe(true);
    expect(promoted!.metadata.dreamoccurrences).toBe(3);
    // Mechanical consolidation keeps the freshest phrasing.
    expect(promoted!.content).toBe('User prefers concise evidence with sources.');
  });

  it('blocks system and untrusted origins even with recurrence, and fails closed on score', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock(0));
    for (const sessionId of ['s1', 's2', 's3']) {
      await seedSession(loop, { key: 'system:stat', content: 'internal stat', sessionId, originClass: 'system', hoursAgo: 1 });
      await seedSession(loop, { key: 'ext:noise', content: 'outside noise', sessionId, originClass: 'untrusted', hoursAgo: 1 });
    }
    await seedSession(loop, { key: 'agent:once', content: 'seen once', sessionId: 's1', originClass: 'agent', hoursAgo: 1 });

    const dream = new MemoryDreamService({ memoryLoop: loop, now: clock(0) });
    const report = await dream.sweep();

    expect(report.promotions).toHaveLength(0);
    expect(report.blockedByOrigin).toContain('system:stat');
    expect(report.blockedByOrigin).toContain('ext:noise');
    const persistent = await loop.listEntries('persistent', { limit: 100 });
    expect(persistent).toHaveLength(0);
  });

  it('is idempotent: a promoted fact is durable and a second sweep promotes nothing', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock(0));
    await seedSession(loop, { key: 'user-preference:tone', content: 'direct tone', sessionId: 's1', originClass: 'agent', hoursAgo: 5 });
    await seedSession(loop, { key: 'user-preference:tone', content: 'direct tone', sessionId: 's2', originClass: 'agent', hoursAgo: 4 });

    const dream = new MemoryDreamService({ memoryLoop: loop, now: clock(0) });
    const first = await dream.sweep();
    expect(first.promotions).toContain('user-preference:tone');

    // One path: the promotion is the transition of the fact itself, so the
    // fact leaves the session layer instead of growing a durable twin.
    const persistent = await loop.listEntries('persistent', { limit: 100 });
    const session = await loop.listEntries('session', { limit: 100 });
    expect(persistent.some((entry) => entry.key === 'user-preference:tone')).toBe(true);
    expect(session.some((entry) => entry.key === 'user-preference:tone')).toBe(false);

    const second = await dream.sweep();
    expect(second.promotions).toHaveLength(0);
  });

  it('uses an injected consolidator to merge phrasing variants', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock(0));
    await seedSession(loop, { key: 'user-preference:format', content: 'Use bullet lists.', sessionId: 's1', originClass: 'agent', hoursAgo: 20 });
    await seedSession(loop, { key: 'user-preference:format', content: 'Answer in bullets with sources.', sessionId: 's2', originClass: 'agent', hoursAgo: 2 });

    const merged = 'The user prefers bullet-list answers with sources.';
    const dream = new MemoryDreamService({
      memoryLoop: loop,
      now: clock(0),
      consolidator: (variants) => {
        expect(variants.length).toBe(2);
        return merged;
      },
    });
    const report = await dream.sweep();

    expect(report.consolidationMode).toBe('consolidator');
    const persistent = await loop.listEntries('persistent', { limit: 100 });
    expect(persistent.find((entry) => entry.key === 'user-preference:format')?.content).toBe(merged);
  });

  it('honors the data policy: weights and thresholds gate promotion', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock(0));
    await seedSession(loop, { key: 'user-preference:lang', content: 'answer in portuguese', sessionId: 's1', originClass: 'agent', hoursAgo: 1 });
    await seedSession(loop, { key: 'user-preference:lang', content: 'answer in portuguese', sessionId: 's1b', originClass: 'agent', hoursAgo: 1 });

    const dream = new MemoryDreamService({
      memoryLoop: loop,
      now: clock(0),
      policy: {
        ...MEMORY_DREAM_POLICY,
        thresholds: { ...MEMORY_DREAM_POLICY.thresholds, minScore: 2 },
      },
    });
    const report = await dream.sweep();
    expect(report.promotions).toHaveLength(0);
  });
});

describe('memory dream tick listener', () => {
  it('sweeps on the first tick, stays quiet inside the interval, and sweeps again after it', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock(0));
    await seedSession(loop, { key: 'user-preference:cadence', content: 'weekly reports', sessionId: 's1', originClass: 'agent', hoursAgo: 1 });
    await seedSession(loop, { key: 'user-preference:cadence', content: 'weekly reports', sessionId: 's2', originClass: 'agent', hoursAgo: 1 });

    const listener = createMemoryDreamTickListener({ memoryLoop: loop, sweepIntervalHours: 6 });

    await listener(BASE);
    let persistent = await loop.listEntries('persistent', { limit: 100 });
    expect(persistent.some((entry) => entry.key === 'user-preference:cadence')).toBe(true);

    // Inside the interval: no new sweep, and a fresh seed must NOT promote.
    await seedSession(loop, { key: 'user-preference:another', content: 'something else', sessionId: 's3', originClass: 'agent', hoursAgo: 1 });
    await seedSession(loop, { key: 'user-preference:another', content: 'something else', sessionId: 's4', originClass: 'agent', hoursAgo: 1 });
    await listener(new Date(BASE.getTime() + 2 * 60 * 60 * 1000));
    persistent = await loop.listEntries('persistent', { limit: 100 });
    expect(persistent.some((entry) => entry.key === 'user-preference:another')).toBe(false);

    await listener(new Date(BASE.getTime() + 7 * 60 * 60 * 1000));
    persistent = await loop.listEntries('persistent', { limit: 100 });
    expect(persistent.some((entry) => entry.key === 'user-preference:another')).toBe(true);

    const state = persistent.find((entry) => entry.key === MEMORY_DREAM_POLICY.stateKey);
    expect(state?.originClass).toBe('system');
  });
});
