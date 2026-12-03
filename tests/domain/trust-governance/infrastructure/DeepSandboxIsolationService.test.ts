import { DeepSandboxIsolationService } from '../../../../src/domain/governance/infrastructure/trust/infrastructure/DeepSandboxIsolationService.js';
import type { EngineStatus } from '../../../../src/domain/container-runtime/domain/ports/IContainerRuntimeManager.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function engine(name: string, available: boolean): EngineStatus {
  return {
    name,
    available,
    capabilities: {
      exec: true,
      attach: true,
      snapshot: false,
      desktop: false,
      rootless: false,
    },
  };
}

describe('DeepSandboxIsolationService', () => {
  it('prefers microvm when aggressive opt-in is active and Firecracker is available', async () => {
    const service = new DeepSandboxIsolationService({
      sandboxExecutionService: asPartial({
        resolveSandboxTier: jest.fn(() => ({ tier: 'container', reason: 'policy' })),
      }),
      crm: asPartial({
        listEngines: jest.fn(async () => [
          engine('docker', true),
          engine('firecracker', true),
          engine('wasm', false),
          engine('local-jail', true),
        ]),
      }),
    });

    const snapshot = await service.buildSnapshot({ aggressiveOptIn: true });
    const decision = await service.resolveDecision(asPartial({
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

  it('reports honest container posture when only Docker is available', async () => {
    const service = new DeepSandboxIsolationService({
      sandboxExecutionService: asPartial({
        resolveSandboxTier: jest.fn(() => null),
      }),
      crm: asPartial({
        listEngines: jest.fn(async () => [
          engine('docker', true),
          engine('firecracker', false),
          engine('wasm', false),
        ]),
      }),
    });

    const snapshot = await service.buildSnapshot({ aggressiveOptIn: false });

    expect(snapshot.posture).toBe('container-runc');
    expect(snapshot.preferredTier).toBe('container');
    expect(snapshot.summary).toContain('Docker');
  });
});
