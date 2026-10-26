import { DeepSandboxIsolationService } from '../../../../src/domain/governance/infrastructure/trust/infrastructure/DeepSandboxIsolationService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('DeepSandboxIsolationService', () => {
  it('prefers microvm when aggressive opt-in is active and Firecracker is available', () => {
    const service = new DeepSandboxIsolationService({
      sandboxExecutionService: asPartial({
        resolveSandboxTier: jest.fn(() => ({ tier: 'container', reason: 'policy' })),
      }),
      dockerRuntime: asPartial({
        getStatus: jest.fn(() => ({
          enabled: true,
          language: 'javascript',
          image: 'node:22',
          dockerReachable: true,
          daemonReachable: true,
          imagePresent: true,
          autoPullEnabled: false,
          sandboxRuntime: 'runsc',
          canRun: true,
          detail: 'docker ok',
        })),
        isGvisorActive: jest.fn(() => true),
      }),
      firecrackerRuntime: asPartial({
        getStatus: jest.fn(() => ({
          enabled: true,
          transport: 'wsl',
          canRun: true,
          detail: 'firecracker ok',
          runtime: 'firecracker',
          recommendedAction: null,
        })),
      }),
      wasmCapabilityService: asPartial({
        getStatus: jest.fn(() => ({
          enabled: false,
          available: true,
          canRun: false,
          detail: 'disabled',
          runtime: 'node-webassembly',
          supportedLanguages: ['wasm'],
          recommendedAction: null,
        })),
      }),
    });

    const snapshot = service.buildSnapshot({ aggressiveOptIn: true });
    const decision = service.resolveDecision(asPartial({
      executor: 'local',
      instructions: ['npm test'],
      metadata: {},
    }), {
      aggressiveOptIn: true,
    });

    expect(snapshot.posture).toBe('microvm-kernel');
    expect(decision.requestedTier).toBe('microvm');
    expect(decision.reason).toContain('Firecracker');
  });

  it('reports honest container posture when only Docker is available', () => {
    const service = new DeepSandboxIsolationService({
      sandboxExecutionService: asPartial({
        resolveSandboxTier: jest.fn(() => null),
      }),
      dockerRuntime: asPartial({
        getStatus: jest.fn(() => ({
          enabled: true,
          language: 'javascript',
          image: 'node:22',
          dockerReachable: true,
          daemonReachable: true,
          imagePresent: true,
          autoPullEnabled: false,
          sandboxRuntime: 'runc',
          canRun: true,
          detail: 'docker ok',
        })),
        isGvisorActive: jest.fn(() => false),
      }),
      firecrackerRuntime: asPartial({
        getStatus: jest.fn(() => ({
          enabled: false,
          transport: 'wsl',
          canRun: false,
          detail: 'firecracker disabled',
          runtime: 'firecracker',
          recommendedAction: 'enable firecracker',
        })),
      }),
      wasmCapabilityService: asPartial({
        getStatus: jest.fn(() => ({
          enabled: false,
          available: true,
          canRun: false,
          detail: 'disabled',
          runtime: 'node-webassembly',
          supportedLanguages: ['wasm'],
          recommendedAction: null,
        })),
      }),
    });

    const snapshot = service.buildSnapshot({ aggressiveOptIn: false });

    expect(snapshot.posture).toBe('container-runc');
    expect(snapshot.preferredTier).toBe('container');
    expect(snapshot.summary).toContain('Docker');
  });
});
