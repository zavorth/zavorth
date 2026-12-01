import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PolicyEngine } from '../../../src/domain/security/PolicyEngine';
import {
  SecurityPolicyActivationAuditLedger,
  type SecurityPolicyActivationAuditFileSystem,
} from '../../../src/domain/security/SecurityPolicyActivationAuditLedger';
import {
  SecurityPolicyActivationService,
  type SecurityPolicyActivationAuthorityDecision,
  type SecurityPolicyActivationAuthorityRequest,
} from '../../../src/domain/security/SecurityPolicyActivationService';
import {
  SecurityPolicySnapshotStore,
  digestSecurityPolicyContent,
  type SecurityPolicy,
  type SecurityPolicyFileSystem,
} from '../../../src/domain/security/SecurityPolicySnapshotStore';

const FIXED_NOW = new Date('2026-11-24T10:00:00.000Z');

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-security-policy-activation-'));
}

function validPolicy(overrides: Partial<SecurityPolicy> = {}): SecurityPolicy {
  return {
    version: '1.0.0',
    description: 'Test security policy',
    blocked_paths: ['/etc', 'C:/Windows/System32'],
    blocked_path_patterns: ['**/.env', '**/*.pem'],
    blocked_commands: ['rm -rf /', 'format c:'],
    blocked_command_patterns: ['^rm\\s+-rf\\s+/', 'format\\s+[c-z]:'],
    allowed_workspaces: ['C:/workspace/allowed'],
    sensitive_directories: ['~/.ssh'],
    max_file_operations_per_plan: 50,
    max_command_timeout_seconds: 120,
    require_structured_plan: true,
    block_raw_text_execution: true,
    block_untrusted_content_execution: true,
    ...overrides,
  };
}

function approvingAuthority(
  decision: SecurityPolicyActivationAuthorityDecision = { approved: true },
): {
  authorize(request: SecurityPolicyActivationAuthorityRequest): SecurityPolicyActivationAuthorityDecision;
  requests: SecurityPolicyActivationAuthorityRequest[];
} {
  const requests: SecurityPolicyActivationAuthorityRequest[] = [];
  return {
    requests,
    authorize(request) {
      requests.push(request);
      return decision;
    },
  };
}

function installActiveVersion(
  store: SecurityPolicySnapshotStore,
  version = '1.0.0',
): void {
  const snapshot = store.publishSnapshot(validPolicy({ version }));
  store.publishActiveSnapshot(snapshot, { expectedActiveDigest: null });
}

function createFailingCompletionAuditLedger(root: string): {
  auditLedger: SecurityPolicyActivationAuditLedger;
  publicationCount(): number;
} {
  let publicationCount = 0;
  const failingCompletionAuditFs: SecurityPolicyActivationAuditFileSystem = {
    existsSync: fs.existsSync.bind(fs),
    mkdirSync: fs.mkdirSync.bind(fs),
    readFileSync: fs.readFileSync.bind(fs),
    writeFileSync: fs.writeFileSync.bind(fs),
    renameSync(oldPath, newPath) {
      publicationCount += 1;
      if (publicationCount === 2) {
        throw new Error('simulated completion audit failure');
      }
      fs.renameSync(oldPath, newPath);
    },
    unlinkSync: fs.unlinkSync.bind(fs),
  };

  return {
    auditLedger: new SecurityPolicyActivationAuditLedger({
      rootDir: root,
      now: () => FIXED_NOW,
      fs: failingCompletionAuditFs,
    }),
    publicationCount: () => publicationCount,
  };
}

function createRollbackFailingStore(root: string): {
  store: SecurityPolicySnapshotStore;
  pointerRenameCount(): number;
} {
  let pointerRenameCount = 0;
  const rollbackFailingFs: SecurityPolicyFileSystem = {
    existsSync: fs.existsSync.bind(fs),
    mkdirSync: fs.mkdirSync.bind(fs),
    readFileSync: fs.readFileSync.bind(fs),
    writeFileSync: fs.writeFileSync.bind(fs),
    renameSync(oldPath, newPath) {
      if (path.basename(newPath) === 'active.json') {
        pointerRenameCount += 1;
        if (pointerRenameCount === 2) {
          throw new Error('simulated rollback failure');
        }
      }
      fs.renameSync(oldPath, newPath);
    },
    unlinkSync: fs.unlinkSync.bind(fs),
  };

  return {
    store: new SecurityPolicySnapshotStore({
      rootDir: root,
      now: () => FIXED_NOW,
      fs: rollbackFailingFs,
    }),
    pointerRenameCount: () => pointerRenameCount,
  };
}

describe('SecurityPolicyActivationService', () => {
  let root: string;
  let store: SecurityPolicySnapshotStore;

  beforeEach(() => {
    root = tempRoot();
    store = new SecurityPolicySnapshotStore({ rootDir: root, now: () => FIXED_NOW });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('accepts an authorized version and publishes evidence for the activation', async () => {
    installActiveVersion(store);
    const activeBefore = store.readActive();
    const authority = approvingAuthority();
    const service = new SecurityPolicyActivationService({
      store,
      authority,
      now: () => FIXED_NOW,
    });
    const candidate = validPolicy({ version: '2.0.0' });

    const result = await service.activate({
      candidate,
      actorId: 'operator-1',
      origin: 'operator',
      reason: 'Approved policy rollout',
    });

    expect(result.accepted).toBe(true);
    expect(result.code).toBe('ACTIVATED');
    expect(result.durableActivePointer).toEqual({
      candidatePublished: true,
      state: 'candidate-active',
    });
    expect(result.livePolicyReload).toEqual({ status: 'not-configured' });
    expect(result.auditEntry?.eventType).toBe('activation.accepted');
    expect(result.completionAuditEntry?.eventType).toBe('activation.completed');
    expect(store.readActive()?.snapshot.version).toBe('2.0.0');
    expect(authority.requests).toHaveLength(1);

    const audit = new SecurityPolicyActivationAuditLedger({ rootDir: root, now: () => FIXED_NOW });
    const entries = audit.tail(10);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      eventType: 'activation.accepted',
      actorId: 'operator-1',
      origin: 'operator',
      candidateVersion: '2.0.0',
      currentVersion: '1.0.0',
      candidateDigest: digestSecurityPolicyContent(candidate),
    });
    expect(entries[1]).toMatchObject({
      eventType: 'activation.completed',
      actorId: 'operator-1',
      origin: 'operator',
      candidateVersion: '2.0.0',
      currentVersion: '1.0.0',
      candidateDigest: digestSecurityPolicyContent(candidate),
      currentDigest: activeBefore?.snapshot.digest,
      previousActiveDigest: activeBefore?.manifestDigest,
    });
    expect(entries[1].previousHash).toBe(entries[0].entryHash);
    expect(audit.verify().valid).toBe(true);
  });

  it('reloads the newly active policy exactly once after a successful activation', async () => {
    installActiveVersion(store);
    const engine = new PolicyEngine({
      policyPath: path.join(root, 'missing-security-policy.json'),
      snapshotStore: store,
    });
    let reloadCount = 0;
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority(),
      livePolicyReloader: {
        reload() {
          reloadCount += 1;
          engine.reload();
        },
      },
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.code).toBe('ACTIVATED');
    expect(result.livePolicyReload).toEqual({ status: 'completed' });
    expect(reloadCount).toBe(1);
    expect(engine.isPolicyAvailable()).toBe(true);
    expect(engine.getPolicy().version).toBe('2.0.0');
  });

  it('reports a failed live reload without rejecting a durably completed activation', async () => {
    installActiveVersion(store);
    const secret = 'sk-abcdefghijklmnopqrstuvwxyz123456';
    let reloadCount = 0;
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority(),
      livePolicyReloader: {
        reload() {
          reloadCount += 1;
          throw new Error(`reload exploded for ${secret}`);
        },
      },
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result).toMatchObject({
      accepted: true,
      status: 'accepted',
      code: 'ACTIVATED_LIVE_RELOAD_FAILED',
      durableActivePointer: {
        candidatePublished: true,
        state: 'candidate-active',
      },
      livePolicyReload: {
        status: 'failed',
      },
    });
    expect(result.livePolicyReload.error).toContain('[redacted');
    expect(result.livePolicyReload.error).not.toContain(secret);
    expect(result.reason).toMatch(/durably published.*live policy reload failed/i);
    expect(result.reason).not.toMatch(/previous active policy was restored/i);
    expect(result.completionAuditEntry?.eventType).toBe('activation.completed');
    expect(reloadCount).toBe(1);
    expect(store.readActive()?.snapshot.version).toBe('2.0.0');

    const audit = new SecurityPolicyActivationAuditLedger({ rootDir: root, now: () => FIXED_NOW });
    expect(audit.tail(10).map((entry) => entry.eventType)).toEqual([
      'activation.accepted',
      'activation.completed',
    ]);
    expect(audit.verify().valid).toBe(true);
  });

  it('does not reload the live policy when activation is rejected before publication', async () => {
    installActiveVersion(store);
    let reloadCount = 0;
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority({ approved: false, reason: 'not approved' }),
      livePolicyReloader: {
        reload() {
          reloadCount += 1;
        },
      },
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.code).toBe('AUTHORITY_DENIED');
    expect(result.durableActivePointer).toEqual({
      candidatePublished: false,
      state: 'unchanged',
    });
    expect(result.livePolicyReload).toEqual({ status: 'not-attempted' });
    expect(reloadCount).toBe(0);
    expect(store.readActive()?.snapshot.version).toBe('1.0.0');
  });

  it('orders snapshot publication, prepared audit, pointer replacement, and completion audit', async () => {
    installActiveVersion(store);
    const operations: string[] = [];
    const recordingStoreFs: SecurityPolicyFileSystem = {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync(oldPath, newPath) {
        operations.push(path.basename(newPath) === 'active.json' ? 'active-pointer' : 'snapshot');
        fs.renameSync(oldPath, newPath);
      },
      unlinkSync: fs.unlinkSync.bind(fs),
    };
    const recordingStore = new SecurityPolicySnapshotStore({
      rootDir: root,
      now: () => FIXED_NOW,
      fs: recordingStoreFs,
    });
    let auditPublicationCount = 0;
    const recordingAuditFs: SecurityPolicyActivationAuditFileSystem = {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync(oldPath, newPath) {
        auditPublicationCount += 1;
        operations.push(auditPublicationCount === 1 ? 'prepared-audit' : 'completion-audit');
        fs.renameSync(oldPath, newPath);
      },
      unlinkSync: fs.unlinkSync.bind(fs),
    };
    const auditLedger = new SecurityPolicyActivationAuditLedger({
      rootDir: root,
      now: () => FIXED_NOW,
      fs: recordingAuditFs,
    });
    const service = new SecurityPolicyActivationService({
      store: recordingStore,
      authority: approvingAuthority(),
      auditLedger,
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.code).toBe('ACTIVATED');
    expect(operations).toEqual([
      'snapshot',
      'prepared-audit',
      'active-pointer',
      'completion-audit',
    ]);
    const entries = auditLedger.tail(10);
    expect(entries.map((entry) => entry.eventType)).toEqual([
      'activation.accepted',
      'activation.completed',
    ]);
    expect(entries[0].sequence).toBe(1);
    expect(entries[0].previousHash).toBe('genesis');
    expect(entries[1].sequence).toBe(2);
    expect(entries[1].previousHash).toBe(entries[0].entryHash);
    expect(auditLedger.verify().valid).toBe(true);
  });

  it('rejects an invalid policy without changing the active manifest or current snapshot', async () => {
    installActiveVersion(store);
    const manifestBefore = fs.readFileSync(store.getActiveManifestPath(), 'utf8');
    const activeBefore = store.readActive();
    const authority = approvingAuthority();
    const service = new SecurityPolicyActivationService({ store, authority, now: () => FIXED_NOW });

    const result = await service.activate({
      candidate: { ...validPolicy({ version: '2.0.0' }), unknown_key: true },
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.accepted).toBe(false);
    expect(result.code).toBe('INVALID_POLICY');
    expect(authority.requests).toHaveLength(0);
    expect(fs.readFileSync(store.getActiveManifestPath(), 'utf8')).toBe(manifestBefore);
    expect(store.readActive()?.snapshot.digest).toBe(activeBefore?.snapshot.digest);

    const audit = new SecurityPolicyActivationAuditLedger({ rootDir: root, now: () => FIXED_NOW });
    expect(audit.tail(1).map((entry) => entry.eventType)).toEqual(['activation.rejected']);
  });

  it('rejects a same-version conflict and keeps the previous policy usable', async () => {
    installActiveVersion(store);
    const manifestBefore = fs.readFileSync(store.getActiveManifestPath(), 'utf8');
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority(),
    });

    const result = await service.activate({
      candidate: validPolicy({ description: 'conflicting same-version policy' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.accepted).toBe(false);
    expect(result.code).toBe('VERSION_CONFLICT');
    expect(fs.readFileSync(store.getActiveManifestPath(), 'utf8')).toBe(manifestBefore);
    expect(store.readActive()?.snapshot.policy.description).toBe('Test security policy');
  });

  it('rejects agent-origin activation without verified non-agent approval', async () => {
    installActiveVersion(store);
    const authority = approvingAuthority();
    const service = new SecurityPolicyActivationService({ store, authority, now: () => FIXED_NOW });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'agent-1',
      origin: 'agent',
    });

    expect(result.accepted).toBe(false);
    expect(result.code).toBe('AGENT_APPROVAL_REQUIRED');
    expect(authority.requests).toHaveLength(0);
    expect(store.readActive()?.snapshot.version).toBe('1.0.0');
  });

  it('accepts agent-origin activation only with a proof verified by the trusted authority', async () => {
    installActiveVersion(store);
    const candidate = validPolicy({ version: '2.0.0' });
    const candidateDigest = digestSecurityPolicyContent(candidate);
    const authority = approvingAuthority({
      approved: true,
      verifiedNonAgentApproval: true,
      approvalReference: 'approval-1',
      approvalProof: {
        reference: 'approval-1',
        digest: candidateDigest,
        verifiedNonAgent: true,
      },
    });
    const service = new SecurityPolicyActivationService({ store, authority, now: () => FIXED_NOW });

    const result = await service.activate({
      candidate,
      actorId: 'agent-1',
      origin: 'agent',
      approvalProof: { reference: 'approval-1', digest: candidateDigest },
    });

    expect(result.accepted).toBe(true);
    expect(store.readActive()?.snapshot.version).toBe('2.0.0');
    const audit = new SecurityPolicyActivationAuditLedger({ rootDir: root, now: () => FIXED_NOW });
    expect(audit.tail(1)[0]).toMatchObject({
      origin: 'agent',
      approvalReference: 'approval-1',
      approvalProofDigest: candidateDigest,
    });
  });

  it('records both accepted and rejected attempts without persisting secrets', async () => {
    installActiveVersion(store);
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority(),
    });

    await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
      reason: 'operator token sk-abcdefghijklmnopqrstuvwxyz123456 requested',
    });
    await service.activate({
      candidate: validPolicy({ version: '3.0.0', max_file_operations_per_plan: 0 }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    const audit = new SecurityPolicyActivationAuditLedger({ rootDir: root, now: () => FIXED_NOW });
    const entries = audit.tail(10);
    expect(entries.map((entry) => entry.eventType)).toEqual([
      'activation.accepted',
      'activation.completed',
      'activation.rejected',
    ]);
    const serialized = fs.readFileSync(audit.getLedgerPath(), 'utf8');
    expect(serialized).not.toContain('sk-abcdefghijklmnopqrstuvwxyz123456');
    expect(serialized).toContain('[redacted');
  });

  it('keeps the last valid active snapshot when pointer publication fails', async () => {
    installActiveVersion(store);
    const manifestBefore = fs.readFileSync(store.getActiveManifestPath(), 'utf8');
    const activeBefore = store.readActive();
    const failingStoreFs: SecurityPolicyFileSystem = {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync(oldPath, newPath) {
        if (path.basename(newPath) === 'active.json') {
          throw new Error('simulated pointer failure');
        }
        fs.renameSync(oldPath, newPath);
      },
      unlinkSync: fs.unlinkSync.bind(fs),
    };
    const failingStore = new SecurityPolicySnapshotStore({
      rootDir: root,
      now: () => FIXED_NOW,
      fs: failingStoreFs,
    });
    const service = new SecurityPolicyActivationService({
      store: failingStore,
      authority: approvingAuthority(),
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.accepted).toBe(false);
    expect(result.code).toBe('ACTIVE_POINTER_PUBLICATION_FAILED');
    expect(fs.readFileSync(store.getActiveManifestPath(), 'utf8')).toBe(manifestBefore);
    expect(store.readActive()?.manifestDigest).toBe(activeBefore?.manifestDigest);
    expect(store.readActive()?.snapshot.version).toBe('1.0.0');

    const audit = new SecurityPolicyActivationAuditLedger({ rootDir: root, now: () => FIXED_NOW });
    const entries = audit.tail(10);
    expect(entries.map((entry) => entry.eventType)).toEqual([
      'activation.accepted',
      'activation.rejected',
    ]);
    expect(entries.some((entry) => entry.eventType === 'activation.completed')).toBe(false);
    expect(entries[1].previousHash).toBe(entries[0].entryHash);
    expect(audit.verify().valid).toBe(true);
  });

  it('restores the previous pointer and reports a completion audit failure', async () => {
    installActiveVersion(store);
    const activeBefore = store.readActive();
    const manifestBefore = fs.readFileSync(store.getActiveManifestPath(), 'utf8');
    const { auditLedger } = createFailingCompletionAuditLedger(root);
    let reloadCount = 0;
    let versionAtReload: string | null = null;
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority(),
      auditLedger,
      livePolicyReloader: {
        reload() {
          reloadCount += 1;
          versionAtReload = store.readActive()?.snapshot.version ?? null;
        },
      },
      now: () => FIXED_NOW,
    });
    const candidate = validPolicy({ version: '2.0.0' });

    const result = await service.activate({
      candidate,
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.accepted).toBe(false);
    expect(result.status).toBe('rejected');
    expect(result.code).toBe('COMPLETION_AUDIT_PUBLICATION_FAILED');
    expect(result.auditPublicationFailed).toBe(true);
    expect(reloadCount).toBe(1);
    expect(versionAtReload).toBe('1.0.0');
    expect(result.completionAuditEntry).toBeUndefined();
    expect(result.reason).toMatch(/completion audit.*previous active policy was restored/i);
    expect(result.active?.snapshot.version).toBe('1.0.0');
    expect(store.readActive()?.snapshot.version).toBe('1.0.0');
    expect(store.readActive()?.manifestDigest).toBe(activeBefore?.manifestDigest);
    expect(fs.readFileSync(store.getActiveManifestPath(), 'utf8')).toBe(manifestBefore);
    expect(store.readSnapshot(result.snapshot?.digest ?? '').policy.version).toBe('2.0.0');

    const persistedAudit = new SecurityPolicyActivationAuditLedger({ rootDir: root, now: () => FIXED_NOW });
    const entries = persistedAudit.tail(10);
    expect(entries.map((entry) => entry.eventType)).toEqual(['activation.accepted']);
    expect(entries[0].previousHash).toBe('genesis');
    expect(persistedAudit.verify().valid).toBe(true);
  });

  it('keeps the completion-audit failure primary when live reload also fails after rollback', async () => {
    installActiveVersion(store);
    const { auditLedger } = createFailingCompletionAuditLedger(root);
    const secret = 'sk-abcdefghijklmnopqrstuvwxyz123456';
    let reloadCount = 0;
    let versionAtReload: string | null = null;
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority(),
      auditLedger,
      livePolicyReloader: {
        reload() {
          reloadCount += 1;
          versionAtReload = store.readActive()?.snapshot.version ?? null;
          throw new Error(`reload exploded for ${secret}`);
        },
      },
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result).toMatchObject({
      accepted: false,
      status: 'rejected',
      code: 'COMPLETION_AUDIT_PUBLICATION_FAILED',
      durableActivePointer: {
        candidatePublished: true,
        state: 'previous-restored',
      },
      livePolicyReload: {
        status: 'failed',
      },
    });
    expect(result.livePolicyReload.error).toContain('[redacted');
    expect(result.livePolicyReload.error).not.toContain(secret);
    expect(result.reason).toMatch(
      /completion audit.*previous active policy was restored.*live policy reload also failed/i,
    );
    expect(reloadCount).toBe(1);
    expect(versionAtReload).toBe('1.0.0');
    expect(result.active?.snapshot.version).toBe('1.0.0');
    expect(store.readActive()?.snapshot.version).toBe('1.0.0');

    const persistedAudit = new SecurityPolicyActivationAuditLedger({ rootDir: root, now: () => FIXED_NOW });
    expect(persistedAudit.tail(10).map((entry) => entry.eventType)).toEqual([
      'activation.accepted',
    ]);
    expect(persistedAudit.verify().valid).toBe(true);
  });

  it('reloads the actually readable pointer when completion-audit rollback fails', async () => {
    installActiveVersion(store);
    const { store: rollbackFailingStore } = createRollbackFailingStore(root);
    const { auditLedger } = createFailingCompletionAuditLedger(root);
    let reloadCount = 0;
    let versionAtReload: string | null = null;
    const service = new SecurityPolicyActivationService({
      store: rollbackFailingStore,
      authority: approvingAuthority(),
      auditLedger,
      livePolicyReloader: {
        reload() {
          reloadCount += 1;
          versionAtReload = rollbackFailingStore.readActive()?.snapshot.version ?? null;
        },
      },
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.code).toBe('ACTIVE_POINTER_ROLLBACK_FAILED');
    expect(reloadCount).toBe(1);
    expect(versionAtReload).toBe('2.0.0');
  });

  it('keeps the rollback failure primary when live reload also fails', async () => {
    installActiveVersion(store);
    const { store: rollbackFailingStore, pointerRenameCount } = createRollbackFailingStore(root);
    const { auditLedger } = createFailingCompletionAuditLedger(root);
    const secret = 'sk-abcdefghijklmnopqrstuvwxyz123456';
    let reloadCount = 0;
    let versionAtReload: string | null = null;
    const service = new SecurityPolicyActivationService({
      store: rollbackFailingStore,
      authority: approvingAuthority(),
      auditLedger,
      livePolicyReloader: {
        reload() {
          reloadCount += 1;
          versionAtReload = rollbackFailingStore.readActive()?.snapshot.version ?? null;
          throw new Error(`reload exploded for ${secret}`);
        },
      },
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result).toMatchObject({
      accepted: false,
      status: 'rejected',
      code: 'ACTIVE_POINTER_ROLLBACK_FAILED',
      durableActivePointer: {
        candidatePublished: true,
        state: 'unknown',
      },
      livePolicyReload: {
        status: 'failed',
      },
    });
    expect(result.livePolicyReload.error).toContain('[redacted');
    expect(result.livePolicyReload.error).not.toContain(secret);
    expect(result.reason).toMatch(
      /previous active policy could not be restored.*live policy reload also failed/i,
    );
    expect(reloadCount).toBe(1);
    expect(versionAtReload).toBe('2.0.0');
    expect(pointerRenameCount()).toBe(2);
    expect(rollbackFailingStore.readActive()?.snapshot.version).toBe('2.0.0');
  });

  it('leaves the live policy engine unavailable when final reload fails validation', async () => {
    installActiveVersion(store);
    const engine = new PolicyEngine({
      policyPath: path.join(root, 'missing-security-policy.json'),
      snapshotStore: store,
    });
    expect(engine.isPolicyAvailable()).toBe(true);

    let auditPublicationCount = 0;
    const corruptingAuditFs: SecurityPolicyActivationAuditFileSystem = {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync(oldPath, newPath) {
        auditPublicationCount += 1;
        if (auditPublicationCount === 2) {
          fs.writeFileSync(store.getActiveManifestPath(), '{not-json', 'utf8');
        }
        fs.renameSync(oldPath, newPath);
      },
      unlinkSync: fs.unlinkSync.bind(fs),
    };
    const auditLedger = new SecurityPolicyActivationAuditLedger({
      rootDir: root,
      now: () => FIXED_NOW,
      fs: corruptingAuditFs,
    });
    let reloadCount = 0;
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority(),
      auditLedger,
      livePolicyReloader: {
        reload() {
          reloadCount += 1;
          engine.reload();
        },
      },
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.code).toBe('ACTIVATED');
    expect(reloadCount).toBe(1);
    expect(engine.isPolicyAvailable()).toBe(false);
    expect(engine.getPolicySource()).toBe('unavailable');
    expect(engine.getPolicyLoadError()).toMatch(/active manifest/i);
  });

  it('fails closed without changing the pointer when audit publication fails', async () => {
    installActiveVersion(store);
    const manifestBefore = fs.readFileSync(store.getActiveManifestPath(), 'utf8');
    const failingAuditFs: SecurityPolicyActivationAuditFileSystem = {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync() {
        throw new Error('simulated audit failure');
      },
      unlinkSync: fs.unlinkSync.bind(fs),
    };
    const auditLedger = new SecurityPolicyActivationAuditLedger({
      rootDir: root,
      now: () => FIXED_NOW,
      fs: failingAuditFs,
    });
    const service = new SecurityPolicyActivationService({
      store,
      authority: approvingAuthority(),
      auditLedger,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '2.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });

    expect(result.accepted).toBe(false);
    expect(result.code).toBe('AUDIT_PUBLICATION_FAILED');
    expect(fs.readFileSync(store.getActiveManifestPath(), 'utf8')).toBe(manifestBefore);
    expect(store.readActive()?.snapshot.version).toBe('1.0.0');
  });
});
