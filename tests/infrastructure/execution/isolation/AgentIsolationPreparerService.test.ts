import { AgentIsolationPreparerService } from '../../../../src/infrastructure/execution/isolation/AgentIsolationPreparerService.js';
import { IsolationPlaneManagerService } from '../../../../src/infrastructure/execution/isolation/IsolationPlaneManagerService.js';
import type {
  IIsolationRuntimeAdapter,
  IsolationHandle,
  IsolatedExecutionInput,
} from '../../../../src/domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../../src/domain/execution/isolation/IsolationMountSpec.js';
import type { ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

function recordingAdapter(
  kind: IIsolationRuntimeAdapter['kind'],
  opts: { available?: boolean; teardownThrows?: boolean } = {},
) {
  const specs: IsolationMountSpec[] = [];
  const teardownCalls: boolean[] = [];
  const adapter: IIsolationRuntimeAdapter = {
    kind,
    isAvailable: async () => opts.available ?? true,
    prepare: async (spec) => {
      specs.push(spec);
      return { handleId: `iso-${kind}-1`, kind, preparedAt: '2026-06-01T12:00:00.000Z' };
    },
    execute: async (_handle: IsolationHandle, _invocation: IsolatedExecutionInput) => ({
      exitCode: 0,
      durationMs: 1,
      cpuTimeMs: null,
      memoryPeakBytes: null,
      stdoutCapped: '',
      stderrCapped: '',
      sha256Artifacts: [],
      terminatedBySignal: null,
    }),
    teardown: async (_handle: IsolationHandle, force?: boolean) => {
      teardownCalls.push(force === true);
      if (opts.teardownThrows) {
        throw new Error('teardown exploded');
      }
    },
  };
  return { adapter, specs, teardownCalls };
}

function profilesStub(profiles: Array<Record<string, unknown>>) {
  return {
    buildRegistrySnapshot: () => ({ profiles }),
  } as unknown as Pick<ZavorthExternalAgentGatewayService, 'buildRegistrySnapshot'>;
}

const PROFILE_LOCAL = {
  id: 'discovery-demo-cli',
  isolation: { kind: 'local-supervised' },
  root: '/ws/demo',
  envAllowlist: ['HOME'],
  allowRemoteNetwork: false,
};

describe('AgentIsolationPreparerService (P1.d fiação with gateway profiles)', () => {
  it('mounts the isolation declared by the agent profile', async () => {
    const proc = recordingAdapter('process-direct');
    const manager = new IsolationPlaneManagerService();
    manager.register(proc.adapter);
    const preparer = new AgentIsolationPreparerService({
      manager,
      listProfiles: profilesStub([PROFILE_LOCAL]),
    });

    const outcome = await preparer.prepareForAgent('discovery-demo-cli');

    expect(outcome.prepared).toBe(true);
    expect(outcome.kind).toBe('process-direct');
    expect(outcome.handleId).toBe('iso-process-direct-1');
    expect(outcome.reason).toContain("prepared 'process-direct' isolation runtime");
    expect(proc.specs).toHaveLength(1);
    expect(proc.specs[0]?.requiredKind).toBe('process-direct');
    expect(proc.specs[0]?.workspaceRoot).toBe('/ws/demo');
    expect(proc.specs[0]?.envAllowlist).toEqual(['HOME']);
    expect(proc.specs[0]?.networkMode).toBe('restricted');
  });

  it('grants open network only when the profile allows remote network', async () => {
    const proc = recordingAdapter('process-direct');
    const manager = new IsolationPlaneManagerService();
    manager.register(proc.adapter);
    const preparer = new AgentIsolationPreparerService({
      manager,
      listProfiles: profilesStub([{ ...PROFILE_LOCAL, allowRemoteNetwork: true }]),
    });

    await preparer.prepareForAgent('discovery-demo-cli');
    expect(proc.specs[0]?.networkMode).toBe('open');
  });

  it('reuses the live preparation idempotently per agent', async () => {
    const proc = recordingAdapter('process-direct');
    const manager = new IsolationPlaneManagerService();
    manager.register(proc.adapter);
    const preparer = new AgentIsolationPreparerService({
      manager,
      listProfiles: profilesStub([PROFILE_LOCAL]),
    });

    const first = await preparer.prepareForAgent('discovery-demo-cli');
    const second = await preparer.prepareForAgent('discovery-demo-cli');

    expect(second.handleId).toBe(first.handleId);
    expect(second.reason).toContain('already prepared');
    expect(proc.specs).toHaveLength(1);
  });

  it('releases through the manager and reports no live isolation afterwards', async () => {
    const proc = recordingAdapter('process-direct');
    const manager = new IsolationPlaneManagerService();
    manager.register(proc.adapter);
    const preparer = new AgentIsolationPreparerService({
      manager,
      listProfiles: profilesStub([PROFILE_LOCAL]),
    });

    await preparer.prepareForAgent('discovery-demo-cli');
    const released = await preparer.releaseForAgent('discovery-demo-cli');
    expect(released.released).toBe(true);

    const again = await preparer.releaseForAgent('discovery-demo-cli');
    expect(again.released).toBe(false);
    expect(again.reason).toContain('no live isolation');
  });

  it('fails closed when the required plane is not registered', async () => {
    const manager = new IsolationPlaneManagerService();
    const preparer = new AgentIsolationPreparerService({
      manager,
      listProfiles: profilesStub([{ ...PROFILE_LOCAL, isolation: { kind: 'docker' } }]),
    });

    const outcome = await preparer.prepareForAgent('discovery-demo-cli');
    expect(outcome.prepared).toBe(false);
    expect(outcome.kind).toBe('container-docker');
    expect(outcome.reason).toContain('not available; fail-closed');
  });

  it('degrades to the policy-declared plane when the required one is unavailable', async () => {
    const wsl = recordingAdapter('wsl-subsystem', { available: false });
    const proc = recordingAdapter('process-direct');
    const manager = new IsolationPlaneManagerService();
    manager.register(wsl.adapter);
    manager.register(proc.adapter);
    const preparer = new AgentIsolationPreparerService({
      manager,
      listProfiles: profilesStub([{ ...PROFILE_LOCAL, isolation: { kind: 'wsl' } }]),
      allowDegradationTo: 'process-direct',
    });

    const outcome = await preparer.prepareForAgent('discovery-demo-cli');
    expect(outcome.prepared).toBe(true);
    expect(outcome.kind).toBe('process-direct');
    expect(outcome.degradedFrom).toBe('wsl-subsystem');
  });

  it('blocks when the agent profile is unknown', async () => {
    const manager = new IsolationPlaneManagerService();
    const preparer = new AgentIsolationPreparerService({ manager, listProfiles: profilesStub([]) });

    const outcome = await preparer.prepareForAgent('discovery-ghost');
    expect(outcome.prepared).toBe(false);
    expect(outcome.reason).toContain('agent profile not found');
  });

  it('degrades gracefully when the registry snapshot fails', async () => {
    const throwingRegistry = {
      buildRegistrySnapshot: () => {
        throw new Error('registry file locked');
      },
    } as unknown as Pick<ZavorthExternalAgentGatewayService, 'buildRegistrySnapshot'>;
    const manager = new IsolationPlaneManagerService();
    const preparer = new AgentIsolationPreparerService({ manager, listProfiles: throwingRegistry });

    const outcome = await preparer.prepareForAgent('discovery-demo-cli');
    expect(outcome.prepared).toBe(false);
    expect(outcome.reason).toContain('agent registry unavailable');
  });

  it('surfaces teardown failures honestly', async () => {
    const proc = recordingAdapter('process-direct', { teardownThrows: true });
    const manager = new IsolationPlaneManagerService({ gracefulTeardownTimeoutMs: 50 });
    manager.register(proc.adapter);
    const preparer = new AgentIsolationPreparerService({
      manager,
      listProfiles: profilesStub([PROFILE_LOCAL]),
    });

    await preparer.prepareForAgent('discovery-demo-cli');
    const released = await preparer.releaseForAgent('discovery-demo-cli');
    expect(released.released).toBe(false);
    expect(released.reason).toContain('teardown failed');
  });
});
