import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExecutionGateway } from '../../../src/domain/execution/infrastructure/gateway/ExecutionGateway';
import { OperationalMode } from '../../../src/domain/security/OperationalMode';
import { PolicyEngine } from '../../../src/domain/security/PolicyEngine';
import {
  CanonicalSecurityPolicyProvider,
  getCanonicalSecurityPolicyProvider,
  resolveCanonicalSecurityPolicyPaths,
} from '../../../src/domain/security/CanonicalSecurityPolicyProvider';
import type { SecurityPolicy } from '../../../src/domain/security/SecurityPolicySnapshotStore';
import { FileDeliveryService } from '../../../src/domain/workspace/application/FileDeliveryService';
import { FileInspectionService } from '../../../src/domain/workspace/application/FileInspectionService';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function validPolicy(version = '1.0.0'): SecurityPolicy {
  return {
    version,
    description: 'Canonical provider test policy',
    blocked_paths: ['/etc'],
    blocked_path_patterns: ['**/.env'],
    blocked_commands: ['rm -rf /'],
    blocked_command_patterns: ['^rm\\s+-rf\\s+/'],
    allowed_workspaces: [],
    sensitive_directories: [],
    max_file_operations_per_plan: 50,
    max_command_timeout_seconds: 120,
    require_structured_plan: true,
    block_raw_text_execution: true,
    block_untrusted_content_execution: true,
  };
}

describe('CanonicalSecurityPolicyProvider', () => {
  let projectRoot: string;
  let policySource: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-canonical-policy-'));
    policySource = path.join(projectRoot, 'config', 'security-policy.json');
    fs.mkdirSync(path.dirname(policySource), { recursive: true });
    fs.writeFileSync(policySource, JSON.stringify(validPolicy(), null, 2), 'utf8');
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('resolves the policy source and state root from one project root', () => {
    const resolved = resolveCanonicalSecurityPolicyPaths({ projectRoot });

    expect(resolved.projectRoot).toBe(path.resolve(projectRoot));
    expect(resolved.policySource).toBe(path.join(path.resolve(projectRoot), 'config', 'security-policy.json'));
    expect(resolved.stateRoot).toBe(
      path.join(path.resolve(projectRoot), 'data', 'runtime', 'policy', 'security-policy'),
    );
  });

  it('creates one store and one engine for the resolved policy location', () => {
    const provider = new CanonicalSecurityPolicyProvider({ projectRoot });
    const engine = provider.getPolicyEngine();

    expect(provider.getSnapshotStore().getRootDir()).toBe(provider.getStateRoot());
    expect(provider.getPolicyEngine()).toBe(engine);
    expect(engine.isPolicyAvailable()).toBe(true);
    expect(fs.existsSync(provider.getSnapshotStore().getActiveManifestPath())).toBe(true);
  });

  it('honors an explicit policy source and state root', () => {
    const stateRoot = path.join(projectRoot, 'custom-policy-state');
    const provider = new CanonicalSecurityPolicyProvider({
      policySource,
      stateRoot,
    });

    expect(provider.getPolicySource()).toBe(path.resolve(policySource));
    expect(provider.getStateRoot()).toBe(path.resolve(stateRoot));
    expect(provider.getSnapshotStore().getRootDir()).toBe(path.resolve(stateRoot));
    expect(provider.getPolicyEngine().isPolicyAvailable()).toBe(true);
  });

  it('reloads the retained engine in place after the active snapshot changes', () => {
    const provider = new CanonicalSecurityPolicyProvider({ projectRoot });
    const engine = provider.getPolicyEngine();
    const store = provider.getSnapshotStore();
    const current = store.readActive();
    const snapshot = store.publishSnapshot(validPolicy('2.0.0'));

    store.publishActiveSnapshot(snapshot, {
      expectedActiveDigest: current?.manifestDigest ?? null,
    });
    provider.reloadPolicyEngine();

    expect(provider.getPolicyEngine()).toBe(engine);
    expect(engine.getPolicy().version).toBe('2.0.0');
  });

  it('retains the shared default engine across policy consumers', () => {
    const sharedProvider = getCanonicalSecurityPolicyProvider();
    const sharedEngine = sharedProvider.getPolicyEngine();
    const inspection = new FileInspectionService();
    const delivery = new FileDeliveryService();
    const gateway = new ExecutionGateway(
      asPartial({ log: jest.fn() }),
      OperationalMode.BUILD,
      undefined,
      null,
      {},
    );

    expect(sharedProvider.getPolicySource()).toBe(
      path.join(sharedProvider.getProjectRoot(), 'config', 'security-policy.json'),
    );
    expect(sharedProvider.getStateRoot()).toBe(
      path.join(sharedProvider.getProjectRoot(), 'data', 'runtime', 'policy', 'security-policy'),
    );
    expect(inspection.getPolicyEngine()).toBe(sharedEngine);
    expect(delivery.getPolicyEngine()).toBe(sharedEngine);
    expect(gateway.getPolicyEngine()).toBe(sharedEngine);
  });

  it('composes explicit policy consumers from one stable project and state root', () => {
    const provider = new CanonicalSecurityPolicyProvider({ projectRoot });
    const inspection = new FileInspectionService({ policyProvider: provider });
    const delivery = new FileDeliveryService({ policyProvider: provider });
    const gateway = new ExecutionGateway(
      asPartial({ log: jest.fn() }),
      OperationalMode.BUILD,
      undefined,
      null,
      { policyProvider: provider },
    );

    expect(provider.getProjectRoot()).toBe(path.resolve(projectRoot));
    expect(provider.getPolicySource()).toBe(
      path.join(path.resolve(projectRoot), 'config', 'security-policy.json'),
    );
    expect(provider.getStateRoot()).toBe(
      path.join(path.resolve(projectRoot), 'data', 'runtime', 'policy', 'security-policy'),
    );
    expect(provider.getSnapshotStore().getRootDir()).toBe(provider.getStateRoot());
    expect(inspection.getPolicyEngine()).toBe(provider.getPolicyEngine());
    expect(delivery.getPolicyEngine()).toBe(provider.getPolicyEngine());
    expect(gateway.getPolicyEngine()).toBe(provider.getPolicyEngine());
  });

  it('allows each consumer to inject and retain an explicit policy engine', () => {
    const policyEngine = {
      isPathBlocked: jest.fn(() => false),
    } as unknown as PolicyEngine;
    const inspection = new FileInspectionService({ policyEngine });
    const delivery = new FileDeliveryService({ policyEngine });
    const gateway = new ExecutionGateway(
      asPartial({ log: jest.fn() }),
      OperationalMode.BUILD,
      undefined,
      null,
      { policyEngine },
    );

    expect(inspection.getPolicyEngine()).toBe(policyEngine);
    expect(delivery.getPolicyEngine()).toBe(policyEngine);
    expect(gateway.getPolicyEngine()).toBe(policyEngine);
  });
});
