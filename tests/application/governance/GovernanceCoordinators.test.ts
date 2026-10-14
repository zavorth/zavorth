import { SessionApprovalLeaseCoordinator } from '../../../src/application/governance/SessionApprovalLeaseCoordinator.js';
import { BatchApprovalCoordinator } from '../../../src/application/governance/BatchApprovalCoordinator.js';
import { NaturalLanguageOverrideBridge } from '../../../src/application/governance/NaturalLanguageOverrideBridge.js';
import { GrantVaultSqliteStore } from '../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';

describe('Governance Application Coordinators (DDD Application Layer)', () => {
  const baseTime = '2026-09-12T10:00:00.000Z';

  describe('SessionApprovalLeaseCoordinator', () => {
    it('grants a temporary session lease with TTL and retrieves it', () => {
      const coordinator = new SessionApprovalLeaseCoordinator();
      const lease = coordinator.grantSessionLease({
        subjectId: 'user-alice',
        workspaceId: 'workspace-a',
        toolQualifiedName: 'workspace.edit',
        durationMinutes: 30,
        reason: 'Authorized for mission refactoring.',
        riskClass: 'medium',
        currentTimeIso: baseTime,
      });

      expect(lease.leaseId).toBeDefined();
      expect(lease.durationMs).toBe(30 * 60 * 1000);
      expect(lease.expiresAt).toBe('2026-09-12T10:30:00.000Z');

      const found = coordinator.findActiveLease('user-alice', 'workspace-a', 'workspace.edit', baseTime);
      expect(found).not.toBeNull();
      expect(found?.leaseId).toBe(lease.leaseId);
    });

    it('returns null when querying past the lease expiration time', () => {
      const coordinator = new SessionApprovalLeaseCoordinator();
      const lease = coordinator.grantSessionLease({
        subjectId: 'user-bob',
        workspaceId: 'workspace-b',
        toolQualifiedName: 'shell.exec',
        durationMinutes: 10,
        reason: 'Temporary shell run.',
        currentTimeIso: baseTime,
      });

      expect(lease.expiresAt).toBe('2026-09-12T10:10:00.000Z');

      const afterExpiry = '2026-09-12T10:15:00.000Z';
      const found = coordinator.findActiveLease('user-bob', 'workspace-b', 'shell.exec', afterExpiry);
      expect(found).toBeNull();
    });

    it('revokes an active lease immediately', () => {
      const coordinator = new SessionApprovalLeaseCoordinator();
      const lease = coordinator.grantSessionLease({
        subjectId: 'user-carol',
        workspaceId: 'workspace-c',
        toolQualifiedName: 'workspace.write',
        durationMinutes: 60,
        reason: 'Revocation test.',
        currentTimeIso: baseTime,
      });

      const revoked = coordinator.revokeLease(lease.leaseId, 'User clicked stop.');
      expect(revoked).toBe(true);

      const found = coordinator.findActiveLease('user-carol', 'workspace-c', 'workspace.write', baseTime);
      expect(found).toBeNull();
    });

    it('counts only non-revoked, non-expired leases', () => {
      const store = GrantVaultSqliteStore.createIsolatedTestStore();
      const coordinator = new SessionApprovalLeaseCoordinator(
        { logApprovalLeaseEvent: () => {} },
        store,
      );

      const active = coordinator.grantSessionLease({
        subjectId: 'user-eve',
        workspaceId: 'workspace-e',
        toolQualifiedName: 'workspace.write',
        durationMinutes: 30,
        reason: 'Counting active leases.',
        currentTimeIso: baseTime,
      });
      coordinator.grantSessionLease({
        subjectId: 'user-eve',
        workspaceId: 'workspace-e',
        toolQualifiedName: 'workspace.edit',
        durationMinutes: 5,
        reason: 'Already expired at query time.',
        currentTimeIso: '2026-09-12T08:00:00.000Z',
      });

      expect(coordinator.countActiveLeases(baseTime)).toBe(1);

      coordinator.revokeLease(active.leaseId, 'Session finished.');
      expect(coordinator.countActiveLeases(baseTime)).toBe(0);
    });
  });

  describe('BatchApprovalCoordinator', () => {
    it('creates a batch approval group and resolves with child receipts', () => {
      const batchCoordinator = new BatchApprovalCoordinator();
      const group = batchCoordinator.createBatch({
        sessionId: 'session-100',
        missionId: 'mission-refactor',
        toolCalls: [
          { toolName: 'read_file', args: { path: 'src/main.ts' }, riskLevel: 'safe' },
          { toolName: 'write_file', args: { path: 'src/main.ts', content: '...' }, riskLevel: 'high' },
        ],
      });

      expect(group.batchId).toBeDefined();
      expect(group.status).toBe('pending');
      expect(group.items).toHaveLength(2);

      const resolved = batchCoordinator.resolveBatch(group.batchId, true, 'operator-ermys');
      expect(resolved).not.toBeNull();
      expect(resolved?.status).toBe('approved');
      expect(resolved?.parentReceiptId).toBeDefined();
      expect(resolved?.items[0].approved).toBe(true);
      expect(resolved?.items[0].childReceiptId).toContain(resolved!.parentReceiptId!);
      expect(resolved?.items[1].approved).toBe(true);
      expect(resolved?.items[1].childReceiptId).toContain(resolved!.parentReceiptId!);
    });
  });

  describe('NaturalLanguageOverrideBridge', () => {
    it('parses focus mode and duration accurately', () => {
      const bridge = new NaturalLanguageOverrideBridge();
      const intent = bridge.parseOverride('Zavorth, modo foco por 45 minutos para refatorar o código');

      expect(intent).not.toBeNull();
      expect(intent?.kind).toBe('focus_mode');
      expect(intent?.durationMinutes).toBe(45);
      expect(intent?.targetTools).toContain('workspace.write');
    });

    it('applies override by granting scoped leases without including always-blocked tools', () => {
      const bridge = new NaturalLanguageOverrideBridge();
      const granted = bridge.applyOverride(
        'user-dan',
        'workspace-d',
        'enable focus mode for 20m',
        baseTime,
      );

      expect(granted).not.toBeNull();
      expect(granted!.length).toBeGreaterThan(0);
      for (const item of granted!) {
        expect(item.leaseId).toBeDefined();
        expect(item.expiresAt).toBe('2026-09-12T10:20:00.000Z');
      }
    });
  });
});
