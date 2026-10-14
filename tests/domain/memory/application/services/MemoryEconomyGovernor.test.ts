import { describe, expect, it } from '@jest/globals';
import { MemoryEconomyGovernor } from '../../../../../src/domain/memory/application/services/MemoryEconomyGovernor.js';
import type { MemoryEconomyItem } from '../../../../../src/contracts/memory/MemoryEconomyContract.js';

describe('MemoryEconomyGovernor (F21.4)', () => {
  const fixedNow = new Date('2026-09-18T10:00:00.000Z');
  const fixedClock = () => fixedNow;

  it('retains all items when comfortably within budget', () => {
    const governor = new MemoryEconomyGovernor({ clock: fixedClock });
    const items: MemoryEconomyItem[] = [
      {
        key: 'pref-theme',
        value: 'dark',
        trustScore: 0.9,
        relevanceScore: 0.8,
        lastRecalledAt: '2026-09-18T09:30:00.000Z',
        tokenCost: 5,
      },
      {
        key: 'pref-language',
        value: 'typescript',
        trustScore: 0.95,
        relevanceScore: 0.9,
        lastRecalledAt: '2026-09-18T09:45:00.000Z',
        tokenCost: 10,
      },
    ];

    const result = governor.evaluateEconomy(items);

    expect(result.retainedCount).toBe(2);
    expect(result.archivedCount).toBe(0);
    expect(result.receipt.tokensReclaimed).toBe(0);
    expect(result.receipt.operation).toBe('memory.forget.economic');
    expect(result.receipt.signature).toHaveLength(64);
  });

  it('evicts low-density items to cold archive when token budget is constrained', () => {
    const governor = new MemoryEconomyGovernor({ clock: fixedClock });
    const items: MemoryEconomyItem[] = [
      {
        key: 'high-utility-compact',
        value: 'Zero any type policy',
        trustScore: 1.0,
        relevanceScore: 1.0,
        lastRecalledAt: '2026-09-18T09:59:00.000Z',
        tokenCost: 10,
      },
      {
        key: 'low-utility-verbose',
        value: 'A very verbose historical narrative log about a minor deprecated build event from months ago that occupies many tokens',
        trustScore: 0.2,
        relevanceScore: 0.1,
        lastRecalledAt: '2026-01-01T00:00:00.000Z',
        tokenCost: 100,
      },
    ];

    // Constrain budget to 50 tokens
    const result = governor.evaluateEconomy(items, { maxTotalTokens: 50 });

    expect(result.retainedCount).toBe(1);
    expect(result.archivedCount).toBe(1);
    expect(result.retainedItems[0].key).toBe('high-utility-compact');
    expect(result.archivedItems[0].key).toBe('low-utility-verbose');
    expect(result.receipt.archivedKeys).toEqual(['low-utility-verbose']);
    expect(result.receipt.tokensReclaimed).toBe(100);
    expect(result.evaluations.find((e) => e.item.key === 'low-utility-verbose')?.decision).toBe('archive');
  });

  it('evicts items when max entries ceiling is reached', () => {
    const governor = new MemoryEconomyGovernor({ clock: fixedClock });
    const items: MemoryEconomyItem[] = [
      {
        key: 'item-1',
        value: 'first entry',
        trustScore: 0.9,
        relevanceScore: 0.9,
        lastRecalledAt: '2026-09-18T09:00:00.000Z',
        tokenCost: 5,
      },
      {
        key: 'item-2',
        value: 'second entry',
        trustScore: 0.8,
        relevanceScore: 0.8,
        lastRecalledAt: '2026-09-18T09:00:00.000Z',
        tokenCost: 5,
      },
      {
        key: 'item-3',
        value: 'third entry lower score',
        trustScore: 0.4,
        relevanceScore: 0.3,
        lastRecalledAt: '2026-09-18T09:00:00.000Z',
        tokenCost: 5,
      },
    ];

    const result = governor.evaluateEconomy(items, { maxEntries: 2 });

    expect(result.retainedCount).toBe(2);
    expect(result.archivedCount).toBe(1);
    expect(result.archivedItems[0].key).toBe('item-3');
    expect(result.evaluations.find((e) => e.item.key === 'item-3')?.reason).toContain('Max entries limit');
  });

  it('computes exponential half-life recency decay accurately', () => {
    const governor = new MemoryEconomyGovernor({
      clock: fixedClock,
      halfLifeDays: 30,
    });

    const thirtyDaysAgo = new Date(fixedNow.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const items: MemoryEconomyItem[] = [
      {
        key: 'recent-item',
        value: 'value',
        trustScore: 1.0,
        relevanceScore: 1.0,
        lastRecalledAt: fixedNow.toISOString(),
        tokenCost: 10,
      },
      {
        key: 'decayed-item',
        value: 'value',
        trustScore: 1.0,
        relevanceScore: 1.0,
        lastRecalledAt: thirtyDaysAgo,
        tokenCost: 10,
      },
    ];

    const result = governor.evaluateEconomy(items);
    const recentEval = result.evaluations.find((e) => e.item.key === 'recent-item');
    const decayedEval = result.evaluations.find((e) => e.item.key === 'decayed-item');

    expect(recentEval?.recencyFactor).toBe(1.0);
    // After 1 half-life (30 days), recency factor should be approximately 0.5
    expect(decayedEval?.recencyFactor).toBeCloseTo(0.5, 2);
    expect(recentEval!.utilityDensity).toBeGreaterThan(decayedEval!.utilityDensity);
  });

  it('archives low density items asynchronously with archiveLowDensity', async () => {
    const governor = new MemoryEconomyGovernor({ clock: fixedClock });
    const items: MemoryEconomyItem[] = [
      {
        key: 'ancient-fact',
        value: 'something forgotten',
        trustScore: 0.1,
        relevanceScore: 0.1,
        lastRecalledAt: '2020-01-01T00:00:00.000Z',
        tokenCost: 20,
      },
    ];

    const result = await governor.archiveLowDensity(items, { maxTotalTokens: 5 });

    expect(result.archivedCount).toBe(1);
    expect(result.retainedCount).toBe(0);
    expect(result.receipt.tokensReclaimed).toBe(20);
    expect(result.receipt.archivedKeys).toContain('ancient-fact');
  });
});
