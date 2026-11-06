import {
  decideMemoryGarbageCollection,
  MEMORY_GC_IDLE_DAYS,
  type MemoryGcFact,
} from '../../src/domain/memory/domain/doctor/MemoryGarbageCollection.js';

const NOW = new Date('2026-05-01T00:00:00.000Z');

const daysAgo = (days: number): string =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

const fact = (overrides: Partial<MemoryGcFact> & { id: number }): MemoryGcFact => ({
  scopeId: 'profile:p1@profile',
  level: 'profile',
  createdAt: daysAgo(120),
  updatedAt: daysAgo(120),
  lastRecalledAt: null,
  ...overrides,
});

const staleIds = (facts: readonly MemoryGcFact[]): number[] =>
  decideMemoryGarbageCollection(facts, NOW)
    .filter((verdict) => verdict.stale)
    .map((verdict) => verdict.id);

describe('The garbage collector (a fact nobody uses leaves the shared scope, recoverable)', () => {
  it('reports the window every fact was measured against', () => {
    expect(MEMORY_GC_IDLE_DAYS).toBe(90);
  });

  it('demotes a personal fact nothing has used for the whole window', () => {
    expect(staleIds([fact({ id: 1 })])).toEqual([1]);
  });

  it('keeps a personal fact that was served recently', () => {
    expect(staleIds([fact({ id: 1, lastRecalledAt: daysAgo(10) })])).toEqual([]);
  });

  it('keeps a personal fact that was rewritten recently', () => {
    expect(staleIds([fact({ id: 1, updatedAt: daysAgo(5) })])).toEqual([]);
  });

  it('keeps a fact the operator wrote only last week', () => {
    expect(staleIds([fact({ id: 1, createdAt: daysAgo(7), updatedAt: daysAgo(7) })])).toEqual([]);
  });

  it('keeps the most recent use, whichever kind it was', () => {
    // The write is old, the serve is older still: the write is the last use.
    expect(
      staleIds([
        fact({ id: 1, createdAt: daysAgo(200), updatedAt: daysAgo(150), lastRecalledAt: daysAgo(190) }),
      ]),
    ).toEqual([1]);
    // The serve is newer than the write: the serve is the last use.
    expect(
      staleIds([
        fact({ id: 1, createdAt: daysAgo(200), updatedAt: daysAgo(150), lastRecalledAt: daysAgo(20) }),
      ]),
    ).toEqual([]);
  });

  it('leaves a fact of a project alone: it belongs to the project, not to the shared scope', () => {
    expect(
      staleIds([fact({ id: 1, scopeId: 'project:p1/proj-api@anchor', level: 'anchor' })]),
    ).toEqual([]);
  });

  it('leaves a fact it cannot date alone, because a guess must not demote a fact', () => {
    expect(
      staleIds([fact({ id: 1, createdAt: 'not a date', updatedAt: 'not a date' })]),
    ).toEqual([]);
    expect(staleIds([fact({ id: 2, createdAt: daysAgo(200), updatedAt: 'not a date' })])).toEqual(
      [],
    );
  });

  it('measures the days it reports, so a surface can state them', () => {
    const verdicts = decideMemoryGarbageCollection(
      [fact({ id: 1, createdAt: daysAgo(100), updatedAt: daysAgo(40) })],
      NOW,
    );

    expect(verdicts[0]).toEqual({
      id: 1,
      scopeId: 'profile:p1@profile',
      stale: false,
      idleDays: 40,
      ageDays: 100,
    });
  });
});
