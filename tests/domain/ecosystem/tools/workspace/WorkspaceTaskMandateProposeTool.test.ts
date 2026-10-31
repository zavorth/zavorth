import { WorkspaceTaskMandateProposeTool } from '../../../../../src/domain/ecosystem/tools/workspace/WorkspaceTaskMandateProposeTool.js';
import type {
  WorkspaceTaskMandate,
  WorkspaceTaskMandateService,
} from '../../../../../src/domain/execution/application/WorkspaceTaskMandateService.js';

function createStubService(proposeMandate: jest.Mock): WorkspaceTaskMandateService {
  return { proposeMandate } as unknown as WorkspaceTaskMandateService;
}

function createMandateFixture(overrides: Partial<WorkspaceTaskMandate> = {}): WorkspaceTaskMandate {
  return {
    mandateId: 'mandate-fixture',
    workspaceId: 'fixture-workspace',
    taskId: 'task-1',
    description: 'Refactor the persistence layer',
    targetDirectories: [],
    allowedOperations: ['filesystem.read'],
    allowedBinaries: ['node'],
    maxRiskLevel: 'LOW',
    allowPackageInstall: false,
    allowNetwork: false,
    expiresAt: '',
    createdAt: '2026-10-14T00:00:00.000Z',
    ...overrides,
  };
}

function createBaseArgs(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    description: 'Refactor the persistence layer',
    targetDirectories: [],
    allowedOperations: ['filesystem.read'],
    allowedBinaries: ['node'],
    maxRiskLevel: 'LOW',
    allowPackageInstall: false,
    allowNetwork: false,
    ...overrides,
  };
}

describe('WorkspaceTaskMandateProposeTool allowedOperations boundary', () => {
  it('passes canonical operations through to the mandate service', async () => {
    const proposeMandate = jest.fn().mockReturnValue(createMandateFixture({
      allowedOperations: ['filesystem.read', 'command.run'],
    }));
    const tool = new WorkspaceTaskMandateProposeTool(createStubService(proposeMandate));

    const raw = await tool.execute(createBaseArgs({
      allowedOperations: ['filesystem.read', 'command.run'],
    }));

    const parsed = JSON.parse(raw) as { success: boolean; mandate?: { allowedOperations: string[] } };
    expect(parsed.success).toBe(true);
    expect(parsed.mandate?.allowedOperations).toEqual(['filesystem.read', 'command.run']);
    const [, mandateData] = proposeMandate.mock.calls[0] as [string, { allowedOperations: string[] }];
    expect(mandateData.allowedOperations).toEqual(['filesystem.read', 'command.run']);
  });

  it('rejects an operation outside the mandate contract before reaching the service', async () => {
    const proposeMandate = jest.fn();
    const tool = new WorkspaceTaskMandateProposeTool(createStubService(proposeMandate));

    const raw = await tool.execute(createBaseArgs({
      allowedOperations: ['filesystem.read', 'rm -rf /'],
    }));

    const parsed = JSON.parse(raw) as { success: boolean; error: string };
    expect(parsed.success).toBe(false);
    expect(parsed.error).toContain("Invalid allowed operation 'rm -rf /'");
    expect(parsed.error).toContain('filesystem.read');
    expect(proposeMandate).not.toHaveBeenCalled();
  });

  it('treats a malformed (non-array) allowedOperations value as an empty allowlist', async () => {
    const proposeMandate = jest.fn().mockReturnValue(createMandateFixture({ allowedOperations: [] }));
    const tool = new WorkspaceTaskMandateProposeTool(createStubService(proposeMandate));

    const raw = await tool.execute(createBaseArgs({
      allowedOperations: 'filesystem.read',
    }));

    const parsed = JSON.parse(raw) as { success: boolean };
    expect(parsed.success).toBe(true);
    const [, mandateData] = proposeMandate.mock.calls[0] as [string, { allowedOperations: string[] }];
    expect(mandateData.allowedOperations).toEqual([]);
  });

  it('passes vigency parameters (duration, timestamp, until_revoked) through to the mandate service', async () => {
    const proposeMandate = jest.fn().mockReturnValue(createMandateFixture({
      vigency: { kind: 'duration', ms: 3600000 },
    }));
    const tool = new WorkspaceTaskMandateProposeTool(createStubService(proposeMandate));

    const raw = await tool.execute(createBaseArgs({
      durationMs: 3600000,
    }));

    const parsed = JSON.parse(raw) as { success: boolean; mandate?: { vigency: { kind: string; ms?: number } } };
    expect(parsed.success).toBe(true);
    expect(parsed.mandate?.vigency).toEqual({ kind: 'duration', ms: 3600000 });
    const [, mandateData] = proposeMandate.mock.calls[0] as [string, { vigency?: { kind: string; ms?: number } }];
    expect(mandateData.vigency).toEqual({ kind: 'duration', ms: 3600000 });
  });

  it('passes until_revoked vigency through when requested', async () => {
    const proposeMandate = jest.fn().mockReturnValue(createMandateFixture({
      vigency: { kind: 'until_revoked' },
    }));
    const tool = new WorkspaceTaskMandateProposeTool(createStubService(proposeMandate));

    const raw = await tool.execute(createBaseArgs({
      untilRevoked: true,
    }));

    const parsed = JSON.parse(raw) as { success: boolean; mandate?: { vigency: { kind: string } } };
    expect(parsed.success).toBe(true);
    expect(parsed.mandate?.vigency).toEqual({ kind: 'until_revoked' });
    const [, mandateData] = proposeMandate.mock.calls[0] as [string, { vigency?: { kind: string } }];
    expect(mandateData.vigency).toEqual({ kind: 'until_revoked' });
  });
});
