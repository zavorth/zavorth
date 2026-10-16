import { describe, it, expect, jest } from '@jest/globals';
import { SelfmodTool } from '../../../../src/domain/ecosystem/tools/SelfmodTool.js';
import type { SelfModificationCommandService } from '../../../../src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type {
  PreviewArtifact,
  AppliedChangeSetRecord,
} from '../../../../src/domain/governance/infrastructure/self-modification/SelfModificationCommandTypes.js';

describe('SelfmodTool Canonical Suite', () => {
  const createMockCommandService = () => {
    return {
      createPreview: jest.fn().mockImplementation(async (filePath, instruction) => ({
        success: true,
        mode: 'file' as const,
        previewId: 'preview-single-123',
        relativePath: String(filePath),
        relativePaths: [String(filePath)],
        summary: `Preview for ${instruction}`,
        diffSummary: '+5 -2',
        validationPlan: ['typecheck'],
      })),
      createGoalPreview: jest.fn().mockImplementation(async (goal) => ({
        success: true,
        mode: 'goal' as const,
        previewId: 'preview-goal-456',
        relativePaths: ['src/core/alpha.ts', 'src/core/beta.ts'],
        summary: `Goal preview for ${goal}`,
        diffSummary: '+10 -4',
        validationPlan: ['jest tests/core'],
        resourceImpact: { ramIdleMb: 0, diskMb: 1, processCount: 0 },
      })),
      createMultiFilePreview: jest.fn().mockImplementation(async (input) => ({
        success: true,
        mode: 'multi' as const,
        previewId: 'preview-multi-789',
        relativePaths: input.files.map((f: { path: string }) => f.path),
        summary: input.summary,
        diffSummary: '+15 -0',
        validationPlan: ['lint'],
      })),
      applyPreview: jest.fn().mockImplementation(async (previewId) => ({
        success: true,
        mode: 'file' as const,
        previewId: String(previewId),
        changeId: 'change-applied-999',
        summary: `Applied preview ${previewId}`,
        diffSummary: '+5 -2',
        receiptPath: '.zavorth/approvals/receipt-999.json',
      })),
      rollbackChangeSet: jest.fn().mockImplementation(async (changeId) => ({
        success: true,
        changeId: String(changeId),
        summary: `Rolled back ${changeId}`,
        restoredFiles: 2,
      })),
      planGoal: jest.fn().mockImplementation(async (goal) => ({
        goal: String(goal),
        summary: `Plan for ${goal}`,
        changes: [],
        validationPlan: ['jest tests/core'],
        resourceImpact: { diskMb: 1 },
        requiresApproval: false,
        approvalReasons: [],
        blockedCandidates: [],
      })),
      inspectPreview: jest.fn().mockImplementation((previewId) => {
        if (previewId === 'preview-single-123') {
          return {
            kind: 'file',
            previewId: 'preview-single-123',
            relativePath: 'src/core/alpha.ts',
            instruction: 'test instruction',
            summary: 'artifact summary',
          } as unknown as PreviewArtifact;
        }
        return null;
      }),
      inspectChangeSet: jest.fn().mockImplementation((changeId) => {
        if (changeId === 'change-applied-999') {
          return {
            changeId: 'change-applied-999',
            previewId: 'preview-single-123',
            appliedAt: new Date().toISOString(),
          } as unknown as AppliedChangeSetRecord;
        }
        return null;
      }),
      getPathPolicy: jest.fn().mockReturnValue({
        requireValidationOnApply: () => true,
        promoteHintEnabled: () => true,
        getValidationCommands: () => ['npm run runtime:check'],
      }),
    } as unknown as SelfModificationCommandService;
  };

  it('generates a single-file preview with action=preview', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'preview',
      filePath: 'src/domain/agent.ts',
      instruction: 'add telemetry logging',
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      action: string;
      previewId: string;
      mode: string;
    };

    expect(res.status).toBe('success');
    expect(res.action).toBe('preview');
    expect(res.previewId).toBe('preview-single-123');
    expect(res.mode).toBe('file');
    expect(mockService.createPreview).toHaveBeenCalledWith(
      'src/domain/agent.ts',
      'add telemetry logging',
      'agent',
      { buildMode: true, ownerOrTrusted: true },
    );
  });

  it('generates a goal-driven preview with action=preview and goal', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'preview',
      goal: 'modernize dependency injection pattern',
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      previewId: string;
      mode: string;
      relativePaths: string[];
    };

    expect(res.status).toBe('success');
    expect(res.previewId).toBe('preview-goal-456');
    expect(res.mode).toBe('goal');
    expect(res.relativePaths).toEqual(['src/core/alpha.ts', 'src/core/beta.ts']);
    expect(mockService.createGoalPreview).toHaveBeenCalledWith(
      'modernize dependency injection pattern',
      'agent',
      { buildMode: true, ownerOrTrusted: true },
    );
  });

  it('generates a multi-file preview with action=preview and changes array', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'preview',
      changes: [
        { path: 'src/a.ts', content: 'export const a = 1;' },
        { path: 'src/b.ts', content: 'export const b = 2;' },
      ],
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      previewId: string;
      mode: string;
    };

    expect(res.status).toBe('success');
    expect(res.previewId).toBe('preview-multi-789');
    expect(res.mode).toBe('multi');
    expect(mockService.createMultiFilePreview).toHaveBeenCalled();
  });

  it('applies a validated preview with action=apply', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'apply',
      previewId: 'preview-single-123',
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      action: string;
      changeId: string;
      receiptPath: string;
    };

    expect(res.status).toBe('success');
    expect(res.action).toBe('apply');
    expect(res.changeId).toBe('change-applied-999');
    expect(res.receiptPath).toBe('.zavorth/approvals/receipt-999.json');
    expect(mockService.applyPreview).toHaveBeenCalledWith('preview-single-123', 'agent');
  });

  it('rolls back a change with action=rollback', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'rollback',
      changeId: 'change-applied-999',
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      action: string;
      changeId: string;
      restoredFiles: number;
    };

    expect(res.status).toBe('success');
    expect(res.action).toBe('rollback');
    expect(res.changeId).toBe('change-applied-999');
    expect(res.restoredFiles).toBe(2);
    expect(mockService.rollbackChangeSet).toHaveBeenCalledWith('change-applied-999', 'agent');
  });

  it('creates an execution plan with action=plan', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'plan',
      goal: 'refactor database layer to sqlite',
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      action: string;
      goal: string;
      resourceImpact: { diskMb: number };
    };

    expect(res.status).toBe('success');
    expect(res.action).toBe('plan');
    expect(res.goal).toBe('refactor database layer to sqlite');
    expect(res.resourceImpact.diskMb).toBe(1);
    expect(mockService.planGoal).toHaveBeenCalledWith(
      'refactor database layer to sqlite',
    );
  });

  it('inspects preview artifacts, changeset receipts, and path policy', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    // Inspect preview artifact
    const pRaw = await tool.execute({
      action: 'inspect',
      previewId: 'preview-single-123',
    });
    const pRes = JSON.parse(pRaw) as { status: string; artifact: { previewId: string } };
    expect(pRes.status).toBe('success');
    expect(pRes.artifact.previewId).toBe('preview-single-123');

    // Inspect nonexistent preview
    const missingRaw = await tool.execute({
      action: 'inspect',
      previewId: 'preview-unknown',
    });
    expect(JSON.parse(missingRaw).status).toBe('not_found');

    // Inspect change receipt
    const cRaw = await tool.execute({
      action: 'inspect',
      changeId: 'change-applied-999',
    });
    const cRes = JSON.parse(cRaw) as { status: string; changeRecord: { changeId: string } };
    expect(cRes.status).toBe('success');
    expect(cRes.changeRecord.changeId).toBe('change-applied-999');

    // Inspect general path policy
    const policyRaw = await tool.execute({ action: 'inspect' });
    const policyRes = JSON.parse(policyRaw) as {
      status: string;
      pathPolicy: { validationCommands: string[] };
    };
    expect(policyRes.status).toBe('success');
    expect(policyRes.pathPolicy.validationCommands).toContain('npm run runtime:check');
  });

  it('validates errors on missing parameters and unknown actions', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const errNoAction = JSON.parse(await tool.execute({}));
    expect(errNoAction.status).toBe('error');

    const errUnknown = JSON.parse(await tool.execute({ action: 'reboot' }));
    expect(errUnknown.status).toBe('error');
    expect(errUnknown.message).toContain('Unknown action');

    const errApply = JSON.parse(await tool.execute({ action: 'apply' }));
    expect(errApply.status).toBe('error');
    expect(errApply.message).toContain('previewId');

    const errRollback = JSON.parse(await tool.execute({ action: 'rollback' }));
    expect(errRollback.status).toBe('error');
    expect(errRollback.message).toContain('changeId');

    const errPlan = JSON.parse(await tool.execute({ action: 'plan' }));
    expect(errPlan.status).toBe('error');
    expect(errPlan.message).toContain('goal');
  });

  it('reads file content and line metrics with action=read', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'read',
      filePath: 'package.json',
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      action: string;
      filePath: string;
      lineCount: number;
      content: string;
    };

    expect(res.status).toBe('success');
    expect(res.action).toBe('read');
    expect(res.filePath).toBe('package.json');
    expect(res.lineCount).toBeGreaterThan(0);
    expect(res.content).toContain('name');
  });

  it('rejects path traversal attempts on action=read', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'read',
      filePath: '../../../../etc/passwd',
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      message: string;
    };

    expect(res.status).toBe('error');
    expect(res.message).toContain('escapes workspace root boundary');
  });

  it('proposes and applies file modifications with action=modify', async () => {
    const mockService = createMockCommandService();
    const tool = new SelfmodTool({ commandService: mockService });

    const rawResult = await tool.execute({
      action: 'modify',
      filePath: 'src/domain/agent.ts',
      content: 'export const agent = true;',
      summary: 'Add agent constant',
    });

    const res = JSON.parse(rawResult) as {
      status: string;
      action: string;
      stage: string;
      previewId: string;
      changeId: string;
      receiptPath: string;
    };

    expect(res.status).toBe('success');
    expect(res.action).toBe('modify');
    expect(res.stage).toBe('apply');
    expect(res.changeId).toBe('change-applied-999');
    expect(res.receiptPath).toBe('.zavorth/approvals/receipt-999.json');
    expect(mockService.createMultiFilePreview).toHaveBeenCalled();
    expect(mockService.applyPreview).toHaveBeenCalledWith('preview-multi-789', 'agent');
  });
});
