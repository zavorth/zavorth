import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { GrantVaultSqliteStore } from '../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { type PersistedGrantRecord } from '../../../../../src/contracts/approval/GrantVaultContract.js';
import { GovernedApprovalLeaseGate } from '../../../../../src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.js';
import type { ApprovalLease } from '../../../../../src/domain/governance/approval-leases/ApprovalLeaseTypes.js';

describe('GrantVaultSqliteStore', () => {
  let tempDir: string;
  let dbPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-grant-vault-test-'));
    dbPath = path.join(tempDir, 'vault.db');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best-effort temp dir cleanup
    }
  });

  it('persists grants and leases across store re-instantiations', () => {
    const fixedNow = new Date('2026-05-10T12:00:00.000Z');
    const storeA = new GrantVaultSqliteStore({ dbPath, now: () => fixedNow });

    const grant = storeA.saveGrant({
      actionName: 'tools:exec_command',
      namespace: 'tools:exec',
      scope: 'always',
      choice: 'allow',
      profileId: 'developer',
      grantedBy: 'operator-1',
      metadata: { requestedReason: 'Dev automation' },
    });

    const sampleLease: ApprovalLease = {
      leaseId: 'lease-persistent-123',
      subjectId: 'agent-dev',
      workspaceId: '/workspace/primary',
      toolQualifiedName: 'tools:exec_command',
      toolFingerprint: 'sha256-abc1234',
      riskClassAtGrant: 'medium',
      allowedOperations: ['read', 'write'],
      createdAt: fixedNow.toISOString(),
      expiresAt: new Date('2026-05-10T13:00:00.000Z').toISOString(),
      grantReason: 'Testing persistence',
      grantSource: 'test-suite',
      auditCorrelationId: 'audit-corr-1',
    };
    storeA.createLease(sampleLease);

    storeA.close();

    const storeB = new GrantVaultSqliteStore({ dbPath, now: () => fixedNow });

    const retrievedGrant = storeB.getGrant(grant.grantId);
    expect(retrievedGrant).not.toBeNull();
    expect(retrievedGrant?.actionName).toBe('tools:exec_command');
    expect(retrievedGrant?.namespace).toBe('tools:exec');
    expect(retrievedGrant?.scope).toBe('always');
    expect(retrievedGrant?.profileId).toBe('developer');
    expect(retrievedGrant?.metadata).toEqual({ requestedReason: 'Dev automation' });
    expect(retrievedGrant?.revokedAt).toBeNull();

    const retrievedLease = storeB.getLease('lease-persistent-123');
    expect(retrievedLease).toBeDefined();
    expect(retrievedLease?.leaseId).toBe('lease-persistent-123');
    expect(retrievedLease?.toolQualifiedName).toBe('tools:exec_command');
    expect(retrievedLease?.allowedOperations).toEqual(['read', 'write']);

    storeB.close();
  });

  it('executes atomic cascading revocation across grants and leases for matching namespace patterns', () => {
    const fixedNow = new Date('2026-05-10T12:00:00.000Z');
    const store = new GrantVaultSqliteStore({ dbPath, now: () => fixedNow });

    const grant1 = store.saveGrant({
      actionName: 'trust:code:eval',
      namespace: 'trust:code',
      scope: 'always',
      grantedBy: 'test-admin',
    });
    const grant2 = store.saveGrant({
      actionName: 'trust:network:curl',
      namespace: 'trust:network',
      scope: 'always',
      grantedBy: 'test-admin',
    });
    const grant3 = store.saveGrant({
      actionName: 'other:tool:read',
      namespace: 'other:tool',
      scope: 'always',
      grantedBy: 'test-admin',
    });

    store.createLease({
      leaseId: 'lease-trust-1',
      subjectId: 'sub-1',
      workspaceId: '/ws',
      toolQualifiedName: 'trust:code:eval',
      toolFingerprint: 'fp-1',
      riskClassAtGrant: 'low',
      allowedOperations: ['read'],
      createdAt: fixedNow.toISOString(),
      expiresAt: new Date('2026-05-10T13:00:00.000Z').toISOString(),
      grantReason: 'Trust test',
      grantSource: 'test',
      auditCorrelationId: 'audit-1',
    });

    store.createLease({
      leaseId: 'lease-other-1',
      subjectId: 'sub-1',
      workspaceId: '/ws',
      toolQualifiedName: 'other:tool:read',
      toolFingerprint: 'fp-2',
      riskClassAtGrant: 'low',
      allowedOperations: ['read'],
      createdAt: fixedNow.toISOString(),
      expiresAt: new Date('2026-05-10T13:00:00.000Z').toISOString(),
      grantReason: 'Other test',
      grantSource: 'test',
      auditCorrelationId: 'audit-2',
    });

    const activeBefore = store.listActiveGrants();
    expect(activeBefore).toHaveLength(3);

    const revokeResult = store.revokeNamespace('trust:*', 'Emergency security demotion');

    expect(revokeResult.namespacePattern).toBe('trust:*');
    expect(revokeResult.revokedGrantIds).toEqual(expect.arrayContaining([grant1.grantId, grant2.grantId]));
    expect(revokeResult.revokedGrantIds).not.toContain(grant3.grantId);
    expect(revokeResult.revokedLeaseIds).toEqual(['lease-trust-1']);
    expect(revokeResult.totalRevoked).toBe(3);

    const activeAfter = store.listActiveGrants();
    expect(activeAfter).toHaveLength(1);
    expect(activeAfter[0].grantId).toBe(grant3.grantId);

    const revokedGrant = store.getGrant(grant1.grantId);
    expect(revokedGrant?.revokedAt).toBe(fixedNow.toISOString());
    expect(revokedGrant?.revokeReason).toBe('Emergency security demotion');

    const revokedLease = store.getLease('lease-trust-1');
    expect(revokedLease?.revokedAt).toBe(fixedNow.toISOString());

    const activeLeases = store.listActiveLeases();
    expect(activeLeases).toHaveLength(1);
    expect(activeLeases[0].leaseId).toBe('lease-other-1');

    store.close();
  });

  it('correctly handles single grant revocation and fail-closed expiration', () => {
    const fixedNow = new Date('2026-05-10T12:00:00.000Z');
    const store = new GrantVaultSqliteStore({ dbPath, now: () => fixedNow });

    const grant = store.saveGrant({
      actionName: 'test:action',
      scope: 'duration',
      grantedBy: 'operator',
      expiresAt: new Date('2026-05-10T12:30:00.000Z').toISOString(),
    });

    const foundActive = store.findActiveGrant({
      actionName: 'test:action',
      nowIso: '2026-05-10T12:15:00.000Z',
    });
    expect(foundActive).not.toBeNull();
    expect(foundActive?.grantId).toBe(grant.grantId);

    const foundExpired = store.findActiveGrant({
      actionName: 'test:action',
      nowIso: '2026-05-10T12:35:00.000Z',
    });
    expect(foundExpired).toBeNull();

    const revoked = store.revokeGrant(grant.grantId, 'Explicit operator cancellation');
    expect(revoked).toBe(true);

    const foundAfterRevoke = store.findActiveGrant({
      actionName: 'test:action',
      nowIso: '2026-05-10T12:15:00.000Z',
    });
    expect(foundAfterRevoke).toBeNull();

    store.close();
  });

  it('integrates with GovernedApprovalLeaseGate to fail-closed on expired or revoked grants and leases', async () => {
    const store = new GrantVaultSqliteStore({ dbPath });
    const nowIso = '2026-05-10T12:00:00.000Z';
    const gate = new GovernedApprovalLeaseGate({
      grantStore: store,
      now: () => new Date(nowIso),
      requireExplicitGrantOrLease: true,
    });

    await expect(gate.assertLeaseValid('unknown_tool', {})).rejects.toThrow(
      "No active approval lease or standing grant found for tool 'unknown_tool'",
    );

    const grant = store.saveGrant({
      actionName: 'secure_tool',
      scope: 'always',
      grantedBy: 'test-suite',
    });

    await expect(gate.assertLeaseValid('secure_tool', {})).resolves.toBeUndefined();

    store.revokeGrant(grant.grantId, 'Revoked for testing');

    await expect(gate.assertLeaseValid('secure_tool', {})).rejects.toThrow(
      "Approval lease or grant for tool 'secure_tool' is expired or revoked",
    );

    store.createLease({
      leaseId: 'lease-expired-tool',
      subjectId: 'subject-1',
      workspaceId: '/workspace/1',
      toolQualifiedName: 'temporary_tool',
      toolFingerprint: 'fingerprint-123',
      riskClassAtGrant: 'low',
      allowedOperations: ['read'],
      createdAt: '2026-05-10T10:00:00.000Z',
      expiresAt: '2026-05-10T11:00:00.000Z',
      grantReason: 'Old session',
      grantSource: 'test',
      auditCorrelationId: 'audit-expired',
    });

    await expect(gate.assertLeaseValid('temporary_tool', {})).rejects.toThrow(
      "Approval lease or grant for tool 'temporary_tool' is expired or revoked",
    );

    store.close();
  });

  it('persists the optional endpoint scope across store re-instantiations (canonical form)', () => {
    const fixedNow = new Date('2026-05-10T12:00:00.000Z');
    const storeA = new GrantVaultSqliteStore({ dbPath, now: () => fixedNow });

    const baseLease = {
      leaseId: 'lease-endpoint-1',
      subjectId: 'agent-dev',
      workspaceId: '/workspace/primary',
      toolQualifiedName: 'send_webhook',
      toolFingerprint: 'sha256-endpoint',
      riskClassAtGrant: 'medium' as const,
      allowedOperations: ['execute'],
      createdAt: fixedNow.toISOString(),
      expiresAt: new Date('2026-05-10T13:00:00.000Z').toISOString(),
      grantReason: 'Endpoint-scoped approval',
      grantSource: 'test_only' as const,
      auditCorrelationId: 'audit-endpoint-1',
    };

    // Endpoint scope round-trips through the canonical identity the
    // semantic ask side compares against (standard URL parser, host-only
    // value normalizes to the absolute URL form).
    storeA.createLease({ ...baseLease, endpoint: 'https://api.partner.example.com' });
    // Absent endpoint keeps today's tool+workspace semantics.
    storeA.createLease({ ...baseLease, leaseId: 'lease-endpoint-less', auditCorrelationId: 'audit-endpoint-2' });

    storeA.close();

    const storeB = new GrantVaultSqliteStore({ dbPath, now: () => fixedNow });
    const scoped = storeB.getLease('lease-endpoint-1');
    expect(scoped?.endpoint).toBe('https://api.partner.example.com/');

    const endpointLess = storeB.getLease('lease-endpoint-less');
    expect(endpointLess).toBeDefined();
    expect(endpointLess?.endpoint).toBeUndefined();

    const found = storeB.findLeaseForSubjectToolWorkspace('agent-dev', 'send_webhook', '/workspace/primary');
    expect(found).toHaveLength(2);
    const endpoints = found.map((lease) => lease.endpoint ?? null);
    expect(endpoints).toContain('https://api.partner.example.com/');
    expect(endpoints).toContain(null);

    storeB.close();
  });

  it('fails closed when a lease carries a non-conforming endpoint scope', () => {
    const fixedNow = new Date('2026-05-10T12:00:00.000Z');
    const store = new GrantVaultSqliteStore({ dbPath, now: () => fixedNow });

    const baseLease = {
      leaseId: 'lease-endpoint-invalid',
      subjectId: 'agent-dev',
      workspaceId: '/workspace/primary',
      toolQualifiedName: 'send_webhook',
      toolFingerprint: 'sha256-endpoint',
      riskClassAtGrant: 'medium' as const,
      allowedOperations: ['execute'],
      createdAt: fixedNow.toISOString(),
      expiresAt: new Date('2026-05-10T13:00:00.000Z').toISOString(),
      grantReason: 'Invalid endpoint attempt',
      grantSource: 'test_only' as const,
      auditCorrelationId: 'audit-endpoint-3',
    };

    expect(() => store.createLease({ ...baseLease, endpoint: '' })).toThrow(/Invalid endpoint scope/);
    expect(() => store.createLease({ ...baseLease, endpoint: '   ' })).toThrow(/Invalid endpoint scope/);

    store.close();
  });
});
