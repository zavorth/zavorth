import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import {
  SurfaceWidgetStore,
  WidgetStateVersionConflictError,
  WidgetStatePayloadTooLargeError,
} from '../../../../src/domain/surface/widgets/SurfaceWidgetStore.js';

describe('SurfaceWidgetStore - Ephemeral In-Memory Spillover & Self-Healing Resilience', () => {
  let store: SurfaceWidgetStore;

  beforeEach(() => {
    store = new SurfaceWidgetStore({ dbPath: ':memory:' });
  });

  afterEach(() => {
    store.close();
  });

  it('initially operates in persistent mode (spilloverActive = false)', () => {
    expect(store.isSpillover()).toBe(false);
  });

  it('seamlessly transitions to in-memory spillover mode and maintains read/write state', async () => {
    // 1. Write state in normal mode
    await store.setWidgetState({
      widgetId: 'widget-spillover-1',
      sessionId: 'session-spillover',
      state: { counter: 1 },
    });

    const initial = await store.getWidgetState('widget-spillover-1', 'session-spillover');
    expect(initial).not.toBeNull();
    expect(initial?.state.counter).toBe(1);

    // 2. Activate in-memory spillover (simulating disk lock/corruption)
    store.activateSpillover();
    expect(store.isSpillover()).toBe(true);

    // 3. Write in spillover mode - must succeed with zero downtime
    const spilloverRecord = await store.setWidgetState({
      widgetId: 'widget-spillover-2',
      sessionId: 'session-spillover',
      state: { inMemory: true, status: 'operational' },
    });

    expect(spilloverRecord.widgetId).toBe('widget-spillover-2');
    expect(spilloverRecord.version).toBe(1);

    // 4. Read back from spillover
    const fetched = await store.getWidgetState('widget-spillover-2', 'session-spillover');
    expect(fetched).not.toBeNull();
    expect(fetched?.state.status).toBe('operational');

    // 5. Patch in spillover mode
    const patched = await store.patchWidgetState({
      widgetId: 'widget-spillover-2',
      sessionId: 'session-spillover',
      patch: { status: 'patched_in_ram' },
    });

    expect(patched.version).toBe(2);
    expect(patched.state.status).toBe('patched_in_ram');
    expect(patched.state.inMemory).toBe(true);
  });

  it('enforces optimistic concurrency control (OCC) in spillover mode', async () => {
    store.activateSpillover();

    await store.setWidgetState({
      widgetId: 'widget-occ',
      sessionId: 'session-1',
      state: { step: 1 },
    });

    // Version is now 1. Expecting version 0 must throw conflict
    await expect(
      store.setWidgetState({
        widgetId: 'widget-occ',
        sessionId: 'session-1',
        state: { step: 2 },
        expectedVersion: 0,
      }),
    ).rejects.toThrow(WidgetStateVersionConflictError);

    // Valid expectedVersion 1 must succeed
    const ok = await store.setWidgetState({
      widgetId: 'widget-occ',
      sessionId: 'session-1',
      state: { step: 2 },
      expectedVersion: 1,
    });
    expect(ok.version).toBe(2);
  });

  it('enforces payload ceiling (64KB) in spillover mode', async () => {
    store.activateSpillover();
    const huge = 'A'.repeat(70 * 1024);

    await expect(
      store.setWidgetState({
        widgetId: 'widget-huge',
        sessionId: 'session-1',
        state: { data: huge },
      }),
    ).rejects.toThrow(WidgetStatePayloadTooLargeError);
  });

  it('cleans session states in spillover mode upon session destruction', async () => {
    store.activateSpillover();

    await store.setWidgetState({
      widgetId: 'w1',
      sessionId: 'sess-delete-test',
      state: { a: 1 },
    });
    await store.setWidgetState({
      widgetId: 'w2',
      sessionId: 'sess-delete-test',
      state: { b: 2 },
    });

    expect(await store.getWidgetState('w1', 'sess-delete-test')).not.toBeNull();
    expect(await store.getWidgetState('w2', 'sess-delete-test')).not.toBeNull();

    const deleted = await store.deleteSessionStates('sess-delete-test');
    expect(deleted).toBe(2);

    expect(await store.getWidgetState('w1', 'sess-delete-test')).toBeNull();
    expect(await store.getWidgetState('w2', 'sess-delete-test')).toBeNull();
  });
});
