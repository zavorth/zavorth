import fs from 'fs';
import os from 'os';
import path from 'path';
import { NodeInvocationStoreService } from '../../../src/application/services/NodeInvocationStoreService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('NodeInvocationStoreService', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  it('queues, claims and completes invocation records persistently', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-node-invocations-'));
    tempDirs.push(root);
    const service = new NodeInvocationStoreService({
      now: () => new Date('2026-04-02T19:00:00.000Z'),
      stateFile: path.join(root, 'node-mesh-invocations.json'),
    });

    const queued = service.enqueue({
      nodeId: 'oracle-node',
      capabilityId: 'system.run',
      action: 'diagnose',
      payload: { command: 'echo ok' },
      requestedBy: 'dashboard',
      transport: 'bridge',
    });
    const claimed = service.claimPending('oracle-node', 2);
    const completed = service.complete('oracle-node', {
      invocationId: queued.id,
      ok: true,
      resultSummary: 'Executado.',
      stdout: 'ok',
      exitCode: 0,
    });

    expect(claimed).toEqual([
      expect.objectContaining({
        id: queued.id,
        status: 'claimed',
        version: 1,
        fencingToken: 1,
      }),
    ]);
    expect(completed).toEqual({
      outcome: 'applied',
      record: expect.objectContaining({
        id: queued.id,
        status: 'completed',
        version: 2,
        fencingToken: 1,
        ok: true,
        resultSummary: 'Executado.',
        output: expect.objectContaining({
          stdout: 'ok',
          exitCode: 0,
        }),
      }),
      receipt: null,
    });
    expect(service.summarizeNode('oracle-node')).toEqual(
      expect.objectContaining({
        pending: 0,
        claimed: 0,
        completedRecently: 1,
        stalePending: 0,
        staleClaimed: 0,
        recent: expect.objectContaining({
          id: queued.id,
          status: 'completed',
        }),
      }),
    );
  });

  it('cancels stale pending invocations and still surfaces claimed debt in node summaries', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-node-invocations-stale-'));
    tempDirs.push(root);
    const service = new NodeInvocationStoreService({
      now: () => new Date('2026-04-02T22:00:00.000Z'),
      stateFile: path.join(root, 'node-mesh-invocations.json'),
      pendingStaleMs: 1000 * 60 * 30,
      claimedStaleMs: 1000 * 60 * 10,
    });

    const state = service.readState();
    state.entries['pending-old'] = {
      id: 'pending-old',
      nodeId: 'oracle-node',
      capabilityId: 'system.run',
      action: 'run',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
      status: 'pending',
      version: 0,
      fencingToken: 0,
      requestedAt: '2026-04-02T20:30:00.000Z',
      queuedAt: '2026-04-02T20:30:00.000Z',
      claimedAt: null,
      completedAt: null,
      ok: null,
      resultSummary: null,
      output: null,
    };
    state.entries['claimed-old'] = {
      id: 'claimed-old',
      nodeId: 'oracle-node',
      capabilityId: 'files.write',
      action: 'persist',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
      status: 'claimed',
      version: 0,
      fencingToken: 0,
      requestedAt: '2026-04-02T21:00:00.000Z',
      queuedAt: '2026-04-02T21:00:00.000Z',
      claimedAt: '2026-04-02T21:20:00.000Z',
      completedAt: null,
      ok: null,
      resultSummary: null,
      output: null,
    };
    asPartial<{ writeState(payload: typeof state): void }>(service).writeState(state);

    const summary = service.summarizeNode('oracle-node');
    const refreshedState = service.readState();

    expect(summary).toEqual(
      expect.objectContaining({
        pending: 0,
        claimed: 1,
        stalePending: 1,
        staleClaimed: 1,
      }),
    );
    expect(refreshedState.entries['pending-old']).toEqual(
      expect.objectContaining({
        status: 'cancelled',
        staleReason: 'pending-expired',
        ok: false,
      }),
    );
  });

  it('requeues stale claimed invocations back to pending with stale markers cleared', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-node-invocations-requeue-'));
    tempDirs.push(root);
    const service = new NodeInvocationStoreService({
      now: () => new Date('2026-04-02T22:00:00.000Z'),
      stateFile: path.join(root, 'node-mesh-invocations.json'),
      claimedStaleMs: 1000 * 60 * 10,
    });

    const state = service.readState();
    state.entries['claimed-old'] = {
      id: 'claimed-old',
      nodeId: 'oracle-node',
      capabilityId: 'files.write',
      action: 'persist',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
      status: 'claimed',
      version: 0,
      fencingToken: 0,
      requestedAt: '2026-04-02T21:00:00.000Z',
      queuedAt: '2026-04-02T21:00:00.000Z',
      claimedAt: '2026-04-02T21:20:00.000Z',
      completedAt: null,
      ok: null,
      resultSummary: null,
      output: null,
      staleAt: '2026-04-02T21:40:00.000Z',
      staleReason: 'claimed-stale',
    };
    state.entries['claimed-fresh'] = {
      id: 'claimed-fresh',
      nodeId: 'oracle-node',
      capabilityId: 'system.run',
      action: 'run',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
      status: 'claimed',
      version: 0,
      fencingToken: 0,
      requestedAt: '2026-04-02T21:55:00.000Z',
      queuedAt: '2026-04-02T21:55:00.000Z',
      claimedAt: '2026-04-02T21:56:00.000Z',
      completedAt: null,
      ok: null,
      resultSummary: null,
      output: null,
      staleAt: null,
      staleReason: null,
    };
    asPartial<{ writeState(payload: typeof state): void }>(service).writeState(state);

    const requeued = service.requeueStaleClaimed('oracle-node', 10);
    const refreshedState = service.readState();

    expect(requeued).toEqual([
      expect.objectContaining({
        id: 'claimed-old',
        status: 'pending',
        claimedAt: null,
        staleAt: null,
        staleReason: null,
      }),
    ]);
    expect(refreshedState.entries['claimed-old']).toEqual(
      expect.objectContaining({
        status: 'pending',
        claimedAt: null,
        staleAt: null,
        staleReason: null,
      }),
    );
    expect(refreshedState.entries['claimed-fresh']).toEqual(
      expect.objectContaining({
        status: 'claimed',
      }),
    );
  });

  it('keeps cancellation authoritative across restart and records a stale old completion', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-node-invocations-cancel-restart-'));
    tempDirs.push(root);
    const stateFile = path.join(root, 'node-mesh-invocations.json');
    const service = new NodeInvocationStoreService({
      now: () => new Date('2026-04-02T19:00:00.000Z'),
      stateFile,
    });

    const queued = service.enqueue({
      nodeId: 'oracle-node',
      capabilityId: 'system.run',
      action: 'run',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
    });
    const [assignment] = service.claimPending('oracle-node', 1);
    const cancelled = service.cancel('oracle-node', {
      invocationId: queued.id,
      reason: 'Operator cancelled the invocation.',
      requestedBy: 'operator',
    });

    expect(cancelled).toEqual({
      outcome: 'cancelled',
      record: expect.objectContaining({
        id: queued.id,
        status: 'cancelled',
        version: 2,
        fencingToken: 1,
        ok: false,
        resultSummary: 'Operator cancelled the invocation.',
        cancellation: {
          reason: 'Operator cancelled the invocation.',
          requestedBy: 'operator',
          at: '2026-04-02T19:00:00.000Z',
        },
      }),
    });

    const restarted = new NodeInvocationStoreService({
      now: () => new Date('2026-04-02T19:05:00.000Z'),
      stateFile,
    });
    const stale = restarted.complete('oracle-node', {
      invocationId: queued.id,
      ok: true,
      version: assignment.version,
      fencingToken: assignment.fencingToken,
      resultSummary: 'Late host result.',
    });

    expect(stale).toEqual({
      outcome: 'stale',
      record: expect.objectContaining({
        id: queued.id,
        status: 'cancelled',
        version: 2,
        fencingToken: 1,
        ok: false,
        resultSummary: 'Operator cancelled the invocation.',
      }),
      receipt: expect.objectContaining({
        invocationId: queued.id,
        nodeId: 'oracle-node',
        outcome: 'stale',
        reason: 'already_terminal',
        expectedVersion: 1,
        expectedFencingToken: 1,
        currentVersion: 2,
        currentFencingToken: 1,
        currentStatus: 'cancelled',
        attemptedStatus: 'completed',
      }),
    });

    const replay = restarted.complete('oracle-node', {
      invocationId: queued.id,
      ok: true,
      version: assignment.version,
      fencingToken: assignment.fencingToken,
      resultSummary: 'Late host result.',
    });
    const persisted = restarted.readState();
    expect(replay.receipt).toEqual(stale.receipt);
    expect(Object.keys(persisted.completionReceipts)).toHaveLength(1);
    expect(persisted.entries[queued.id]).toEqual(
      expect.objectContaining({
        status: 'cancelled',
        version: 2,
        fencingToken: 1,
        ok: false,
        resultSummary: 'Operator cancelled the invocation.',
      }),
    );
  });

  it('keeps the first terminal completion when cancellation arrives afterward', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-node-invocations-complete-first-'));
    tempDirs.push(root);
    const service = new NodeInvocationStoreService({
      now: () => new Date('2026-04-02T19:00:00.000Z'),
      stateFile: path.join(root, 'node-mesh-invocations.json'),
    });

    const queued = service.enqueue({
      nodeId: 'oracle-node',
      capabilityId: 'system.run',
      action: 'run',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
    });
    const [assignment] = service.claimPending('oracle-node', 1);
    const completed = service.complete('oracle-node', {
      invocationId: queued.id,
      ok: true,
      version: assignment.version,
      fencingToken: assignment.fencingToken,
      resultSummary: 'Completed before cancellation.',
    });
    const cancelled = service.cancel('oracle-node', {
      invocationId: queued.id,
      reason: 'Too late to cancel.',
      requestedBy: 'operator',
    });

    expect(completed.outcome).toBe('applied');
    expect(cancelled).toEqual({
      outcome: 'already_terminal',
      record: expect.objectContaining({
        id: queued.id,
        status: 'completed',
        version: 2,
        fencingToken: 1,
        ok: true,
        resultSummary: 'Completed before cancellation.',
      }),
    });
  });

  it('rejects a stale fencing token after requeue without overwriting the current claim', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-node-invocations-stale-fence-'));
    tempDirs.push(root);
    let currentTime = new Date('2026-04-02T21:00:00.000Z');
    const service = new NodeInvocationStoreService({
      now: () => currentTime,
      stateFile: path.join(root, 'node-mesh-invocations.json'),
      claimedStaleMs: 1000 * 60 * 10,
    });

    const queued = service.enqueue({
      nodeId: 'oracle-node',
      capabilityId: 'system.run',
      action: 'run',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
    });
    const [firstAssignment] = service.claimPending('oracle-node', 1);
    currentTime = new Date('2026-04-02T22:00:00.000Z');
    const [requeued] = service.requeueStaleClaimed('oracle-node', 1);
    const [currentAssignment] = service.claimPending('oracle-node', 1);

    expect(firstAssignment).toEqual(
      expect.objectContaining({
        version: 1,
        fencingToken: 1,
      }),
    );
    expect(requeued).toEqual(
      expect.objectContaining({
        status: 'pending',
        version: 2,
        fencingToken: 2,
      }),
    );
    expect(currentAssignment).toEqual(
      expect.objectContaining({
        status: 'claimed',
        version: 3,
        fencingToken: 3,
      }),
    );

    const stale = service.complete('oracle-node', {
      invocationId: queued.id,
      ok: true,
      version: currentAssignment.version,
      fencingToken: firstAssignment.fencingToken,
      resultSummary: 'Result from the stale assignment.',
    });

    expect(stale).toEqual({
      outcome: 'stale',
      record: expect.objectContaining({
        id: queued.id,
        status: 'claimed',
        version: 3,
        fencingToken: 3,
        ok: null,
      }),
      receipt: expect.objectContaining({
        reason: 'fencing_conflict',
        expectedVersion: 3,
        expectedFencingToken: 1,
        currentVersion: 3,
        currentFencingToken: 3,
        currentStatus: 'claimed',
        attemptedStatus: 'completed',
      }),
    });
  });

  it('prunes terminal invocation history for removed nodes while preserving active queues', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-node-invocations-prune-'));
    tempDirs.push(root);
    const service = new NodeInvocationStoreService({
      now: () => new Date('2026-04-14T22:00:00.000Z'),
      stateFile: path.join(root, 'node-mesh-invocations.json'),
    });

    const state = service.readState();
    state.entries['revoked-terminal'] = {
      id: 'revoked-terminal',
      nodeId: 'revoked-node',
      capabilityId: 'system.run',
      action: 'run',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
      status: 'cancelled',
      version: 0,
      fencingToken: 0,
      requestedAt: '2026-04-05T21:00:00.000Z',
      queuedAt: '2026-04-05T21:00:00.000Z',
      claimedAt: null,
      completedAt: '2026-04-05T22:00:00.000Z',
      ok: false,
      resultSummary: 'Historico cancelado.',
      output: null,
      staleAt: '2026-04-05T22:00:00.000Z',
      staleReason: 'pending-expired',
    };
    state.entries['active-pending'] = {
      id: 'active-pending',
      nodeId: 'active-node',
      capabilityId: 'files.write',
      action: 'persist',
      payload: null,
      requestedBy: 'dashboard',
      transport: 'bridge',
      status: 'pending',
      version: 0,
      fencingToken: 0,
      requestedAt: '2026-04-14T21:50:00.000Z',
      queuedAt: '2026-04-14T21:50:00.000Z',
      claimedAt: null,
      completedAt: null,
      ok: null,
      resultSummary: null,
      output: null,
      staleAt: null,
      staleReason: null,
    };
    asPartial<{ writeState(payload: typeof state): void }>(service).writeState(state);

    const result = service.pruneByNodeIds(['revoked-node', 'active-node']);
    const refreshedState = service.readState();

    expect(result).toEqual({
      removedInvocationIds: ['revoked-terminal'],
      removedEntries: 1,
      blockedNodeIds: ['active-node'],
    });
    expect(refreshedState.entries['revoked-terminal']).toBeUndefined();
    expect(refreshedState.entries['active-pending']).toEqual(
      expect.objectContaining({
        status: 'pending',
      }),
    );
  });
});
