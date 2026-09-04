import { createEmptyZavorthAppContext } from '../../../apps/zavorth-control-vite-shell/src/shell/app-context.js';
import { buildInboxEntries, filterDismissed, sortInboxEntries } from '../../../apps/zavorth-control-vite-shell/src/components/inbox/inbox-entries.js';
import { InboxStore } from '../../../apps/zavorth-control-vite-shell/src/components/inbox/inbox-store.js';

describe('inbox entries', () => {
  it('returns empty for an empty context', async () => {
    const entries = await buildInboxEntries(createEmptyZavorthAppContext(), 1000);
    expect(entries).toEqual([]);
  });

  it('aggregates approvals, cron, auth and updates sorted blocking-first', async () => {
    const context = createEmptyZavorthAppContext();
    const blockingApproval = {
      id: 'a1',
      kind: 'approval' as const,
      title: 'Deploy',
      detail: 'Needs review',
      sector: null,
      createdAt: 100,
      blocking: true,
    };
    const contextWithData = {
      ...context,
      approvals: {
        listPending: async () => [blockingApproval],
        approve: async () => true,
        dismiss: async () => true,
      },
      updates: {
        listAttention: async () => [{ id: 'u1', title: 'Update', detail: 'v2', version: '2.0.0' }],
      },
    };
    const entries = await buildInboxEntries(contextWithData, 2000);
    expect(entries.map((entry) => entry.id)).toEqual(['approval:a1', 'update:u1']);
  });

  it('sorts blocking before recent', () => {
    const sorted = sortInboxEntries([
      { id: 'b', kind: 'update', title: 'b', detail: '', sector: null, createdAt: 300, blocking: false, actionLabel: null },
      { id: 'a', kind: 'approval', title: 'a', detail: '', sector: null, createdAt: 100, blocking: true, actionLabel: null },
    ]);
    expect(sorted[0]?.id).toBe('a');
  });

  it('filters dismissed entries', () => {
    const entries = [
      { id: 'a', kind: 'approval' as const, title: 'a', detail: '', sector: null, createdAt: 1, blocking: false, actionLabel: null },
    ];
    expect(filterDismissed(entries, (id) => id === 'a')).toEqual([]);
  });

  it('InboxStore replaces, removes and notifies', () => {
    const store = new InboxStore({ now: () => 500 });
    const seen: Array<number> = [];
    store.subscribe((snapshot) => seen.push(snapshot.totalCount));
    store.replace([
      { id: 'a', kind: 'approval', title: 'a', detail: '', sector: null, createdAt: 1, blocking: true, actionLabel: null },
    ]);
    store.remove('a');
    expect(store.read().totalCount).toBe(0);
    expect(seen).toEqual([1, 0]);
  });
});
