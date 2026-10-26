import { UnifiedApprovalHarnessService } from '../../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { GrantVaultSqliteStore } from '../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import type { PermissionRequest } from '../../../../../src/contracts/core/PermissionRequest.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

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

describe('approval.changed lifecycle events (harness decision choke point)', () => {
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

  it('recordDecisionReceipt publishes approval:decided with the decision shape', () => {
    const events: unknown[] = [];
    bus.subscribe('approval:decided', (payload) => events.push(payload));

    harness.recordDecisionReceipt({
      approvalId: 'appr-1',
      actionName: 'tool:shell_exec',
      choice: 'allow',
      scope: 'once',
      resolvedBy: 'operator',
    });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      approvalId: 'appr-1',
      actionName: 'tool:shell_exec',
      choice: 'allow',
    });
  });

  it('advanceApproval publishes approval:decided on a fresh decision', () => {
    const events: unknown[] = [];
    bus.subscribe('approval:decided', (payload) => events.push(payload));
    harness.registerPendingApproval({
      approvalId: 'appr-fresh',
      actionName: 'tool:read_file',
      sessionId: 'session-1',
      riskLevel: 'medium',
    });

    const result = harness.advanceApproval({ approvalId: 'appr-fresh', choice: 'allow', scope: 'once' });

    expect(result.status).toBe('approved');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ approvalId: 'appr-fresh', choice: 'allow' });
  });

  it('expireOverduePendingApprovals publishes approval:expired and approval:decided for each retired pending', () => {
    const decided: unknown[] = [];
    const expiredEvents: unknown[] = [];
    bus.subscribe('approval:decided', (payload) => decided.push(payload));
    bus.subscribe('approval:expired', (payload) => expiredEvents.push(payload));

    harness.registerPendingApproval({
      approvalId: 'appr-fresh-1',
      actionName: 'tool:read_file',
      sessionId: 'session-1',
      riskLevel: 'medium',
    });

    const expiredIds = harness.expireOverduePendingApprovals(
      new Date(Date.now() + 3 * 60 * 60 * 1000),
    );

    expect(expiredIds).toEqual(['appr-fresh-1']);
    expect(expiredEvents).toHaveLength(1);
    expect(expiredEvents[0]).toMatchObject({ approvalId: 'appr-fresh-1' });
    expect(decided).toHaveLength(1);
    expect(decided[0]).toMatchObject({ approvalId: 'appr-fresh-1', choice: 'deny' });
  });
});

describe('PermissionService decision idempotency guards', () => {
  const buildRepo = () => ({
    init: jest.fn().mockResolvedValue(undefined),
    save: jest.fn(),
    getById: jest.fn(),
    list: jest.fn().mockReturnValue([]),
    findPendingMatch: jest.fn().mockReturnValue(undefined),
    findApproved: jest.fn().mockReturnValue(undefined),
    findApprovedMatch: jest.fn().mockReturnValue(undefined),
    listApproved: jest.fn().mockReturnValue([]),
  });

  it('approveRequest replays idempotently on an already-approved request (no re-save, no double grant)', async () => {
    const repo = buildRepo();
    const approved = buildPermissionRequest({ permission_id: 'perm-1', status: 'approved' });
    repo.getById.mockReturnValue(approved);
    const service = new PermissionService(asPartial(repo));

    const result = await service.approveRequest('perm-1', 'owner');

    expect(result.status).toBe('approved');
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('approveRequest blocks a conflicting approve after reject', async () => {
    const repo = buildRepo();
    repo.getById.mockReturnValue(buildPermissionRequest({ permission_id: 'perm-1', status: 'rejected' }));
    const service = new PermissionService(asPartial(repo));

    await expect(service.approveRequest('perm-1', 'owner')).rejects.toThrow(/already rejected/);
  });

  it('rejectRequest replays idempotently on an already-rejected request', async () => {
    const repo = buildRepo();
    const rejected = buildPermissionRequest({ permission_id: 'perm-1', status: 'rejected' });
    repo.getById.mockReturnValue(rejected);
    const service = new PermissionService(asPartial(repo));

    const result = await service.rejectRequest('perm-1', 'owner');

    expect(result.status).toBe('rejected');
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('rejectRequest blocks a conflicting reject after approve', async () => {
    const repo = buildRepo();
    repo.getById.mockReturnValue(buildPermissionRequest({ permission_id: 'perm-1', status: 'approved' }));
    const service = new PermissionService(asPartial(repo));

    await expect(service.rejectRequest('perm-1', 'owner')).rejects.toThrow(/already approved/);
  });

  it('rejectRequest treats an expired request as a no-op deny', async () => {
    const repo = buildRepo();
    const expired = buildPermissionRequest({ permission_id: 'perm-1', status: 'expired' });
    repo.getById.mockReturnValue(expired);
    const service = new PermissionService(asPartial(repo));

    const result = await service.rejectRequest('perm-1', 'owner');

    expect(result.status).toBe('expired');
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('a fresh pending still approves through the guarded path (no regression)', async () => {
    GrantVaultSqliteStore.setDefaultStore(new GrantVaultSqliteStore({ dbPath: ':memory:' }));
    const repo = buildRepo();
    repo.getById.mockReturnValue(buildPermissionRequest({ permission_id: 'perm-2', status: 'pending' }));
    const service = new PermissionService(asPartial(repo));

    const result = await service.approveRequest('perm-2', 'owner');

    expect(result.status).toBe('approved');
    expect(repo.save).toHaveBeenCalledTimes(1);
  });
});
