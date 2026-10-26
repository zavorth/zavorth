import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ZavorthPersistentApprovalPolicyService } from '../../../../../src/domain/governance/infrastructure/policy/ZavorthPersistentApprovalPolicyService';
import {
  UnifiedApprovalHarnessService,
  type HarnessPendingApprovalRecord,
} from '../../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { GrantVaultSqliteStore } from '../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

describe('ZavorthPersistentApprovalPolicyService', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-persistent-approval-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  afterAll(() => {
    GrantVaultSqliteStore.setDefaultStore(null);
  });

  /**
   * Hermetic challenge setup: a real in-memory harness (true TTL semantics)
   * plus a stub owner verifier so the fail-closed chain is exercised without
   * the actor store.
   */
  function buildChallengeService(
    rootDir: string,
    options: { owner?: boolean; ownerVerifierMissing?: boolean } = {},
  ) {
    GrantVaultSqliteStore.setDefaultStore(new GrantVaultSqliteStore({ dbPath: ':memory:' }));
    const harness = new UnifiedApprovalHarnessService({ lifecycleBus: new SystemLifecycleBus() });
    const service = new ZavorthPersistentApprovalPolicyService({
      projectRoot: rootDir,
      now: () => new Date('2026-05-18T10:00:00.000Z'),
      approvalHarness: harness,
      ...(options.ownerVerifierMissing
        ? {}
        : { ownerVerifier: { isOwnerOnSurface: () => options.owner !== false } }),
    });
    return { harness, service };
  }

  it('grants scoped reusable approval with ttl, receipts and no broad critical mode', () => {
    const service = new ZavorthPersistentApprovalPolicyService({
      projectRoot: root,
      now: () => new Date('2026-05-18T10:00:00.000Z'),
    });

    const policy = service.grant({
      surface: 'skill-curator-live-loop',
      actions: ['metadata-repair'],
      maxRisk: 'low',
      ttlDays: 7,
      reason: 'Allow routine metadata upkeep.',
    });
    const snapshot = service.buildSnapshot();

    expect(policy.id).toContain('pap-skill-curator-live-loop');
    expect(policy.actions).toEqual(['metadata-repair']);
    expect(policy.maxRisk).toBe('low');
    expect(policy.expiresAt).toBe('2026-05-25T10:00:00.000Z');
    expect(snapshot.summary.enabled).toBe(1);
    expect(snapshot.safety).toEqual(expect.objectContaining({
      noCriticalAutoApproval: true,
      destructivePreviewMustBeExplicit: true,
      receiptRequired: true,
    }));
    expect(() => service.grant({
      surface: 'skill-curator-live-loop',
      maxRisk: 'critical',
    })).toThrow(/critical/i);
    expect(findReceipts(root).length).toBe(1);
  });

  it('resolves only matching action, risk and destructive preview scope', () => {
    const service = new ZavorthPersistentApprovalPolicyService({
      projectRoot: root,
      now: () => new Date('2026-05-18T10:00:00.000Z'),
    });

    service.grant({
      surface: 'skill-curator-live-loop',
      actions: ['metadata-repair'],
      maxRisk: 'low',
      ttlDays: 30,
    });

    expect(service.resolve({
      surface: 'skill-curator-live-loop',
      actions: ['metadata-repair'],
      maxRisk: 'low',
      destructivePreview: false,
    }).allowed).toBe(true);
    expect(service.resolve({
      surface: 'skill-curator-live-loop',
      actions: ['merge-candidates'],
      maxRisk: 'medium',
      destructivePreview: true,
    }).allowed).toBe(false);
  });

  it('can be revoked and no longer resolves after revocation', () => {
    const service = new ZavorthPersistentApprovalPolicyService({ projectRoot: root });
    const policy = service.grant({
      surface: 'skill-curator-live-loop',
      actions: ['metadata-repair'],
      maxRisk: 'low',
    });

    expect(service.revoke(policy.id)).toBe(true);
    expect(service.resolve({
      surface: 'skill-curator-live-loop',
      actions: ['metadata-repair'],
      maxRisk: 'low',
      destructivePreview: false,
    }).allowed).toBe(false);
  });

  it('grants break glass via owner-verified consent challenge with ttl and hard stops', () => {
    const { harness, service } = buildChallengeService(root, { owner: true });

    const request = service.requestBreakGlassChallenge({
      surface: 'skill-curator-live-loop',
      platformActorRef: 'owner-1',
      actions: ['*'],
      maxRisk: 'high',
      ttlHours: 48,
    });

    expect(request.card.ownerOnly).toBe(true);
    expect(request.card.expiresAt).toBe('2026-05-18T10:15:00.000Z');
    expect(request.card.controls.some((control) => control.kind === 'code_entry')).toBe(true);
    expect(harness.getPendingApproval(request.challengeApprovalId)?.riskLevel).toBe('critical');

    const resolution = service.resolveBreakGlassChallenge({
      challengeApprovalId: request.challengeApprovalId,
      surface: 'skill-curator-live-loop',
      platformActorRef: 'owner-1',
      acknowledgeHardStops: true,
      actions: ['*'],
      maxRisk: 'high',
      ttlHours: 48,
    });
    const snapshot = service.buildSnapshot();

    expect(resolution.allowed).toBe(true);
    expect(resolution.policy?.mode).toBe('break-glass');
    expect(resolution.policy?.expiresAt).toBe('2026-05-19T10:00:00.000Z');
    expect(resolution.policy?.hardStops).toContain('raw-secret-read');
    expect(harness.getPendingApproval(request.challengeApprovalId)).toBeNull();
    expect(snapshot.summary.breakGlassActive).toBe(1);
    expect(snapshot.safety.breakGlassStillHasHardStops).toBe(true);
    expect(service.resolve({
      surface: 'skill-curator-live-loop',
      actions: ['merge-candidates'],
      maxRisk: 'medium',
      destructivePreview: true,
    }).allowed).toBe(true);
    expect(service.resolve({
      surface: 'skill-curator-live-loop',
      actions: ['raw-secret-read'],
      maxRisk: 'high',
      destructivePreview: false,
    })).toEqual(expect.objectContaining({
      allowed: false,
      reason: expect.stringContaining('hard stop'),
    }));
  });

  it('denies the challenge without explicit hard-stop acknowledgement', () => {
    const { service } = buildChallengeService(root, { owner: true });
    const request = service.requestBreakGlassChallenge({
      surface: 'skill-curator-live-loop',
      platformActorRef: 'owner-1',
    });

    const resolution = service.resolveBreakGlassChallenge({
      challengeApprovalId: request.challengeApprovalId,
      surface: 'skill-curator-live-loop',
      platformActorRef: 'owner-1',
      acknowledgeHardStops: false,
    });

    expect(resolution.allowed).toBe(false);
    expect(resolution.reason).toContain('hard-stop');
    expect(service.buildSnapshot().summary.total).toBe(0);
  });

  it('denies the challenge for a non-owner actor (fail-closed)', () => {
    const { service } = buildChallengeService(root, { owner: false });
    const request = service.requestBreakGlassChallenge({
      surface: 'skill-curator-live-loop',
      platformActorRef: 'owner-1',
    });

    const resolution = service.resolveBreakGlassChallenge({
      challengeApprovalId: request.challengeApprovalId,
      surface: 'skill-curator-live-loop',
      platformActorRef: 'stranger-9',
      acknowledgeHardStops: true,
    });

    expect(resolution.allowed).toBe(false);
    expect(resolution.reason).toContain('not the registered owner');
    expect(service.buildSnapshot().summary.total).toBe(0);
  });

  it('denies an unknown consent challenge id (fail-closed)', () => {
    const { service } = buildChallengeService(root, { owner: true });

    const resolution = service.resolveBreakGlassChallenge({
      challengeApprovalId: 'pap-challenge-ghost',
      surface: 'operator-break-glass',
      platformActorRef: 'owner-1',
      acknowledgeHardStops: true,
    });

    expect(resolution.allowed).toBe(false);
    expect(resolution.reason).toContain('Unknown consent challenge');
  });

  it('fails closed when owner verification is not wired', () => {
    const { service } = buildChallengeService(root, { owner: true, ownerVerifierMissing: true });
    const request = service.requestBreakGlassChallenge({
      surface: 'operator-break-glass',
      platformActorRef: 'owner-1',
    });

    const resolution = service.resolveBreakGlassChallenge({
      challengeApprovalId: request.challengeApprovalId,
      surface: 'operator-break-glass',
      platformActorRef: 'owner-1',
      acknowledgeHardStops: true,
    });

    expect(resolution.allowed).toBe(false);
    expect(resolution.reason).toContain('not wired');
  });

  it('denies the challenge after the decision window expired (TTL fail-closed)', () => {
    const { harness, service } = buildChallengeService(root, { owner: true });
    const expiredRecord: HarnessPendingApprovalRecord = {
      approvalId: 'pap-challenge-expired-1',
      actionName: 'governance:break-glass',
      sessionId: 'break-glass',
      riskLevel: 'critical',
      createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    };
    harness.attachStateStore({
      loadSnapshot: () => [expiredRecord],
      saveSnapshot: () => undefined,
    });

    const resolution = service.resolveBreakGlassChallenge({
      challengeApprovalId: 'pap-challenge-expired-1',
      surface: 'operator-break-glass',
      platformActorRef: 'owner-1',
      acknowledgeHardStops: true,
    });

    expect(resolution.allowed).toBe(false);
    expect(resolution.reason).toContain('expired');
  });

  it('refuses break glass resolution for critical risk', () => {
    const { service } = buildChallengeService(root, { owner: true });
    const request = service.requestBreakGlassChallenge({
      surface: 'operator-break-glass',
      platformActorRef: 'owner-1',
    });

    const resolution = service.resolveBreakGlassChallenge({
      challengeApprovalId: request.challengeApprovalId,
      surface: 'operator-break-glass',
      platformActorRef: 'owner-1',
      acknowledgeHardStops: true,
      maxRisk: 'critical',
    });

    expect(resolution.allowed).toBe(false);
    expect(resolution.reason).toContain('critical');
  });
});

function findReceipts(root: string): string[] {
  const receiptDir = path.join(root, 'data', 'approval-policies', 'receipts');
  return fs.existsSync(receiptDir) ? fs.readdirSync(receiptDir) : [];
}
