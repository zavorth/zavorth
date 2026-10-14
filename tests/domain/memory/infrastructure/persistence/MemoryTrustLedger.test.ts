import { MemoryTrustLedger } from '../../../../../src/domain/memory/infrastructure/persistence/MemoryTrustLedger.js';

describe('MemoryTrustLedger (Phase 19 - F19.2)', () => {
  const fixedNow = new Date('2026-09-18T12:00:00.000Z');

  it('provides neutral-first trust (0.50) for unrecorded memories without bias', async () => {
    const ledger = new MemoryTrustLedger({ clock: () => fixedNow });
    const entry = await ledger.getTrust('brand-new-memory');

    expect(entry.memoryKey).toBe('brand-new-memory');
    expect(entry.trustScore).toBe(0.5);
    expect(entry.recallCount).toBe(0);
    expect(entry.helpfulCount).toBe(0);
    expect(entry.unhelpfulCount).toBe(0);
    expect(entry.queryHashes).toHaveLength(0);
  });

  it('increments recall count and registers unique query hashes', async () => {
    const ledger = new MemoryTrustLedger({ clock: () => fixedNow });

    await ledger.recordRecall('fact-1', 'query:database');
    await ledger.recordRecall('fact-1', 'query:database'); // duplicate query
    const updated = await ledger.recordRecall('fact-1', 'query:sharding'); // new query

    expect(updated.recallCount).toBe(3);
    expect(updated.queryHashes).toHaveLength(2);
    expect(updated.lastRecalledAt).toBe(fixedNow.toISOString());
  });

  it('reinforces trust on grounded feedback (+0.05 up to 1.0)', async () => {
    const ledger = new MemoryTrustLedger({ clock: () => fixedNow });

    const step1 = await ledger.recordGrounded('valuable-fact');
    expect(step1.trustScore).toBe(0.55);
    expect(step1.helpfulCount).toBe(1);

    // Apply multiple reinforcements
    for (let i = 0; i < 15; i++) {
      await ledger.recordGrounded('valuable-fact');
    }

    const maxEntry = await ledger.getTrust('valuable-fact');
    expect(maxEntry.trustScore).toBe(1.0); // Capped at 1.0
  });

  it('penalizes trust on unhelpful feedback (-0.10 down to 0.0)', async () => {
    const ledger = new MemoryTrustLedger({ clock: () => fixedNow });

    const step1 = await ledger.recordUnhelpful('outdated-fact');
    expect(step1.trustScore).toBe(0.4);
    expect(step1.unhelpfulCount).toBe(1);

    for (let i = 0; i < 10; i++) {
      await ledger.recordUnhelpful('outdated-fact');
    }

    const minEntry = await ledger.getTrust('outdated-fact');
    expect(minEntry.trustScore).toBe(0.0); // Bounded at 0.0
  });

  it('allows listing and purging entries', async () => {
    const ledger = new MemoryTrustLedger({ clock: () => fixedNow });

    await ledger.recordGrounded('key-a');
    await ledger.recordGrounded('key-b');

    const all = await ledger.listAll();
    expect(all).toHaveLength(2);

    const purged = await ledger.purge('key-a');
    expect(purged).toBe(true);

    const remaining = await ledger.listAll();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].memoryKey).toBe('key-b');
  });
});
