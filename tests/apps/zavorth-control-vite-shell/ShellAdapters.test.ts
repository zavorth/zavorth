import { createRuntimeApprovalsAdapter, mapRawApproval } from '../../../apps/zavorth-control-vite-shell/src/shell/adapters.js';

describe('mapRawApproval', () => {
  it('maps a full approval record', () => {
    const item = mapRawApproval(
      { id: 'p1', kind: 'permission', title: 'Run tests', detail: 'npm test', sector: 'terminal', blocking: true, createdAt: 123 },
      0,
      999,
    );
    expect(item).toMatchObject({ id: 'p1', kind: 'approval', title: 'Run tests', sector: 'terminal', blocking: true, createdAt: 123 });
  });

  it('falls back safely on malformed payloads', () => {
    expect(mapRawApproval(null, 3, 999)).toBeNull();
    expect(mapRawApproval('nope', 3, 999)).toBeNull();
    const fallback = mapRawApproval({}, 3, 999);
    expect(fallback?.id).toBe('approval-3');
    expect(fallback?.blocking).toBe(true);
  });

  it('rejects unknown sectors and maps risk kinds', () => {
    const item = mapRawApproval({ id: 'r1', kind: 'risk', sector: 'elsewhere' }, 0, 1);
    expect(item?.kind).toBe('risk');
    expect(item?.sector).toBeNull();
  });
});

describe('createRuntimeApprovalsAdapter', () => {
  it('lists, approves and dismisses without throwing', async () => {
    const decided: Array<Record<string, string>> = [];
    const adapter = createRuntimeApprovalsAdapter(
      () => [{ id: 'a1', title: 'Deploy', kind: 'task' }],
      { decide: async (input) => { decided.push({ ...input }); return { ok: true }; } },
      () => 1000,
    );
    const pending = await adapter.listPending();
    expect(pending).toHaveLength(1);
    await expect(adapter.approve('a1')).resolves.toBe(true);
    expect(decided[0]).toMatchObject({ id: 'a1', kind: 'task', decision: 'approve' });
    await expect(adapter.dismiss('missing')).resolves.toBe(true);
  });

  it('returns empty when the reader throws and false when decide fails', async () => {
    const adapter = createRuntimeApprovalsAdapter(
      () => { throw new Error('bridge down'); },
      { decide: async () => { throw new Error('denied'); } },
    );
    await expect(adapter.listPending()).resolves.toEqual([]);
    await expect(adapter.approve('x')).resolves.toBe(false);
  });
});
