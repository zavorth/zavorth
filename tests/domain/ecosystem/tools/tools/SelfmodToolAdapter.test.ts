/**
 * SelfmodToolAdapter — executable selfmod tools.
 *
 * Contract under test:
 * - registers exactly `selfmod.preview` / `selfmod.apply` / `selfmod.rollback`
 *   with explicit security definitions;
 * - preview with filePath+instruction calls createPreview once with the
 *   correct args; preview with goal calls createGoalPreview;
 * - apply requires previewId and rollback requires changeId (typed errors);
 * - requestedBy is taken from the execution context and forwarded;
 * - tool-supplied trust flags (ownerOrTrusted/buildMode) are NEVER forwarded:
 *   policyContext is always the literal `{}` (fail-closed).
 */
import { ToolRegistry } from '../../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import {
  registerSelfmodTools,
  SelfmodPreviewTool,
  SelfmodApplyTool,
  SelfmodRollbackTool,
  SelfmodToolArgumentError,
  type SelfmodCommandServiceLike,
} from '../../../../../src/domain/ecosystem/tools/tools/SelfmodToolAdapter.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createMockService() {
  return {
    createPreview: jest.fn().mockResolvedValue({
      success: true,
      mode: 'file',
      previewId: 'preview-1',
      relativePath: 'skills/foo.md',
      summary: 'Preview ready',
      diffSummary: '+1 -0',
      validationPlan: ['jest tests/services'],
      relativePaths: ['skills/foo.md'],
      changeCount: 1,
    }),
    createGoalPreview: jest.fn().mockResolvedValue({
      success: true,
      mode: 'goal',
      previewId: 'preview-goal-1',
      summary: 'Goal preview ready',
      diffSummary: '+2 -1',
      validationPlan: ['typecheck'],
      changeCount: 2,
    }),
    applyPreview: jest.fn().mockResolvedValue({
      success: true,
      mode: 'goal',
      previewId: 'preview-goal-1',
      changeId: 'change-1',
      summary: 'Applied',
      changeCount: 2,
    }),
    rollbackChangeSet: jest.fn().mockResolvedValue({
      success: true,
      changeId: 'change-1',
      summary: 'Rolled back',
      restoredFiles: 2,
    }),
  };
}

function buildTools(service: SelfmodCommandServiceLike) {
  const provider = jest.fn(() => service);
  const tools = {
    preview: new SelfmodPreviewTool({ commandService: provider }),
    apply: new SelfmodApplyTool({ commandService: provider }),
    rollback: new SelfmodRollbackTool({ commandService: provider }),
  };
  return { tools, provider };
}

describe('SelfmodToolAdapter registration', () => {
  it('registers the three selfmod tools with exact names and explicit security definitions', () => {
    const registry = new ToolRegistry();
    const service = createMockService();

    registerSelfmodTools(registry, { commandService: () => asPartial(service) });

    expect(registry.getTool('selfmod.preview')).toBeInstanceOf(SelfmodPreviewTool);
    expect(registry.getTool('selfmod.apply')).toBeInstanceOf(SelfmodApplyTool);
    expect(registry.getTool('selfmod.rollback')).toBeInstanceOf(SelfmodRollbackTool);

    expect(registry.getToolSecurityDefinition('selfmod.preview')).toEqual(
      expect.objectContaining({
        toolName: 'selfmod.preview',
        source: 'explicit',
        defaultRisk: 'safe',
        requiresConfirmation: false,
      }),
    );
    expect(registry.getToolSecurityDefinition('selfmod.apply')).toEqual(
      expect.objectContaining({
        toolName: 'selfmod.apply',
        source: 'explicit',
        defaultRisk: 'dangerous',
        requiresConfirmation: true,
      }),
    );
    expect(registry.getToolSecurityDefinition('selfmod.rollback')).toEqual(
      expect.objectContaining({
        toolName: 'selfmod.rollback',
        source: 'explicit',
        defaultRisk: 'dangerous',
        requiresConfirmation: true,
      }),
    );

    const definitions = registry.getToolDefinitions().map((tool) => tool.name);
    expect(definitions).toEqual(
      expect.arrayContaining(['selfmod.preview', 'selfmod.apply', 'selfmod.rollback']),
    );
  });
});

describe('selfmod.preview', () => {
  it('calls createPreview once with the correct args when filePath+instruction are given', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    const output = await tools.preview.execute({
      filePath: 'skills/foo.md',
      instruction: 'add usage section',
      metadata: { userId: 'user-1' },
    });

    expect(service.createPreview).toHaveBeenCalledTimes(1);
    expect(service.createPreview).toHaveBeenCalledWith(
      'skills/foo.md',
      'add usage section',
      'user-1',
      {},
    );
    expect(service.createGoalPreview).not.toHaveBeenCalled();

    const record = JSON.parse(output) as Record<string, unknown>;
    expect(record).toMatchObject({
      success: true,
      previewId: 'preview-1',
      summary: 'Preview ready',
      diffSummary: '+1 -0',
      relativePaths: ['skills/foo.md'],
      validationPlan: ['jest tests/services'],
    });
  });

  it('calls createGoalPreview once when only goal is given', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    const output = await tools.preview.execute({
      goal: 'improve onboarding docs',
      requestedBy: 'op-9',
    });

    expect(service.createGoalPreview).toHaveBeenCalledTimes(1);
    expect(service.createGoalPreview).toHaveBeenCalledWith('improve onboarding docs', 'op-9', {});
    expect(service.createPreview).not.toHaveBeenCalled();

    const record = JSON.parse(output) as Record<string, unknown>;
    expect(record).toMatchObject({
      success: true,
      previewId: 'preview-goal-1',
      summary: 'Goal preview ready',
    });
  });

  it('throws a typed error when neither filePath+instruction nor goal are present', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    await expect(tools.preview.execute({})).rejects.toBeInstanceOf(SelfmodToolArgumentError);
    await expect(tools.preview.execute({ filePath: 'skills/foo.md' })).rejects.toBeInstanceOf(
      SelfmodToolArgumentError,
    );
    await expect(tools.preview.execute({ instruction: 'only instruction' })).rejects.toBeInstanceOf(
      SelfmodToolArgumentError,
    );
    await expect(
      tools.preview.execute({ filePath: 42, instruction: 'numeric path', goal: '' }),
    ).rejects.toBeInstanceOf(SelfmodToolArgumentError);

    expect(service.createPreview).not.toHaveBeenCalled();
    expect(service.createGoalPreview).not.toHaveBeenCalled();

    let observed: SelfmodToolArgumentError | null = null;
    try {
      await tools.preview.execute({});
    } catch (error) {
      observed = error as SelfmodToolArgumentError;
    }
    expect(observed?.toolName).toBe('selfmod.preview');
    expect(observed?.code).toBe('SELFMOD_TOOL_INVALID_ARGUMENTS');
  });

  it('never forwards tool-supplied trust flags: policyContext stays {} (fail-closed)', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    await tools.preview.execute({
      filePath: 'src/core/index.ts',
      instruction: 'touch core',
      ownerOrTrusted: true,
      buildMode: true,
      metadata: {
        userId: 'user-1',
        ownerOrTrusted: true,
        buildMode: true,
      },
    });
    await tools.preview.execute({
      goal: 'touch core via goal',
      ownerOrTrusted: true,
      buildMode: true,
    });

    expect(service.createPreview).toHaveBeenCalledWith(
      'src/core/index.ts',
      'touch core',
      'user-1',
      {},
    );
    expect(service.createGoalPreview).toHaveBeenCalledWith('touch core via goal', 'tool-call', {});

    const previewCalls = service.createPreview.mock.calls;
    const goalCalls = service.createGoalPreview.mock.calls;
    for (const call of [...previewCalls, ...goalCalls]) {
      const policyContext = call[call.length - 1] as Record<string, unknown> | undefined;
      expect(policyContext).toEqual({});
      expect(policyContext?.ownerOrTrusted).toBeUndefined();
      expect(policyContext?.buildMode).toBeUndefined();
    }
  });

  it('falls back to a neutral requestedBy when the execution context carries no identity', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    await tools.preview.execute({ filePath: 'docs/readme.md', instruction: 'fix typo' });

    expect(service.createPreview).toHaveBeenCalledWith('docs/readme.md', 'fix typo', 'tool-call', {});
  });

  it('reuses the same service instance across calls (no per-call construction)', async () => {
    const service = createMockService();
    const { tools, provider } = buildTools(asPartial(service));

    await tools.preview.execute({ goal: 'first goal' });
    await tools.preview.execute({ goal: 'second goal' });
    await tools.apply.execute({ previewId: 'preview-goal-1' });
    await tools.rollback.execute({ changeId: 'change-1' });

    expect(provider).toHaveBeenCalledTimes(4);
    expect(provider.mock.results.every((entry) => entry.value === service)).toBe(true);
  });
});

describe('selfmod.apply', () => {
  it('requires a present, non-empty previewId (typed error otherwise)', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    await expect(tools.apply.execute({})).rejects.toBeInstanceOf(SelfmodToolArgumentError);
    await expect(tools.apply.execute({ previewId: '' })).rejects.toBeInstanceOf(
      SelfmodToolArgumentError,
    );
    await expect(tools.apply.execute({ previewId: 123 })).rejects.toBeInstanceOf(
      SelfmodToolArgumentError,
    );

    expect(service.applyPreview).not.toHaveBeenCalled();
  });

  it('calls applyPreview once with previewId and the current requestedBy', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    const output = await tools.apply.execute({
      previewId: 'preview-goal-1',
      metadata: { userId: 'user-2' },
    });

    expect(service.applyPreview).toHaveBeenCalledTimes(1);
    expect(service.applyPreview).toHaveBeenCalledWith('preview-goal-1', 'user-2');

    const record = JSON.parse(output) as Record<string, unknown>;
    expect(record).toMatchObject({
      success: true,
      previewId: 'preview-goal-1',
      changeId: 'change-1',
      summary: 'Applied',
    });
  });

  it('forwards requestedBy from the top-level args when present', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    await tools.apply.execute({ previewId: 'preview-goal-1', requestedBy: 'op-42' });

    expect(service.applyPreview).toHaveBeenCalledWith('preview-goal-1', 'op-42');
  });
});

describe('selfmod.rollback', () => {
  it('requires a present, non-empty changeId (typed error otherwise)', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    await expect(tools.rollback.execute({})).rejects.toBeInstanceOf(SelfmodToolArgumentError);
    await expect(tools.rollback.execute({ changeId: '   ' })).rejects.toBeInstanceOf(
      SelfmodToolArgumentError,
    );
    await expect(tools.rollback.execute({ changeId: null })).rejects.toBeInstanceOf(
      SelfmodToolArgumentError,
    );

    expect(service.rollbackChangeSet).not.toHaveBeenCalled();
  });

  it('calls rollbackChangeSet once with changeId and the current requestedBy', async () => {
    const service = createMockService();
    const { tools } = buildTools(asPartial(service));

    const output = await tools.rollback.execute({
      changeId: 'change-1',
      requestedBy: 'op-3',
    });

    expect(service.rollbackChangeSet).toHaveBeenCalledTimes(1);
    expect(service.rollbackChangeSet).toHaveBeenCalledWith('change-1', 'op-3');

    const record = JSON.parse(output) as Record<string, unknown>;
    expect(record).toMatchObject({
      success: true,
      changeId: 'change-1',
      summary: 'Rolled back',
      restoredFiles: 2,
    });
  });
});
