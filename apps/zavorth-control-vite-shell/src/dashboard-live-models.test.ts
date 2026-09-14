import { describe, expect, it } from 'vitest';
import { buildHealthSnapshot, readArray } from './dashboard-live-models';

describe('dashboard live models', () => {
  it('reads arrays from supported runtime envelopes', () => {
    expect(readArray({ data: { channels: [{ id: 'web' }] } }, ['channels'])).toHaveLength(1);
    expect(readArray({ snapshot: { tasks: [{ id: 'job-1' }] } }, ['tasks'])).toHaveLength(1);
  });

  it('marks protected runtime as blocked and unsafe to operate', () => {
    const snapshot = buildHealthSnapshot({ runtime: { live: false, authRequired: true } });
    expect(snapshot.state).toBe('protected');
    expect(snapshot.overall).toBe('blocked');
    expect(snapshot.safeToOperate).toBe(false);
  });

  it('marks a connected runtime with realtime and published data as ready', () => {
    const snapshot = buildHealthSnapshot({
      generatedAt: new Date().toISOString(),
      runtime: { live: true, authRequired: false },
      channels: { channels: [{ id: 'web' }] },
      scheduledTasks: { tasks: [{ id: 'job-1' }] },
      receipts: { receipts: [{ id: 'receipt-1' }] },
      realtime: { connected: true, lastEventAt: new Date().toISOString(), lastError: null },
    });
    expect(snapshot.state).toBe('live');
    expect(snapshot.overall).toBe('ready');
    expect(snapshot.safeToOperate).toBe(true);
  });

  it('marks a silent realtime stream as stale and unsafe', () => {
    const snapshot = buildHealthSnapshot({
      runtime: { live: true, authRequired: false },
      realtime: { connected: true, lastEventAt: '2020-01-01T00:00:00.000Z', lastError: null },
    });
    expect(snapshot.state).toBe('stale');
    expect(snapshot.overall).toBe('degraded');
    expect(snapshot.safeToOperate).toBe(false);
  });
});
