import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  UnifiedApprovalHarnessService,
  type HarnessSnapshotMap,
} from '../../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import {
  GrantVaultSqliteStore,
} from '../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { JsonFileApprovalSnapshotStore } from '../../../../../src/domain/governance/infrastructure/approvals/JsonFileApprovalSnapshotStore.js';
import {
  OrderedApprovalQueueService,
  type QueueSnapshotMap,
} from '../../../../../src/application/governance/OrderedApprovalQueueService.js';
import {
  BatchApprovalCoordinator,
  type BatchSnapshotMap,
} from '../../../../../src/application/governance/BatchApprovalCoordinator.js';

describe('Approval state persistence (restart survival)', () => {
  let tmp: string;
  let directory: string;

  const harnessStore = () => new JsonFileApprovalSnapshotStore<HarnessSnapshotMap>({ directory });
  const queueStore = () => new JsonFileApprovalSnapshotStore<QueueSnapshotMap>({ directory });

  const restartedHarness = (): UnifiedApprovalHarnessService => {
    const harness = new UnifiedApprovalHarnessService();
    harness.attachStateStore(harnessStore());
    return harness;
  };

  const restartedQueue = (): OrderedApprovalQueueService => {
    const queue = new OrderedApprovalQueueService();
    queue.attachStateStore(queueStore());
    return queue;
  };

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-approval-state-'));
    directory = path.join(tmp, 'state');
    GrantVaultSqliteStore.setDefaultStore(new GrantVaultSqliteStore({ dbPath: ':memory:' }));
  });

  afterEach(() => {
    GrantVaultSqliteStore.setDefaultStore(null);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('reloads pending approvals so an undecided request can still be advanced after restart', () => {
    const harness = new UnifiedApprovalHarnessService();
    harness.attachStateStore(harnessStore());

    harness.registerPendingApproval({
      approvalId: 'appr-pending-1',
      actionName: 'action:fs:write',
      sessionId: 'sess-1',
      riskLevel: 'medium',
    });

    const restored = restartedHarness();
    const result = restored.advanceApproval({
      approvalId: 'appr-pending-1',
      choice: 'deny',
      reason: 'denied after restart',
    });

    expect(result.resolved).toBe(true);
    expect(result.receipt?.target).toBe('action:fs:write');
  });

  it('persists pending resolution so a decided request does not come back after restart', () => {
    const harness = new UnifiedApprovalHarnessService();
    harness.attachStateStore(harnessStore());

    harness.registerPendingApproval({
      approvalId: 'appr-pending-2',
      actionName: 'action:shell:exec',
      sessionId: 'sess-1',
    });
    harness.advanceApproval({ approvalId: 'appr-pending-2', choice: 'deny' });

    const restored = restartedHarness();
    const result = restored.advanceApproval({ approvalId: 'appr-pending-2', choice: 'allow' });

    expect(result.receipt?.target).toBe('action:unknown');
  });

  it('reloads queue pending items, order, and receipts after restart', () => {
    const queue = new OrderedApprovalQueueService();
    queue.attachStateStore(queueStore());

    queue.enqueue({
      approvalId: 'appr-q-1',
      sessionId: 'sess-1',
      actionName: 'action:first',
      summary: 'first request',
    });
    queue.enqueue({
      approvalId: 'appr-q-2',
      sessionId: 'sess-1',
      actionName: 'action:second',
      summary: 'second request',
    });
    queue.advance({ approvalId: 'appr-q-1', choice: 'deny', resolvedBy: 'operator' });

    const restored = restartedQueue();

    expect(restored.getPendingItems().map((item) => item.approvalId)).toEqual(['appr-q-2']);
    expect(restored.getReceipt('appr-q-1')).not.toBeNull();
    expect(restored.getReceipt('appr-q-1')?.status).toBe('denied');
  });

  it('keeps resolved queue history out of the pending snapshot while receipts retain it', () => {
    const queue = new OrderedApprovalQueueService();
    queue.attachStateStore(queueStore());

    queue.enqueue({
      approvalId: 'appr-q-hist',
      sessionId: 'sess-1',
      actionName: 'action:history',
      summary: 'history probe',
    });
    queue.advance({ approvalId: 'appr-q-hist', choice: 'deny', resolvedBy: 'operator' });

    const snapshot = JSON.parse(
      fs.readFileSync(path.join(directory, 'queue-items.json'), 'utf8'),
    ) as { items: Array<{ approvalId: string }>; order: string[] };

    expect(snapshot.items).toHaveLength(0);
    expect(snapshot.order).toHaveLength(0);
    expect(queue.getReceipt('appr-q-hist')).not.toBeNull();
  });

  it('reloads batch groups including resolved state after restart', () => {
    const stateStore = new JsonFileApprovalSnapshotStore<BatchSnapshotMap>({ directory });
    const coordinator = new BatchApprovalCoordinator({ stateStore });

    const batch = coordinator.createBatch({
      sessionId: 'sess-1',
      toolCalls: [{ toolName: 'fs_write', riskLevel: 'medium' }],
    });
    coordinator.resolveBatch(batch.batchId, true, 'operator');

    const restored = new BatchApprovalCoordinator({
      stateStore: new JsonFileApprovalSnapshotStore<BatchSnapshotMap>({ directory }),
    });

    const reloaded = restored.getBatch(batch.batchId);
    expect(reloaded).not.toBeNull();
    expect(reloaded?.status).toBe('approved');
    expect(reloaded?.items[0].approved).toBe(true);
  });

  it('keeps grants and leases out of the JSON state directory by design', () => {
    const harness = new UnifiedApprovalHarnessService();
    harness.attachStateStore(harnessStore());
    const queue = new OrderedApprovalQueueService();
    queue.attachStateStore(queueStore());

    harness.registerPendingApproval({
      approvalId: 'appr-lease-1',
      actionName: 'action:lease',
      sessionId: 'sess-1',
    });
    queue.enqueue({
      approvalId: 'appr-lease-q',
      sessionId: 'sess-1',
      actionName: 'action:lease',
      summary: 'lease probe',
    });
    queue.advance({ approvalId: 'appr-lease-q', choice: 'always', resolvedBy: 'operator' });
    new BatchApprovalCoordinator({
      stateStore: new JsonFileApprovalSnapshotStore<BatchSnapshotMap>({ directory }),
    }).createBatch({ sessionId: 'sess-1', toolCalls: [{ toolName: 'fs_write' }] });

    const files = fs.readdirSync(directory).sort();
    expect(files).toEqual(['batch-groups.json', 'harness-pending.json', 'queue-items.json', 'queue-receipts.json']);
    expect(files.some((name) => name.includes('grant') || name.includes('lease'))).toBe(false);
  });

  it('degrades to empty state when snapshot files are corrupt or malformed', () => {
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'harness-pending.json'), '{not-json{{{', 'utf8');
    fs.writeFileSync(path.join(directory, 'queue-items.json'), '{"items": "nope"}', 'utf8');
    fs.writeFileSync(path.join(directory, 'queue-receipts.json'), '42', 'utf8');

    const harness = new UnifiedApprovalHarnessService();
    expect(() => harness.attachStateStore(harnessStore())).not.toThrow();

    const queue = new OrderedApprovalQueueService();
    expect(() => queue.attachStateStore(queueStore())).not.toThrow();
    expect(queue.getPendingItems()).toHaveLength(0);
  });

  it('skips poisoned snapshot entries while keeping valid ones after restart', () => {
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(
      path.join(directory, 'harness-pending.json'),
      JSON.stringify([
        {
          approvalId: 'appr-valid',
          actionName: 'action:valid',
          sessionId: 'sess-1',
          riskLevel: 'medium',
          createdAt: new Date().toISOString(),
        },
        1337,
        { garbage: true },
      ]),
      'utf8',
    );

    const restored = restartedHarness();
    const valid = restored.advanceApproval({ approvalId: 'appr-valid', choice: 'deny' });
    expect(valid.receipt?.target).toBe('action:valid');
  });

  it('isolates save failures so approval decisions never throw when the state path is unwritable', () => {
    fs.writeFileSync(path.join(tmp, 'blocked'), 'a file where the directory should be', 'utf8');
    const blockedStore = new JsonFileApprovalSnapshotStore<HarnessSnapshotMap>({
      directory: path.join(tmp, 'blocked'),
    });

    const harness = new UnifiedApprovalHarnessService();
    harness.attachStateStore(blockedStore);

    expect(() =>
      harness.registerPendingApproval({
        approvalId: 'appr-blocked',
        actionName: 'action:fs:write',
        sessionId: 'sess-1',
      }),
    ).not.toThrow();
  });
});
