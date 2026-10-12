import { SharedSurfaceWorkflowGovernanceCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceWorkflowGovernanceCommandPack.js';
import { parseExplicitSelfModificationIntent } from '../../../../../src/domain/surface/presentation/shared-surface/workflow-governance/workflowGovernanceIntents.js';
import { formatPermissionListReply } from '../../../../../src/domain/surface/presentation/shared-surface/workflow-governance/workflowGovernanceRenderers.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SharedSurfaceWorkflowGovernanceCommandPack', () => {
  it('explicit selfmod prefix still parses; free-text natural intents removed', () => {
    expect(parseExplicitSelfModificationIntent('selfmod preview foo')).toEqual({
      args: 'preview foo',
      intro: 'Opening the guarded self-modification flow for Zavorth.',
    });
    expect(parseExplicitSelfModificationIntent('aprovar permissao xyz')).toBeNull();
    expect(formatPermissionListReply([], 'pending')).toContain('No permissions in this filter.');
  });

  it('slash /workflow still routes deterministically', async () => {
    const workflowController = {
      handleWorkflow: jest.fn().mockResolvedValue(undefined),
    };
    const pack = new SharedSurfaceWorkflowGovernanceCommandPack({
      permissionService: null,
      selfModificationCommandService: null,
      workflowController,
      taskManager: null,
    });
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
      userId: '42',
    });

    const handled = await pack.maybeHandleCommand(ctx, '/workflow', 'resume wf-1234');
    expect(handled).toBe(true);
    expect(workflowController.handleWorkflow).toHaveBeenCalledWith(ctx, 'resume wf-1234');
  });

  it('passes the channel-attested authority context to selfmod previews (src/** owner+BUILD)', async () => {
    const selfModificationCommandService = {
      createPreview: jest.fn().mockResolvedValue({
        success: true,
        mode: 'file',
        previewId: null,
        relativePath: 'src/core/file.ts',
        summary: 'Preview ready.',
      }),
    };
    const pack = new SharedSurfaceWorkflowGovernanceCommandPack({
      permissionService: null,
      selfModificationCommandService: asPartial(selfModificationCommandService),
      workflowController: null,
      taskManager: null,
    });
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
      userId: '42',
      isGroup: false,
      platform: 'telegram',
      policyContextProvider: () => ({ buildMode: true, ownerOrTrusted: true }),
    });

    const handled = await pack.maybeHandleCommand(ctx, '/selfmod', 'preview src/core/file.ts -- adjust the guard');
    expect(handled).toBe(true);
    expect(selfModificationCommandService.createPreview).toHaveBeenCalledWith(
      'src/core/file.ts',
      'adjust the guard',
      '42',
      { buildMode: true, ownerOrTrusted: true },
    );
  });

  it('keeps selfmod fail-closed when the channel provides no authority context', async () => {
    const selfModificationCommandService = {
      createPreview: jest.fn().mockResolvedValue({
        success: true,
        mode: 'file',
        previewId: null,
        relativePath: 'src/core/file.ts',
        summary: 'Preview ready.',
      }),
      createGoalPreview: jest.fn().mockResolvedValue({
        success: true,
        mode: 'goal',
        previewId: null,
        summary: 'Preview ready.',
        changeCount: 2,
      }),
    };
    const pack = new SharedSurfaceWorkflowGovernanceCommandPack({
      permissionService: null,
      selfModificationCommandService: asPartial(selfModificationCommandService),
      workflowController: null,
      taskManager: null,
    });
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
      userId: '42',
      isGroup: false,
      platform: 'telegram',
    });

    await pack.maybeHandleCommand(ctx, '/selfmod', 'preview src/core/file.ts -- adjust the guard');
    expect(selfModificationCommandService.createPreview).toHaveBeenLastCalledWith(
      'src/core/file.ts',
      'adjust the guard',
      '42',
      {},
    );

    await pack.maybeHandleCommand(ctx, '/selfmod', 'goal -- create an on-demand qa capability');
    expect(selfModificationCommandService.createGoalPreview).toHaveBeenCalledWith(
      'create an on-demand qa capability',
      '42',
      {},
    );
  });
});
