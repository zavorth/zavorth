import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ContextPlane } from '../../../../src/domain/memory/application/context/contextPlane.js';
import { IsolationPlane } from '../../../../src/domain/workspace/isolation/isolationPlane.js';
import { GovernanceMetricsLedger } from '../../../../src/domain/observability/governanceMetrics.js';
import { HybridPatchEngine } from '../../../../src/domain/workspace/patch/hybridPatchEngine.js';
import { resetPolicyBundleCacheForTests, resolvePolicyBundle } from '../../../../src/domain/governance/policy/policyBundle.js';
import { UnifiedPolicyKernel } from '../../../../src/domain/governance/policy/unifiedPolicyKernel.js';
import { HandoffAuditor } from '../../../../src/domain/governance/policy/handoffAuditor.js';
import { SecuritySessionBreaker } from '../../../../src/domain/governance/policy/securitySessionBreaker.js';

const originalBundlePath = process.env.ZAVORTH_POLICY_BUNDLE_PATH;

function useBundlePath(value: string | undefined): void {
  if (value === undefined) {
    delete process.env.ZAVORTH_POLICY_BUNDLE_PATH;
  } else {
    process.env.ZAVORTH_POLICY_BUNDLE_PATH = value;
  }
  resetPolicyBundleCacheForTests();
}

describe('PolicyBundle', () => {
  afterEach(() => {
    useBundlePath(originalBundlePath);
  });

  it('falls back to built-in defaults without a file', () => {
    useBundlePath(path.join(os.tmpdir(), 'zavorth-no-such-bundle.json'));
    const bundle = resolvePolicyBundle();
    expect(bundle.source).toBe('defaults');
    expect(bundle.security.consecutiveDeniesToSuspend).toBe(3);
    expect(bundle.patch.fuzzyDriftRadius).toBe(60);
  });

  it('applies per-field file overrides and ignores unknown fields', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-bundle-'));
    try {
      const file = path.join(dir, 'bundle.json');
      fs.writeFileSync(file, JSON.stringify({
        version: 1,
        unknownSection: { whatever: true },
        security: { consecutiveDeniesToSuspend: 5 },
      }), 'utf8');
      useBundlePath(file);
      const bundle = resolvePolicyBundle();
      expect(bundle.source).toBe('file');
      expect(bundle.security.consecutiveDeniesToSuspend).toBe(5);
      expect(bundle.security.sessionDeniesToSuspend).toBe(20);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falls back per-field on invalid values', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-bundle-'));
    try {
      const file = path.join(dir, 'bundle.json');
      fs.writeFileSync(file, 'not-json', 'utf8');
      useBundlePath(file);
      expect(resolvePolicyBundle().source).toBe('defaults');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Governance wiring', () => {
  it('records kernel decisions into an isolated ledger', () => {
    const metrics = new GovernanceMetricsLedger();
    const kernel = new UnifiedPolicyKernel({
      auditor: new HandoffAuditor(),
      breaker: new SecuritySessionBreaker(),
      metrics,
      now: () => new Date('2026-01-01T00:00:00.000Z'),
    });
    kernel.evaluate({ toolName: 'read_file', target: 'notes.txt', workspace: '/repo' });
    kernel.evaluate({ toolName: 'read_file', target: '.env', workspace: '/repo' });
    const policy = metrics.snapshot().policy;
    expect(policy.total).toBe(2);
    expect(policy.hardDeny).toBe(1);
  });

  it('records patch strategy outcomes into an isolated ledger', () => {
    const metrics = new GovernanceMetricsLedger();
    const engine = new HybridPatchEngine({ metrics });
    const won = engine.applyChunks('alpha\n', [{ targetContent: 'alpha', replacementContent: 'beta' }]);
    expect(won.success).toBe(true);
    const patch = metrics.snapshot().patch;
    expect(patch.total).toBe(1);
    expect(patch.firstTry).toBe(1);
    expect(patch.successRate).toBe(1);
  });

  it('records condenser savings through the plane', () => {
    const metrics = new GovernanceMetricsLedger();
    const plane = new ContextPlane({ metrics });
    plane.condenseExecution({
      command: 'npm test',
      exitCode: 0,
      stdout: `${'passing line\n'.repeat(100)}`,
      stderr: '',
      durationMs: 1000,
    });
    const condenser = metrics.snapshot().condenser;
    expect(condenser.calls).toBe(1);
    expect(condenser.savedRatio).not.toBeNull();
    expect(Number(condenser.savedRatio)).toBeGreaterThan(0.5);
  });

  it('records isolation backend choices through the plane', async () => {
    const metrics = new GovernanceMetricsLedger();
    const source = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gov-iso-src-'));
    const runRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gov-iso-runs-'));
    try {
      fs.writeFileSync(path.join(source, 'note.txt'), 'one\n', 'utf8');
      const plane = new IsolationPlane({ mode: 'copy', runRoot, metrics });
      const provisioned = await plane.prepare({ workspaceRoot: source, runId: 'gov-1', round: 0 });
      plane.suggestExecution(provisioned.workspace);
      await plane.dispose(provisioned.workspace);
      const isolation = metrics.snapshot().isolation;
      expect(isolation.provisions).toBe(1);
      expect(isolation.byBackend).toEqual({ copy: 1 });
      expect(isolation.avgProvisionMs).not.toBeNull();
      expect(metrics.snapshot().execution.byTier).toEqual({ host: 1 });
    } finally {
      fs.rmSync(source, { recursive: true, force: true });
      fs.rmSync(runRoot, { recursive: true, force: true });
    }
  });
});
