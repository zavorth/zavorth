import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Plan } from '../../../src/contracts/core/PlanContract';
import { PolicyEngine } from '../../../src/domain/security/PolicyEngine';
import {
  SecurityPolicyActivationService,
  type SecurityPolicyActivationAuthorityRequest,
} from '../../../src/domain/security/SecurityPolicyActivationService';
import {
  SecurityPolicySnapshotStore,
  type SecurityPolicy,
} from '../../../src/domain/security/SecurityPolicySnapshotStore';

const FIXED_NOW = new Date('2026-11-24T10:00:00.000Z');

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-policy-engine-phase3-'));
}

function validPolicy(overrides: Partial<SecurityPolicy> = {}): SecurityPolicy {
  return {
    version: '1.0.0',
    description: 'Phase 3 test security policy',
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

function benignPlan(): Plan {
  return {
    plan_id: 'phase3-plan',
    objective: 'Test policy evaluation',
    target_workspace: 'C:/workspace/allowed',
    conditions: [],
    steps: [{ type: 'shell', command: 'echo hello' }],
    risk_level: 0,
    executor_recommendation: 'local',
    requires_approval: false,
  } as unknown as Plan;
}

describe('PolicyEngine Phase 3 active policy behavior', () => {
  let root: string;
  let sourcePath: string;
  let stateRoot: string;

  beforeEach(() => {
    root = tempRoot();
    sourcePath = path.join(root, 'config', 'security-policy.json');
    stateRoot = path.join(root, 'state');
    fs.mkdirSync(path.dirname(sourcePath), { recursive: true });
    fs.writeFileSync(sourcePath, JSON.stringify(validPolicy(), null, 2), 'utf8');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('bootstraps the source into an immutable snapshot and then ignores source mutations', () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: stateRoot, now: () => FIXED_NOW });
    const engine = new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });

    expect(engine.isPolicyAvailable()).toBe(true);
    expect(engine.getPolicySource()).toBe('bootstrap');
    expect(engine.getPolicy().version).toBe('1.0.0');
    expect(fs.existsSync(store.getActiveManifestPath())).toBe(true);
    expect(engine.isWorkspaceAllowed('C:/workspace/allowed/project')).toBe(true);

    fs.writeFileSync(sourcePath, JSON.stringify(validPolicy({
      version: '2.0.0',
      allowed_workspaces: ['C:/workspace/other'],
    }), null, 2), 'utf8');

    const reloaded = new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });
    expect(reloaded.getPolicySource()).toBe('active-snapshot');
    expect(reloaded.getPolicy().version).toBe('1.0.0');
    expect(reloaded.isWorkspaceAllowed('C:/workspace/allowed/project')).toBe(true);
    expect(reloaded.isWorkspaceAllowed('C:/workspace/other/project')).toBe(false);
  });

  it('loads the active snapshot even after the mutable source is removed', () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: stateRoot, now: () => FIXED_NOW });
    new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });
    fs.rmSync(sourcePath);

    const engine = new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });

    expect(engine.isPolicyAvailable()).toBe(true);
    expect(engine.getPolicy().version).toBe('1.0.0');
  });

  it('uses a newly activated snapshot instead of the mutable source file', async () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: stateRoot, now: () => FIXED_NOW });
    new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });
    const service = new SecurityPolicyActivationService({
      store,
      authority: {
        authorize(_request: SecurityPolicyActivationAuthorityRequest) {
          return { approved: true };
        },
      },
      now: () => FIXED_NOW,
    });

    const result = await service.activate({
      candidate: validPolicy({ version: '3.0.0' }),
      actorId: 'operator-1',
      origin: 'operator',
    });
    expect(result.accepted).toBe(true);

    fs.writeFileSync(sourcePath, JSON.stringify(validPolicy({ version: '4.0.0' }), null, 2), 'utf8');
    const engine = new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });

    expect(engine.getPolicy().version).toBe('3.0.0');
    expect(engine.getPolicySource()).toBe('active-snapshot');
  });

  it('fails closed when the source cannot establish a valid active policy', () => {
    fs.writeFileSync(sourcePath, JSON.stringify({ ...validPolicy(), unknown_key: true }), 'utf8');
    const store = new SecurityPolicySnapshotStore({ rootDir: stateRoot, now: () => FIXED_NOW });
    const engine = new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });

    const evaluation = engine.evaluate(benignPlan());
    expect(evaluation.allowed).toBe(false);
    expect(evaluation.violations[0].rule).toBe('POLICY_UNAVAILABLE');
    expect(engine.isCommandBlocked('echo hello')).toBe(true);
    expect(engine.isPathBlocked('C:/workspace/allowed/file.txt')).toBe(true);
    expect(engine.isWorkspaceAllowed('C:/workspace/allowed')).toBe(false);
    expect(engine.getMaxCommandTimeout()).toBe(0);
    expect(() => engine.getPolicy()).toThrow(/no valid active security policy/i);
    expect(fs.existsSync(store.getActiveManifestPath())).toBe(false);
  });

  it('fails closed without source bootstrap when an established active manifest is removed', () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: stateRoot, now: () => FIXED_NOW });
    const engine = new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });
    expect(engine.isPolicyAvailable()).toBe(true);
    expect(engine.getPolicySource()).toBe('bootstrap');

    fs.rmSync(store.getActiveManifestPath());
    fs.writeFileSync(sourcePath, JSON.stringify(validPolicy({ version: '2.0.0' }), null, 2), 'utf8');

    engine.reload();

    expect(engine.isPolicyAvailable()).toBe(false);
    expect(engine.getPolicySource()).toBe('unavailable');
    expect(engine.getPolicyLoadError()).toMatch(/manifest.*removed.*established/i);
    expect(engine.evaluate(benignPlan()).allowed).toBe(false);
    expect(fs.existsSync(store.getActiveManifestPath())).toBe(false);
  });

  it('does not bootstrap over an existing malformed active manifest', () => {
    fs.mkdirSync(stateRoot, { recursive: true });
    fs.writeFileSync(path.join(stateRoot, 'active.json'), '{not-json', 'utf8');
    const store = new SecurityPolicySnapshotStore({ rootDir: stateRoot, now: () => FIXED_NOW });
    const engine = new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });

    expect(engine.isPolicyAvailable()).toBe(false);
    expect(engine.evaluate(benignPlan()).allowed).toBe(false);
    expect(fs.readFileSync(path.join(stateRoot, 'active.json'), 'utf8')).toBe('{not-json');
  });

  it('fails closed when the active snapshot content was tampered with', () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: stateRoot, now: () => FIXED_NOW });
    new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });
    const active = store.readActive();
    expect(active).not.toBeNull();
    fs.writeFileSync(
      active!.snapshot.path,
      JSON.stringify(validPolicy({ version: '9.9.9' })),
      'utf8',
    );

    const engine = new PolicyEngine({ policyPath: sourcePath, snapshotStore: store });

    expect(engine.isPolicyAvailable()).toBe(false);
    expect(engine.evaluate(benignPlan()).allowed).toBe(false);
  });
});
