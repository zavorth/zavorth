import { ReflectIrreversibleUseCase } from '../../src/domain/execution/autonomy/application/ReflectIrreversibleUseCase.js';
import type { SpeculativeSandboxRunnerPort } from '../../src/domain/execution/autonomy/domain/SpeculativePorts.js';

function sandbox(passed: boolean): SpeculativeSandboxRunnerPort {
  return {
    runValidation: async () => (passed ? { passed: true } : { passed: false, error: 'boom' }),
  };
}

const CANDIDATES = [
  { planId: 'balanced', label: 'Balanced', strategy: 'balanced' as const, validationCommands: ['check'] },
  { planId: 'surgical', label: 'Surgical', strategy: 'minimal-surgical' as const, validationCommands: ['check'] },
  { planId: 'plain', label: 'Plain', strategy: 'conservative' as const },
];

describe('ReflectIrreversibleUseCase', () => {
  it('prefers the minimal-surgical viable plan', async () => {
    const useCase = new ReflectIrreversibleUseCase({ sandbox: sandbox(true) });
    const result = await useCase.evaluate({ workspaceRoot: '/tmp', candidates: CANDIDATES });
    expect(result.viableCount).toBe(3);
    expect(result.recommendedPlanId).toBe('surgical');
  });

  it('returns no recommendation when every dry-run fails', async () => {
    const useCase = new ReflectIrreversibleUseCase({ sandbox: sandbox(false) });
    const result = await useCase.evaluate({ workspaceRoot: '/tmp', candidates: CANDIDATES });
    expect(result.viableCount).toBe(1);
    expect(result.recommendedPlanId).toBe('plain');
    const failed = result.evaluated.find((entry) => entry.planId === 'balanced');
    expect(failed?.dryRunExecuted).toBe(true);
    expect(failed?.dryRunError).toBe('boom');
  });

  it('marks command-free plans viable without execution', async () => {
    const spy = { calls: 0 };
    const useCase = new ReflectIrreversibleUseCase({
      sandbox: {
        runValidation: async () => {
          spy.calls++;
          return { passed: true };
        },
      },
    });
    const result = await useCase.evaluate({
      workspaceRoot: '/tmp',
      candidates: [{ planId: 'p', label: 'P', strategy: 'conservative' }],
    });
    expect(spy.calls).toBe(0);
    expect(result.evaluated[0].dryRunExecuted).toBe(false);
  });
});
