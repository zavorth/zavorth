import { describe, expect, it } from '@jest/globals';
import { ZavorthMemoryLearningLoopService } from '../../../../../src/domain/memory/application/ZavorthMemoryLearningLoopService.js';
import { MemoryDreamService } from '../../../../../src/domain/memory/application/dreaming/MemoryDreamService.js';
import { MemoryService } from '../../../../../src/domain/memory/infrastructure/persistence/MemoryService.js';
import { SqliteMemoryDatabase } from '../../../../../src/domain/memory/infrastructure/persistence/SqliteMemoryDatabase.js';
import {
  cosineSimilarity,
  decayFactor,
  importanceMultiplier,
  rankMemoryRows,
  type VectorSearchSeam,
} from '../../../../../src/domain/memory/application/scoring/MemoryRecallScoring.js';
import { MEMORY_RECALL_POLICY } from '../../../../../src/domain/memory/application/scoring/memoryRecallPolicy.js';

const BASE = new Date('2026-10-27T12:00:00.000Z');
const clock = () => BASE;

/** A private plane: the facts of a test never reach the plane of the operator. */
function createLoop(
  now: () => Date,
  vectorSearch?: VectorSearchSeam | null,
): ZavorthMemoryLearningLoopService {
  return new ZavorthMemoryLearningLoopService({
    now,
    memory: new MemoryService({ db: new SqliteMemoryDatabase(), now }),
    vectorSearch: vectorSearch ?? null,
  });
}

/** Deterministic vector seam for tests: text direction decides similarity. */
function fakeVectorSeam(directionFor: (text: string) => readonly number[]): {
  embedText: (text: string) => Promise<readonly number[] | null>;
} {
  return {
    embedText: async (text) => directionFor(text),
  };
}

async function seed(
  loop: ZavorthMemoryLearningLoopService,
  options: {
    key: string;
    content: string;
    sessionId: string;
    originClass: 'owner' | 'agent' | 'system' | 'untrusted';
    updatedAt: Date;
    layer?: 'session' | 'persistent';
  },
): Promise<void> {
  // The loop stores with its runtime clock; seeding historical timestamps is
  // done through the seam clock passed at construction by the caller.
  await loop.remember({
    layer: options.layer ?? 'persistent',
    key: options.key,
    content: options.content,
    userId: 'operator',
    sessionId: options.sessionId,
    source: 'seeded',
    confidence: 0.8,
    risk: 'low',
    metadata: { originClass: options.originClass },
  });
}

describe('recall ranking math (pure functions)', () => {
  it('decay: fresh entries dominate, old entries floor instead of vanishing', () => {
    const fresh = decayFactor(new Date(BASE.getTime() - 60 * 60 * 1000).toISOString(), BASE, MEMORY_RECALL_POLICY);
    const old = decayFactor(new Date(BASE.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(), BASE, MEMORY_RECALL_POLICY);
    expect(fresh).toBeGreaterThan(0.99);
    expect(old).toBeLessThan(fresh);
    expect(old).toBeGreaterThanOrEqual(MEMORY_RECALL_POLICY.decay.minimumFactor);
  });

  it('importance: recall hits, dream promotion and origin trust compound with a ceiling', () => {
    const earned = importanceMultiplier(
      { recallCount: 10, dreamPromoted: true, originClass: 'owner' },
      MEMORY_RECALL_POLICY,
    );
    const fresh = importanceMultiplier(
      { recallCount: 0, dreamPromoted: false, originClass: 'agent' },
      MEMORY_RECALL_POLICY,
    );
    const untrusted = importanceMultiplier(
      { recallCount: 0, dreamPromoted: false, originClass: 'untrusted' },
      MEMORY_RECALL_POLICY,
    );
    expect(earned).toBe(MEMORY_RECALL_POLICY.importance.maxMultiplier);
    expect(fresh).toBe(1);
    expect(untrusted).toBe(0.4);
  });

  it('rank rows: vector blends with text score and reorders', () => {
    const rows = [
      {
        id: 'text-strong', updatedAt: BASE.toISOString(), recallCount: 0, embeddingJson: null,
        originClass: 'agent' as const, dreamPromoted: false, score: 1.2,
      },
      {
        id: 'vector-strong', updatedAt: BASE.toISOString(), recallCount: 0,
        embeddingJson: JSON.stringify([1, 0]), originClass: 'agent' as const, dreamPromoted: false, score: 0.8,
      },
    ];
    // No query vector: pure text ranking, the stronger text hit wins.
    const textOnly = rankMemoryRows(rows, { queryVector: null, now: BASE });
    expect(textOnly[0].id).toBe('text-strong');
    // With a query vector close to the vector row: blended scores.
    // text-strong: 0.6 * 1.2 + 0.4 * 0 = 0.72
    // vector-strong: 0.6 * 0.8 + 0.4 * 1 = 0.88 → wins.
    const blended = rankMemoryRows(rows, { queryVector: [1, 0], now: BASE });
    expect(blended[0].id).toBe('vector-strong');
  });

  it('cosine similarity: identical vectors score 1, orthogonal score 0', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
  });
});

describe('memory recall through the real loop', () => {
  it('decay ranks the recent twin above the old twin', async () => {
    let current = BASE;
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(() => current);
    current = new Date(BASE.getTime() - 90 * 24 * 60 * 60 * 1000);
    await seed(loop, { key: 'user-preference:style', content: 'respostas curtas com evidencia', sessionId: 's1', originClass: 'agent', updatedAt: current });
    current = BASE;
    await seed(loop, { key: 'user-preference:tone', content: 'respostas curtas com evidencia', sessionId: 's2', originClass: 'agent', updatedAt: current });

    const result = await loop.search({ query: 'respostas curtas evidencia', userId: 'operator' });
    expect(result.entries).toHaveLength(2);
    expect(result.entries[0].key).toBe('user-preference:tone');
  });

  it('recall hits earn importance: a served entry outranks a fresh competitor', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock);
    await seed(loop, { key: 'user-preference:lang', content: 'answer in portuguese with evidence', sessionId: 's1', originClass: 'agent', updatedAt: BASE });
    await seed(loop, { key: 'user-preference:format', content: 'answer in bullets with evidence', sessionId: 's2', originClass: 'agent', updatedAt: BASE });

    // One targeted search touches only the lang entry.
    const targeted = await loop.search({ query: 'portuguese', userId: 'operator' });
    expect(targeted.entries).toHaveLength(1);
    expect(targeted.entries[0].key).toBe('user-preference:lang');

    // Both match "answer with evidence" now; the served one earned importance.
    const both = await loop.search({ query: 'answer evidence', userId: 'operator' });
    expect(both.entries[0].key).toBe('user-preference:lang');
  });

  it('origin trust demotes untrusted memories below agent memories', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock);
    await seed(loop, { key: 'untrusted:noise', content: 'shared deployment evidence', sessionId: 's1', originClass: 'untrusted', updatedAt: BASE });
    await seed(loop, { key: 'agent:fact', content: 'shared deployment evidence', sessionId: 's2', originClass: 'agent', updatedAt: BASE });

    const result = await loop.search({ query: 'deployment evidence', userId: 'operator' });
    expect(result.entries[0].key).toBe('agent:fact');
  });

  it('dream promotion earns the boost: promoted outranks fresh same-text competitor', async () => {
    let current = new Date(BASE.getTime() - 2 * 60 * 60 * 1000);
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(() => current);
    // Recurring session knowledge across two sessions.
    current = new Date(BASE.getTime() - 3 * 60 * 60 * 1000);
    await seed(loop, { key: 'user-preference:summaries', content: 'weekly summary preference', sessionId: 's1', originClass: 'agent', updatedAt: current, layer: 'session' });
    current = new Date(BASE.getTime() - 2 * 60 * 60 * 1000);
    await seed(loop, { key: 'user-preference:summaries', content: 'weekly summary preference', sessionId: 's2', originClass: 'agent', updatedAt: current, layer: 'session' });
    // Competitor: fresh, same topic, never promoted.
    current = BASE;
    await seed(loop, { key: 'user-preference:digest', content: 'weekly summary preference', sessionId: 's3', originClass: 'agent', updatedAt: current });

    const dream = new MemoryDreamService({ memoryLoop: loop, now: clock });
    const report = await dream.sweep();
    expect(report.promotions).toContain('user-preference:summaries');

    const result = await loop.search({ query: 'weekly summary preference', userId: 'operator' });
    expect(result.entries[0].key).toBe('user-preference:summaries');
  });
});

describe('semantic recall (vector seam live)', () => {
  it('blends the semantic channel into ranking without changing offline behavior', async () => {
    const loop = createLoop(clock, fakeVectorSeam((text) => {
      if (text.includes('evidencia')) return [0.9, 0.1];
      if (text.includes('arquivos')) return [0.1, 0.9];
      return [1, 0];
    }));
    await seed(loop, { key: 'user-preference:style', content: 'prefiro respostas com evidencia', sessionId: 's1', originClass: 'agent', updatedAt: BASE });
    await seed(loop, { key: 'user-preference:files', content: 'respostas sobre arquivos do projeto', sessionId: 's2', originClass: 'agent', updatedAt: BASE });

    // The semantic channel decides which of the two matching facts is closer.
    const result = await loop.search({ query: 'respostas', userId: 'operator' });
    expect(result.entries).toHaveLength(2);
    expect(result.entries[0].key).toBe('user-preference:style');
  });

  it('dream dedup: near-duplicate phrasings merge into one variant through the seam', async () => {
    const loop = createLoop(clock, fakeVectorSeam(() => [1, 0]));
    await loop.remember({
      layer: 'session', key: 'user-preference:answers', content: 'User prefers concise evidence.',
      userId: 'operator', sessionId: 's1', source: 'seeded',
      confidence: 0.8, risk: 'low', metadata: { originClass: 'agent' },
    });
    // Shift the clock so the second write lands at a different time.
    await loop.remember({
      layer: 'session', key: 'user-preference:answers', content: 'User prefers concise evidence with sources.',
      userId: 'operator', sessionId: 's2', source: 'seeded',
      confidence: 0.8, risk: 'low', metadata: { originClass: 'agent' },
    });

    const dream = new MemoryDreamService({
      memoryLoop: loop,
      now: clock,
      embedText: async () => [1, 0],
    });
    const report = await dream.sweep();
    expect(report.promotions).toContain('user-preference:answers');
    const persistent = await loop.listEntries('persistent', { limit: 100 });
    const promoted = persistent.find((entry) => entry.key === 'user-preference:answers');
    // Two phrasings merged into one semantic variant.
    expect(promoted?.metadata.dreamvariants).toBe(1);
  });
});
