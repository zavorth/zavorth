import type { EngineeringContextSnapshot, EngineeringIntent } from '../../../src/contracts/core/EngineeringCoreContract.js';
import { RequirementGapService } from '../../../src/application/services/RequirementGapService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('RequirementGapService', () => {
  const baseContext: EngineeringContextSnapshot = {
    workspace: '/tmp/demo',
    workspaceName: 'demo',
    packageJsonExists: true,
    packageManager: 'npm',
    scripts: { build: 'npm run build' },
    lockfiles: ['package-lock.json'],
    tsconfigExists: true,
    detectedStacks: ['node'],
    frameworks: ['express'],
    languages: ['typescript'],
    importantPaths: ['/tmp/demo/src'],
    shallowTree: ['src', 'src/index.ts'],
    instructionFile: null,
    instructionSummary: '',
    instructionNotes: [],
    workspaceCommands: [],
    workspaceHooks: [],
    autorepairSummary: null,
  };

  const mutatingIntent: EngineeringIntent = {
    kind: 'create_project',
    objective: 'crie um servidor Express',
    mutating: true,
    requiresSession: true,
    preferredProfile: 'trusted',
    workspaceHint: null,
    suggestedCommands: ['npm init -y'],
  };

  it('requires docker for mutating guarded runs', async () => {
    const service = new RequirementGapService({
      sandboxExecutionService: asPartial({
        isDockerAvailable: () => false,
        getDockerImageForLanguage: () => 'node:22-bullseye',
      }),
    });

    const gaps = await service.detectForIntent({
      intent: mutatingIntent,
      context: baseContext,
    });

    expect(gaps).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'missing_docker',
        blocking: true,
      }),
    ]));
  });

  it('detects missing dependencies from stderr', async () => {
    const service = new RequirementGapService({
      sandboxExecutionService: asPartial({
        isDockerAvailable: () => true,
        getDockerImageForLanguage: () => 'node:22-bullseye',
      }),
    });

    const gaps = await service.detectForIntent({
      intent: mutatingIntent,
      context: baseContext,
      stderr: "Error: Cannot find module 'express'",
    });

    expect(gaps).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'missing_dependency',
        operatorAction: 'approve_install',
      }),
    ]));
  });

  it('does not require docker for supervised browser control intents', async () => {
    const service = new RequirementGapService({
      sandboxExecutionService: asPartial({
        isDockerAvailable: () => false,
        getDockerImageForLanguage: () => 'node:22-bullseye',
      }),
    });

    const gaps = await service.detectForIntent({
      intent: {
        kind: 'system_overlord_operation',
        objective: 'abra o navegador em https://example.com',
        mutating: true,
        requiresSession: false,
        preferredProfile: 'dangerous',
        preferredCapability: 'browser.control',
        preferredAutonomyLevel: 5,
        workspaceHint: null,
        suggestedCommands: ['{"action":"navigate","url":"https://example.com"}'],
      },
      context: baseContext,
    });

    expect(gaps.find((gap) => gap.kind === 'missing_docker')).toBeUndefined();
  });
});
