import { describe, expect, it } from 'vitest';
import { buildGlobalSearchIndex, searchGlobalItems } from './dashboard-global-search';

describe('global dashboard search', () => {
  it('indexes live entities across dashboard domains', () => {
    const items = buildGlobalSearchIndex({
      zavorthControl: { snapshot: { runs: [{ id: 'run-1', title: 'Review repo', status: 'done' }] } },
      receipts: { cards: [{ id: 'receipt-1', title: 'Review receipt', integrity: { state: 'verified' } }] },
      channelMesh: { entries: [{ id: 'telegram', label: 'Telegram', readiness: 'ready' }] },
      scheduledTasks: { tasks: [{ id: 'job-1', status: 'active' }] },
      memoryFacts: { facts: [{ id: 'fact-1', key: 'workspace', content: 'Zavorth' }] },
    });
    expect(items).toHaveLength(5);
    expect(searchGlobalItems(items, 'receipt verified')[0]?.id).toBe('receipt-1');
  });
});
