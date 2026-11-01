import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { WorkspaceTaskMandateService } from '../../../../src/domain/execution/application/WorkspaceTaskMandateService.js';
import {
  GitReversibilityProvider,
  ReversibilityProviderRegistry,
  ShadowStashReversibilityProvider,
} from '../../../../src/domain/governance/infrastructure/reversibility/ReversibilityProvider';
import { WorkspaceResolver } from '../../../../src/domain/security/WorkspaceResolver';
import type { SecurityAuditLogger } from '../../../../src/domain/security/application/services/SecurityAuditLogger';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('WorkspaceTaskMandateService delegation and reversibility', () => {
  const baseTimeMs = Date.parse('2026-10-15T12:00:00.000Z');
  let clockMs = baseTimeMs;
  let service: WorkspaceTaskMandateService;
  let auditEvents: Array<{ event: string; reason?: string; metadata?: Record<string, unknown> }>;
  let tempDir: string;
  let registry: ReversibilityProviderRegistry;

  beforeAll(() => {
    tempDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mandate-delegation-')));
    jest.spyOn(WorkspaceResolver, 'resolve').mockReturnValue(tempDir);
    jest.spyOn(WorkspaceResolver, 'ensurePathInsideWorkspace').mockImplementation((_root: string, dir: string) => dir);
  });

  afterAll(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch { /* intentionally empty */ }
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    clockMs = baseTimeMs;
    auditEvents = [];
    const auditLogger = {
      logWorkspaceEvent: (entry: { event: string; reason?: string; metadata?: Record<string, unknown> }) => {
        auditEvents.push(entry);
      },
    };
    registry = new ReversibilityProviderRegistry();
    service = new WorkspaceTaskMandateService(asPartial<SecurityAuditLogger>(auditLogger), () => clockMs, registry);
  });

  function activateParentMandate(overrides: Record<string, unknown> = {}) {
    service.proposeMandate('ws-delegation', {
      description: 'Parent mandate',
      targetDirectories: [path.join(tempDir, 'src')],
      allowedOperations: ['filesystem.read', 'filesystem.write', 'command.run'],
      allowedBinaries: ['npm', 'git'],
      maxRiskLevel: 'MEDIUM',
      allowPackageInstall: true,
      allowNetwork: true,
      ...overrides,
    });
    const parent = service.resolveMandate('ws-delegation', true);
    expect(parent).not.toBeNull();
    return parent!;
  }

  function delegate(parent: { mandateId: string }, overrides: Record<string, unknown> = {}) {
    return service.delegateMandate('ws-delegation', {
      parentMandateId: parent.mandateId,
      description: 'Delegated child scope',
      targetDirectories: [path.join(tempDir, 'src', 'components')],
      allowedOperations: ['filesystem.read'],
      allowedBinaries: ['npm'],
      maxRiskLevel: 'LOW',
      allowPackageInstall: false,
      allowNetwork: false,
      delegatedByAgent: 'subagent:coder-1',
      cleanHistory: true,
      ...overrides,
    });
  }

  describe('Strict Attenuation delegation chain (CORRECTION D invariant)', () => {
    it('activates an attenuated delegation that carries no invariolate capability class', () => {
      const outcome = delegate(activateParentMandate());
      expect(outcome.status).toBe('active');
      expect(outcome.mandate).not.toBeNull();
      expect(outcome.mandate?.parentMandateId).toBeTruthy();
      expect(outcome.mandate?.delegatedByAgent).toBe('subagent:coder-1');
      expect(service.getDelegatedMandate(outcome.mandate!.mandateId)?.mandateId).toBe(outcome.mandate!.mandateId);
      expect(auditEvents.some((e) => e.event === 'workspace_task_mandate_delegated')).toBe(true);
    });

    it('GATE 4: an amplified delegation by a subagent fails closed (never activates, never cards)', () => {
      // network was not conceded by the parent
      const networkParent = activateParentMandate({ allowNetwork: false });
      const networkAmplification = delegate(networkParent, { allowNetwork: true });
      expect(networkAmplification.status).toBe('attenuation_violation');
      expect(networkAmplification.mandate).toBeNull();
      expect(networkAmplification.cardApprovalId).toBeNull();
      expect(networkAmplification.violations[0]).toContain('network access was not conceded');

      // binary outside the parent allowlist
      const binaryAmplification = delegate(activateParentMandate(), { allowedBinaries: ['curl'] });
      expect(binaryAmplification.status).toBe('attenuation_violation');
      expect(binaryAmplification.violations[0]).toContain('binary "curl" is not part of the parent mandate allowlist');

      // target directory outside the parent scope
      const pathAmplification = delegate(activateParentMandate(), {
        targetDirectories: [path.join(tempDir, 'outside')],
      });
      expect(pathAmplification.status).toBe('attenuation_violation');
      expect(pathAmplification.violations[0]).toContain('outside the parent mandate targets');

      // operation outside the parent scope (parent concedes read/write/command.run only)
      const operationAmplification = delegate(activateParentMandate(), {
        allowedOperations: ['filesystem.mkdir'],
        allowedBinaries: ['npm'],
        targetDirectories: [path.join(tempDir, 'src')],
      });
      expect(operationAmplification.status).toBe('attenuation_violation');
      expect(operationAmplification.violations[0]).toContain('operation "filesystem.mkdir" is not part of the parent mandate');

      // risk ceiling raised above the parent
      const riskAmplification = delegate(activateParentMandate({ maxRiskLevel: 'LOW' }), {
        maxRiskLevel: 'MEDIUM',
        allowedOperations: ['filesystem.read'],
      });
      expect(riskAmplification.status).toBe('attenuation_violation');
      expect(riskAmplification.violations[0]).toContain('ceiling');

      expect(
        auditEvents.filter((e) => e.event === 'workspace_task_mandate_delegation_refused').length,
      ).toBeGreaterThanOrEqual(5);
    });

    it('refuses delegation when the parent mandate is not the active one', () => {
      const outcome = service.delegateMandate('ws-delegation', {
        parentMandateId: 'mandate-not-active',
        description: 'Orphan delegation',
        targetDirectories: [path.join(tempDir, 'src')],
        allowedOperations: ['filesystem.read'],
        allowedBinaries: [],
        maxRiskLevel: 'LOW',
        allowPackageInstall: false,
        allowNetwork: false,
        delegatedByAgent: 'subagent:coder-1',
        cleanHistory: true,
      });
      expect(outcome.status).toBe('attenuation_violation');
      expect(outcome.mandate).toBeNull();
    });

    it('always cards an invariolate capability class even with a clean history (CORRECTION D)', async () => {
      const { resetUnifiedApprovalHarness, getUnifiedApprovalHarness } = await import(
        '../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js'
      );
      resetUnifiedApprovalHarness();
      // Parent concedes the network, the child attenuates everything else away —
      // the delegation is VALID but still carries network.external.
      const outcome = delegate(activateParentMandate(), { allowNetwork: true });
      expect(outcome.status).toBe('approval_required');
      expect(outcome.cardApprovalId).toBeTruthy();
      expect(outcome.mandate).toBeNull();
      expect(outcome.reason).toContain('network.external');

      const pending = getUnifiedApprovalHarness()
        .getQueueService()
        .getPendingItems({ sessionId: 'ws-delegation' });
      expect(pending.some((item) => item.approvalId === outcome.cardApprovalId)).toBe(true);
      expect(auditEvents.some((e) => e.event === 'workspace_task_mandate_delegation_card_required')).toBe(true);
      resetUnifiedApprovalHarness();
    });

    it('cascade-revokes delegated children when the parent mandate is revoked', () => {
      const outcome = delegate(activateParentMandate());
      expect(outcome.status).toBe('active');
      service.revokeMandate('ws-delegation');
      expect(service.getDelegatedMandate(outcome.mandate!.mandateId)).toBeNull();
      expect(auditEvents.some((e) => e.event === 'workspace_task_mandate_delegation_revoked')).toBe(true);
    });
  });

  describe('Reversibility lock for in-zone writes (FASE 1.4)', () => {
    it('degrades the write to a one-shot card when no provider covers the path', () => {
      activateParentMandate();
      const check = service.checkWriteApproval(
        'ws-delegation',
        tempDir,
        path.join(tempDir, 'src', 'App.tsx'),
        'filesystem.write',
      );
      expect(check.allowed).toBe(false);
      expect(check.blockFallback).toBe(true);
      expect(check.reason).toContain('No active reversibility provider covers this path');
      expect(auditEvents.some((e) => e.event === 'workspace_write_reversibility_degraded')).toBe(true);
    });

    it('auto-approves the write when a provider covers the path', () => {
      registry.register({
        id: 'test-git',
        coversWriteTo: () => ({ covered: true, providerId: 'test-git', reason: 'unit test coverage' }),
      });
      activateParentMandate();
      const check = service.checkWriteApproval(
        'ws-delegation',
        tempDir,
        path.join(tempDir, 'src', 'App.tsx'),
        'filesystem.write',
      );
      expect(check.allowed).toBe(true);
      const approved = auditEvents.find((e) => e.event === 'filesystem_write_auto_approved_by_task_mandate');
      expect(approved?.metadata?.reversibilityProviderId).toBe('test-git');
    });

    it('keeps commands outside the reversibility lock (commands are gated by their own policy)', () => {
      activateParentMandate();
      const check = service.checkCommandApproval(
        'ws-delegation',
        tempDir,
        'npm test',
        path.join(tempDir, 'src'),
        'LOW',
      );
      expect(check.allowed).toBe(true);
    });
  });
});

describe('ReversibilityProvider implementations (real adapters)', () => {
  let repoDir: string;

  beforeAll(() => {
    repoDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-reversibility-git-')));
    execSync('git init -q', { cwd: repoDir });
    execSync('git -c user.email=test@zavorth -c user.name=zavorth commit -q --allow-empty -m init', { cwd: repoDir });
    fs.writeFileSync(path.join(repoDir, 'tracked.txt'), 'committed content', 'utf8');
    execSync('git add tracked.txt', { cwd: repoDir });
    execSync('git -c user.email=test@zavorth -c user.name=zavorth commit -q -m tracked', { cwd: repoDir });
  });

  afterAll(() => {
    try {
      fs.rmSync(repoDir, { recursive: true, force: true });
    } catch { /* intentionally empty */ }
  });

  describe('GitReversibilityProvider', () => {
    const provider = new GitReversibilityProvider();

    it('covers a tracked, unmodified file (git checkout reverts the write)', () => {
      const coverage = provider.coversWriteTo(repoDir, path.join(repoDir, 'tracked.txt'));
      expect(coverage.covered).toBe(true);
    });

    it('covers a brand-new file (deleting it restores the prior state)', () => {
      const coverage = provider.coversWriteTo(repoDir, path.join(repoDir, 'fresh-new-file.txt'));
      expect(coverage.covered).toBe(true);
    });

    it('refuses coverage for an existing untracked file (content would be lost)', () => {
      fs.writeFileSync(path.join(repoDir, 'untracked.txt'), 'precious uncommitted', 'utf8');
      const coverage = provider.coversWriteTo(repoDir, path.join(repoDir, 'untracked.txt'));
      expect(coverage.covered).toBe(false);
    });

    it('refuses coverage for a tracked file with uncommitted changes', () => {
      fs.writeFileSync(path.join(repoDir, 'tracked.txt'), 'modified content', 'utf8');
      const coverage = provider.coversWriteTo(repoDir, path.join(repoDir, 'tracked.txt'));
      expect(coverage.covered).toBe(false);
      execSync('git checkout -- tracked.txt', { cwd: repoDir });
    });

    it('is inactive outside a git work tree', () => {
      const nonGitDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-reversibility-plain-')));
      try {
        const coverage = provider.coversWriteTo(nonGitDir, path.join(nonGitDir, 'any.txt'));
        expect(coverage.covered).toBe(false);
        expect(coverage.reason).toContain('not a git work tree');
      } finally {
        fs.rmSync(nonGitDir, { recursive: true, force: true });
      }
    });
  });

  describe('ShadowStashReversibilityProvider', () => {
    const provider = new ShadowStashReversibilityProvider();

    it('snapshots existing content and records absence markers', () => {
      const stashDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-reversibility-stash-')));
      try {
        const existing = path.join(stashDir, 'existing.txt');
        fs.writeFileSync(existing, 'current bytes', 'utf8');
        expect(provider.coversWriteTo(stashDir, existing).covered).toBe(true);
        expect(provider.coversWriteTo(stashDir, path.join(stashDir, 'missing.txt')).covered).toBe(true);

        const stashFiles = fs.readdirSync(path.join(stashDir, '.zavorth', 'reversibility', 'shadow-stash'));
        expect(stashFiles.length).toBe(2);
      } finally {
        fs.rmSync(stashDir, { recursive: true, force: true });
      }
    });

    it('refuses binary current content honestly', () => {
      const binDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-reversibility-bin-')));
      try {
        const binary = path.join(binDir, 'blob.bin');
        fs.writeFileSync(binary, Buffer.from([0x00, 0x01, 0x02, 0x00]));
        const coverage = provider.coversWriteTo(binDir, binary);
        expect(coverage.covered).toBe(false);
        expect(coverage.reason).toContain('binary');
      } finally {
        fs.rmSync(binDir, { recursive: true, force: true });
      }
    });
  });
});
