import { GrantVaultSqliteStore } from '../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import type { ApprovalLease } from '../../src/domain/governance/approval-leases/ApprovalLeaseTypes.js';

describe('GrantVaultSqliteStore Tests', () => {
  const mockLease: ApprovalLease = {
    leaseId: 'lease-test-1',
    subjectId: 'user-alice',
    workspaceId: '/home/workspace/a',
    channelId: 'cli',
    toolQualifiedName: 'fs:read_file',
    toolFingerprint: 'hash-abc',
    riskClassAtGrant: 'low',
    allowedOperations: ['read'],
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    grantReason: 'for test',
    grantSource: 'test_only',
    auditCorrelationId: 'correlation-123',
  };

  beforeEach(() => {
    GrantVaultSqliteStore.clearForTests();
  });

  test('create and get lease', () => {
    GrantVaultSqliteStore.createLease(mockLease);
    const retrieved = GrantVaultSqliteStore.getLease('lease-test-1');
    expect(retrieved).toBeDefined();
    expect(retrieved?.subjectId).toBe('user-alice');
  });

  test('revoke lease', () => {
    GrantVaultSqliteStore.createLease(mockLease);
    const revokedTime = new Date().toISOString();
    GrantVaultSqliteStore.revokeLease('lease-test-1', revokedTime);

    const retrieved = GrantVaultSqliteStore.getLease('lease-test-1');
    expect(retrieved?.revokedAt).toBe(revokedTime);
  });

  test('findLeaseForSubjectToolWorkspace matching behavior', () => {
    GrantVaultSqliteStore.createLease(mockLease);

    // Exact match
    const found = GrantVaultSqliteStore.findLeaseForSubjectToolWorkspace(
      'user-alice',
      'fs:read_file',
      '/home/workspace/a'
    );
    expect(found.length).toBe(1);
    expect(found[0].leaseId).toBe('lease-test-1');

    // Mismatched subject ID does not leak
    const badSubject = GrantVaultSqliteStore.findLeaseForSubjectToolWorkspace(
      'user-bob',
      'fs:read_file',
      '/home/workspace/a'
    );
    expect(badSubject.length).toBe(0);

    // Mismatched workspace ID does not leak
    const badWorkspace = GrantVaultSqliteStore.findLeaseForSubjectToolWorkspace(
      'user-alice',
      'fs:read_file',
      '/home/workspace/b'
    );
    expect(badWorkspace.length).toBe(0);

    // Mismatched tool qualified name does not leak
    const badTool = GrantVaultSqliteStore.findLeaseForSubjectToolWorkspace(
      'user-alice',
      'fs:write_file',
      '/home/workspace/a'
    );
    expect(badTool.length).toBe(0);
  });

  test('clearForTests throws error outside test mode', () => {
    const oldEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(() => GrantVaultSqliteStore.clearForTests()).toThrow(
        'clearForTests is only allowed in test environment'
      );
    } finally {
      process.env.NODE_ENV = oldEnv;
    }
  });
});
