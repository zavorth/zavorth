/**
 * ExtensionLeaseBetaContinuationRollback.test.ts
 *
 * Verifies the lease rollback and clearing capabilities.
 */

import { GrantVaultSqliteStore } from '../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { ApprovalLeaseService } from '../../src/domain/governance/approval-leases/ApprovalLeaseService.js';
import { ApprovalLeaseDecisionAdapter } from '../../src/domain/governance/approval-leases/ApprovalLeaseDecisionAdapter.js';
import { ZavorthExtensionFacade } from '../../src/sdk/ZavorthExtensionFacade.js';

describe('ExtensionLeaseBetaContinuationRollback', () => {
  let leaseService: ApprovalLeaseService;
  let mockLeaseAuditSink: unknown;
  let mockDecisionSink: unknown;

  beforeEach(() => {
    GrantVaultSqliteStore.clearForTests();
    ZavorthExtensionFacade.resetForTests();

    mockLeaseAuditSink = { logApprovalLeaseEvent: jest.fn() };
    leaseService = new ApprovalLeaseService(mockLeaseAuditSink);
    mockDecisionSink = { logIntegrationEvent: jest.fn() };
  });

  afterEach(() => {
    GrantVaultSqliteStore.clearForTests();
    ZavorthExtensionFacade.resetForTests();
  });

  test('rollback/clear capability removes all state and normal fallback works', async () => {
    // 1. Grant a lease
    await leaseService.grantLease({
      subjectId: 'user-beta',
      workspaceId: 'ws-beta',
      toolQualifiedName: 'local:echo',
      toolFingerprint: 'hash-value',
      riskClass: 'safe',
      allowedOperations: ['execute'],
      durationMs: 60 * 60 * 1000,
      grantReason: 'beta-lease',
      grantSource: 'test_only',
      auditCorrelationId: 'corr-rollback',
      currentTime: '2026-06-15T12:00:00.000Z',
    });

    // Check it exists
    let leases = GrantVaultSqliteStore.findLeaseForSubjectToolWorkspace('user-beta', 'local:echo', 'ws-beta');
    expect(leases.filter(l => !l.revokedAt).length).toBe(1);

    // 2. Clear store (rollback/disable)
    GrantVaultSqliteStore.clearForTests();

    // Verify it is gone
    leases = GrantVaultSqliteStore.findLeaseForSubjectToolWorkspace('user-beta', 'local:echo', 'ws-beta');
    expect(leases.filter(l => !l.revokedAt).length).toBe(0);

    // 3. Normal approval fallback remains available
    const adapter = new ApprovalLeaseDecisionAdapter(mockDecisionSink, { now: () => new Date('2026-06-15T12:00:00.000Z') });
    const result = adapter.evaluate({
      subjectId: 'user-beta',
      workspaceId: 'ws-beta',
      toolQualifiedName: 'local:echo',
      toolFingerprint: 'hash-value',
      riskClass: 'safe',
      requestedOperation: 'execute',
      auditCorrelationId: 'corr-rollback',
      existingGateResult: {
        channelWorkspaceExposureChecked: true,
        toolGatekeeperExecuted: true,
        riskClassResolved: 'safe',
        toolFingerprintVerified: 'hash-value',
      }
    });

    // No lease exists, should fallback to requires_approval
    expect(result.status).toBe('requires_approval');
  });
});
