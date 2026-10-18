import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import {
  SurfaceWidgetStore,
  WidgetStateVersionConflictError,
  WidgetStatePayloadTooLargeError,
  MAX_WIDGET_STATE_BYTES,
} from '../../../../src/domain/surface/widgets/SurfaceWidgetStore.js';

describe('SurfaceWidgetStore - Multi-Tenant State Persistence (SQLite WAL)', () => {
  let store: SurfaceWidgetStore;

  beforeEach(() => {
    store = new SurfaceWidgetStore({ dbPath: ':memory:' });
  });

  afterEach(() => {
    store.close();
  });

  it('persists and retrieves widget state with version tracking', async () => {
    const created = await store.setWidgetState({
      widgetId: 'widget-kpi-1',
      sessionId: 'session-100',
      state: { count: 42, label: 'Active Tasks' },
    });

    expect(created.widgetId).toBe('widget-kpi-1');
    expect(created.sessionId).toBe('session-100');
    expect(created.tenantId).toBe('default');
    expect(created.version).toBe(1);
    expect(created.state).toEqual({ count: 42, label: 'Active Tasks' });

    const retrieved = await store.getWidgetState('widget-kpi-1', 'session-100');
    expect(retrieved).not.toBeNull();
    expect(retrieved?.version).toBe(1);
    expect(retrieved?.state).toEqual({ count: 42, label: 'Active Tasks' });
  });

  it('enforces multi-tenant isolation across sessions and tenants', async () => {
    await store.setWidgetState({
      widgetId: 'widget-shared-id',
      sessionId: 'session-A',
      tenantId: 'tenant-1',
      state: { scope: 'tenant-1-data' },
    });

    await store.setWidgetState({
      widgetId: 'widget-shared-id',
      sessionId: 'session-A',
      tenantId: 'tenant-2',
      state: { scope: 'tenant-2-data' },
    });

    await store.setWidgetState({
      widgetId: 'widget-shared-id',
      sessionId: 'session-B',
      tenantId: 'tenant-1',
      state: { scope: 'session-B-data' },
    });

    const tenant1Record = await store.getWidgetState('widget-shared-id', 'session-A', 'tenant-1');
    const tenant2Record = await store.getWidgetState('widget-shared-id', 'session-A', 'tenant-2');
    const sessionBRecord = await store.getWidgetState('widget-shared-id', 'session-B', 'tenant-1');

    expect(tenant1Record?.state).toEqual({ scope: 'tenant-1-data' });
    expect(tenant2Record?.state).toEqual({ scope: 'tenant-2-data' });
    expect(sessionBRecord?.state).toEqual({ scope: 'session-B-data' });
  });

  it('patches existing state atomically and increments version', async () => {
    await store.setWidgetState({
      widgetId: 'widget-form',
      sessionId: 'session-1',
      state: { step: 1, name: 'Zavorth', completed: false },
    });

    const patched = await store.patchWidgetState({
      widgetId: 'widget-form',
      sessionId: 'session-1',
      patch: { step: 2, completed: true },
    });

    expect(patched.version).toBe(2);
    expect(patched.state).toEqual({
      step: 2,
      name: 'Zavorth',
      completed: true,
    });

    const stored = await store.getWidgetState('widget-form', 'session-1');
    expect(stored?.version).toBe(2);
    expect(stored?.state.step).toBe(2);
    expect(stored?.state.name).toBe('Zavorth');
  });

  it('enforces optimistic concurrency locking with expectedVersion', async () => {
    const v1 = await store.setWidgetState({
      widgetId: 'widget-counter',
      sessionId: 'session-1',
      state: { val: 10 },
    });
    expect(v1.version).toBe(1);

    // Matching expectedVersion passes
    const v2 = await store.patchWidgetState({
      widgetId: 'widget-counter',
      sessionId: 'session-1',
      patch: { val: 20 },
      expectedVersion: 1,
    });
    expect(v2.version).toBe(2);

    // Stale expectedVersion throws conflict error
    await expect(
      store.patchWidgetState({
        widgetId: 'widget-counter',
        sessionId: 'session-1',
        patch: { val: 30 },
        expectedVersion: 1, // Stale! Current is 2
      }),
    ).rejects.toThrow(WidgetStateVersionConflictError);

    await expect(
      store.setWidgetState({
        widgetId: 'widget-counter',
        sessionId: 'session-1',
        state: { val: 40 },
        expectedVersion: 1, // Stale!
      }),
    ).rejects.toThrow(WidgetStateVersionConflictError);
  });

  it('rejects state payloads exceeding the 64KB safety limit', async () => {
    const hugeString = 'x'.repeat(MAX_WIDGET_STATE_BYTES + 500);

    await expect(
      store.setWidgetState({
        widgetId: 'widget-bomb',
        sessionId: 'session-1',
        state: { payload: hugeString },
      }),
    ).rejects.toThrow(WidgetStatePayloadTooLargeError);

    await expect(
      store.patchWidgetState({
        widgetId: 'widget-bomb',
        sessionId: 'session-1',
        patch: { payload: hugeString },
      }),
    ).rejects.toThrow(WidgetStatePayloadTooLargeError);
  });

  it('lists and deletes widget states cleanly per session and tenant', async () => {
    await store.setWidgetState({
      widgetId: 'w1',
      sessionId: 'session-list',
      state: { i: 1 },
    });
    await store.setWidgetState({
      widgetId: 'w2',
      sessionId: 'session-list',
      state: { i: 2 },
    });

    const list = await store.listWidgetStates('session-list');
    expect(list).toHaveLength(2);
    expect(list.map((r) => r.widgetId)).toContain('w1');
    expect(list.map((r) => r.widgetId)).toContain('w2');

    const deleted = await store.deleteWidgetState('w1', 'session-list');
    expect(deleted).toBe(true);

    const afterList = await store.listWidgetStates('session-list');
    expect(afterList).toHaveLength(1);
    expect(afterList[0].widgetId).toBe('w2');

    const nonExistent = await store.deleteWidgetState('w1', 'session-list');
    expect(nonExistent).toBe(false);
  });
});
