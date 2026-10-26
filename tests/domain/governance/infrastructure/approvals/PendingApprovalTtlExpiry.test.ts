import {
  UnifiedApprovalHarnessService,
  PENDING_APPROVAL_TTL_MINUTES,
  type HarnessPendingApprovalRecord,
  type HarnessSnapshotMap,
} from '../../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { GrantVaultSqliteStore } from '../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import type { ApprovalSnapshotStore } from '../../../../../src/contracts/approval/ApprovalPersistenceContract.js';
import { PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import type { PermissionRequest } from '../../../../../src/contracts/core/PermissionRequest.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const isoFromNow = (offsetMs: number): string => new Date(Date.now() + offsetMs).toISOString();

const buildPendingRecord = (overrides: Partial<HarnessPendingApprovalRecord> = {}): HarnessPendingApprovalRecord => ({
  approvalId: 'appr-1',
  actionName: 'tool:shell_exec',
  sessionId: 'session-1',
  riskLevel: 'high',
  createdAt: isoFromNow(-HOUR_MS),
  expiresAt: isoFromNow(-30 * MINUTE_MS),
  ...overrides,
});

const createFakeSnapshotStore = (
  seeded: HarnessPendingApprovalRecord[],
  savedBatches: HarnessPendingApprovalRecord[][],
): ApprovalSnapshotStore<HarnessSnapshotMap> => ({
  loadSnapshot: (key) => (key === 'harness-pending' ? [...seeded] : null),
  saveSnapshot: (key, value) => {
    if (key === 'harness-pending') {
      savedBatches.push([...value]);
    }
  },
});

const buildPermissionRequest = (overrides: Partial<PermissionRequest> = {}): PermissionRequest => ({
  permission_id: 'perm-1',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  task_id: null,
  executor: 'tool_runtime',
  kind: 'shell_exec',
  status: 'pending',
  scope: 'once',
  workspace: null,
  requested_value: null,
  resolved_value: null,
  reason: 'test fixture',
  requested_by: 'tester',
  decided_by: null,
  decision_note: null,
  metadata: {},
  ...overrides,
});

describe('Pending approval TTL (harness central deadline)', () => {
  let bus: SystemLifecycleBus;
  let harness: UnifiedApprovalHarnessService;

  beforeEach(() => {
    GrantVaultSqliteStore.setDefaultStore(new GrantVaultSqliteStore({ dbPath: ':memory:' }));
    bus = new SystemLifecycleBus();
    harness = new UnifiedApprovalHarnessService({ lifecycleBus: bus });
  });

  afterAll(() => {
    GrantVaultSqliteStore.setDefaultStore(null);
  });

  it('PENDING_APPROVAL_TTL_MINUTES reuses the grant cap table and floors critical/unknown at the high cap', () => {
    expect(PENDING_APPROVAL_TTL_MINUTES.high).toBe(15);
    expect(PENDING_APPROVAL_TTL_MINUTES.medium).toBe(120);
    expect(PENDING_APPROVAL_TTL_MINUTES.critical).toBe(PENDING_APPROVAL_TTL_MINUTES.high);
    expect(PENDING_APPROVAL_TTL_MINUTES.unknown).toBe(PENDING_APPROVAL_TTL_MINUTES.high);
  });

  it('registerPendingApproval stamps expiresAt from the risk table', () => {
    const savedBatches: HarnessPendingApprovalRecord[][] = [];
    harness.attachStateStore(createFakeSnapshotStore([], savedBatches));

    harness.registerPendingApproval({
      approvalId: 'appr-new',
      actionName: 'tool:shell_exec',
      sessionId: 'session-1',
      riskLevel: 'high',
    });

    const registered = savedBatches[savedBatches.length - 1][0];
    const windowMs = Date.parse(registered.expiresAt ?? '') - Date.parse(registered.createdAt);
    expect(windowMs).toBe(PENDING_APPROVAL_TTL_MINUTES.high * MINUTE_MS);
  });

  it('advanceApproval fails closed on an expired pending regardless of the incoming choice', () => {
    const expired = buildPendingRecord({ approvalId: 'appr-expired' });
    harness.attachStateStore(createFakeSnapshotStore([expired], []));
    const events: unknown[] = [];
    bus.subscribe('approval:expired', (payload) => events.push(payload));

    const result = harness.advanceApproval({ approvalId: 'appr-expired', choice: 'allow', scope: 'once' });

    expect(result.resolved).toBe(true);
    expect(result.status).toBe('denied');
    expect(result.receipt?.resolvedBy).toBe('ttl_expiry');
    expect(result.reason).toContain('expired');
    expect(events).toHaveLength(1);
  });

  it('legacy records persisted without expiresAt are backfilled and expire fail-closed', () => {
    const legacy = buildPendingRecord({
      approvalId: 'appr-legacy',
      riskLevel: 'high',
      createdAt: isoFromNow(-HOUR_MS),
      expiresAt: undefined,
    });
    harness.attachStateStore(createFakeSnapshotStore([legacy], []));

    const result = harness.advanceApproval({ approvalId: 'appr-legacy', choice: 'allow', scope: 'once' });

    expect(result.resolved).toBe(true);
    expect(result.status).toBe('denied');
    expect(result.reason).toContain('expired');
  });

  it('expireOverduePendingApprovals retires only overdue pendings and keeps fresh ones', () => {
    const fresh = buildPendingRecord({
      approvalId: 'appr-fresh',
      createdAt: isoFromNow(0),
      expiresAt: isoFromNow(30 * MINUTE_MS),
    });
    const expiredA = buildPendingRecord({ approvalId: 'appr-a' });
    const expiredB = buildPendingRecord({ approvalId: 'appr-b' });
    const savedBatches: HarnessPendingApprovalRecord[][] = [];
    harness.attachStateStore(createFakeSnapshotStore([expiredA, expiredB, fresh], savedBatches));

    const expiredIds = harness.expireOverduePendingApprovals();

    expect(expiredIds).toHaveLength(2);
    expect(expiredIds).toContain('appr-a');
    expect(expiredIds).toContain('appr-b');
    const lastBatch = savedBatches[savedBatches.length - 1];
    expect(lastBatch.map((record) => record.approvalId)).toEqual(['appr-fresh']);
  });

  it('registerPendingApproval opportunistically sweeps overdue pendings first', () => {
    const expired = buildPendingRecord({ approvalId: 'appr-stale' });
    const savedBatches: HarnessPendingApprovalRecord[][] = [];
    harness.attachStateStore(createFakeSnapshotStore([expired], savedBatches));

    harness.registerPendingApproval({
      approvalId: 'appr-new',
      actionName: 'tool:shell_exec',
      sessionId: 'session-1',
      riskLevel: 'medium',
    });

    const staleReceipt = harness.getReceipt('appr-stale');
    expect(staleReceipt?.choice).toBe('deny');
    expect(staleReceipt?.resolvedBy).toBe('ttl_expiry');
    const lastBatch = savedBatches[savedBatches.length - 1];
    expect(lastBatch.map((record) => record.approvalId)).toEqual(['appr-new']);
  });

  it('a fresh pending still advances normally (no regression)', () => {
    harness.registerPendingApproval({
      approvalId: 'appr-fresh-2',
      actionName: 'tool:read_file',
      sessionId: 'session-2',
      riskLevel: 'medium',
    });

    const result = harness.advanceApproval({ approvalId: 'appr-fresh-2', choice: 'allow', scope: 'once' });

    expect(result.resolved).toBe(true);
    expect(result.status).toBe('approved');
    expect(result.receipt?.choice).toBe('allow');
  });
});

describe('PermissionService pending TTL sweep', () => {
  const buildRepo = (
    pendingForSweep: PermissionRequest[],
    listResults: PermissionRequest[] = [],
  ) => {
    const list = jest.fn().mockImplementation((_status: string, limit: number) =>
      limit >= 100 ? pendingForSweep : listResults,
    );
    return {
      init: jest.fn().mockResolvedValue(undefined),
      save: jest.fn(),
      getById: jest.fn(),
      list,
      findPendingMatch: jest.fn().mockReturnValue(undefined),
      findApproved: jest.fn().mockReturnValue(undefined),
      findApprovedMatch: jest.fn().mockReturnValue(undefined),
      listApproved: jest.fn().mockReturnValue([]),
    };
  };

  it('expires stale pending requests (default 24h window when no risk metadata)', async () => {
    const stale = buildPermissionRequest({
      permission_id: 'perm-stale',
      created_at: isoFromNow(-48 * HOUR_MS),
    });
    const fresh = buildPermissionRequest({ permission_id: 'perm-fresh' });
    const repo = buildRepo([stale, fresh]);
    const service = new PermissionService(asPartial(repo));

    const expired = await service.expireStalePendingRequests();

    expect(expired).toHaveLength(1);
    expect(expired[0].permission_id).toBe('perm-stale');
    expect(expired[0].status).toBe('expired');
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('uses the risk-aware TTL: a one-hour-old high-risk pending expires, a plain one survives', async () => {
    const highRisk = buildPermissionRequest({
      permission_id: 'perm-high',
      created_at: isoFromNow(-HOUR_MS),
      metadata: { riskLevel: 'high' },
    });
    const plainYoung = buildPermissionRequest({
      permission_id: 'perm-young',
      created_at: isoFromNow(-HOUR_MS),
    });
    const repo = buildRepo([highRisk, plainYoung]);
    const service = new PermissionService(asPartial(repo));

    const expired = await service.expireStalePendingRequests();

    expect(expired.map((request) => request.permission_id)).toEqual(['perm-high']);
  });

  it('approveRequest fails closed on an expired request', async () => {
    const expiredRequest = buildPermissionRequest({
      permission_id: 'perm-x',
      status: 'expired',
      updated_at: new Date().toISOString(),
    });
    const repo = buildRepo([], [expiredRequest]);
    repo.getById.mockReturnValue(expiredRequest);
    const service = new PermissionService(asPartial(repo));

    await expect(service.approveRequest('perm-x', 'owner')).rejects.toThrow(/fail-closed/);
  });

  it('listRequests(pending) sweeps stale requests before listing (self-healing read)', async () => {
    const stale = buildPermissionRequest({
      permission_id: 'perm-stale-2',
      created_at: isoFromNow(-48 * HOUR_MS),
    });
    const repo = buildRepo([stale], []);
    const service = new PermissionService(asPartial(repo));

    await service.listRequests('pending', 20);

    expect(repo.save).toHaveBeenCalledTimes(1);
    expect((repo.save.mock.calls[0][0] as PermissionRequest).status).toBe('expired');
  });

  it('listRequests(approved) does not trigger the pending sweep', async () => {
    const repo = buildRepo([], []);
    const service = new PermissionService(asPartial(repo));

    await service.listRequests('approved', 20);

    expect(repo.list).toHaveBeenCalledTimes(1);
    expect(repo.list).toHaveBeenCalledWith('approved', 20);
    expect(repo.save).not.toHaveBeenCalled();
  });
});
