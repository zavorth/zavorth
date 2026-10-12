import type { Task } from '../../../../../../../src/contracts/TaskContract';
import { config } from '../../../../../../../src/config/index';
import { TelegramSelfModificationController } from '../../../../../../../src/telegram/controllers/TelegramSelfModificationController';

interface MockSelfModificationService {
  createPreview: jest.Mock;
  applyPreview: jest.Mock;
  createGoalPreview?: jest.Mock;
  rollbackChangeSet?: jest.Mock;
}

interface MockDeps {
  taskManager: {
    createPendingTask: jest.Mock;
    advanceState: jest.Mock;
  };
  executionGateway: {
    getModeManager: jest.Mock;
  };
  auditLogger: {
    logEvent: jest.Mock;
  };
  persistTask: jest.Mock;
  selfModificationService: MockSelfModificationService;
}

jest.setTimeout(15000);

function createTask(overrides: Partial<Task> = {}): Task {
  return {
    task_id: 'task-selfmod',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    source: 'telegram',
    chat_id: '42',
    user_id: '42',
    raw_message: '/selfmod src/sample.ts -- ajuste',
    normalized_message: '/selfmod src/sample.ts -- ajuste',
    command_type: '/selfmod',
    intent: 'unknown',
    target: null,
    workspace: null,
    risk_level: 0,
    status: 'pending',
    requires_planning: false,
    requires_approval: false,
    approval_status: 'not_required',
    planner_used: null,
    executor_used: null,
    fallback_used: false,
    parent_task_id: null,
    actions_planned: [],
    actions_executed: [],
    target_files: [],
    artifacts: [],
    stdout_summary: null,
    stderr_summary: null,
    diff_summary: null,
    result_summary: null,
    error_summary: null,
    rollback_available: false,
    metadata: {},
    ...overrides,
  };
}

describe('TelegramSelfModificationController', () => {
  const originalTelegramUserRoles = config.telegramUserRoles;

  function createController(task = createTask(), overrides: Record<string, unknown> = {}) {
    const mergedOverrides = overrides as Partial<MockDeps>;
    const deps: MockDeps = {
      taskManager: {
        createPendingTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((currentTask: Task, status: Task['status']) => {
          currentTask.status = status;
        }),
      },
      executionGateway:
        mergedOverrides.executionGateway ?? {
          getModeManager: jest.fn().mockReturnValue({
            getMode: jest.fn().mockReturnValue('BUILD'),
            isSufficientFor: jest.fn().mockReturnValue(true),
          }),
        },
      auditLogger: {
        logEvent: jest.fn().mockResolvedValue(undefined),
      },
      persistTask: jest.fn(),
      selfModificationService: {
        createPreview: jest.fn().mockResolvedValue({
          success: true,
          previewId: 'preview-1',
          relativePath: 'src/sample.ts',
          summary: 'Atualiza o valor exportado.',
          diffSummary: '@@ -1 +1 @@\n-export const value = 1;\n+export const value = 2;',
        }),
        applyPreview: jest.fn().mockResolvedValue({
          success: true,
          previewId: 'preview-1',
          relativePath: 'src/sample.ts',
          summary: 'Aplicado com sucesso.',
          diffSummary: '@@ -1 +1 @@\n-export const value = 1;\n+export const value = 2;',
        }),
        ...(overrides.selfModificationService as MockSelfModificationService),
      },
    } as unknown as MockDeps;

    return {
      controller: new TelegramSelfModificationController(deps),
      deps,
      task,
    };
  }

  beforeEach(() => {
    config.telegramUserRoles = {
      ...originalTelegramUserRoles,
      '42': ['owner'],
    };
  });

  afterEach(() => {
    config.telegramUserRoles = originalTelegramUserRoles;
  });

  it('parses preview, goal and rollback syntaxes and rejects the retired apply subcommand', () => {
    const { controller } = createController();

    expect(controller.parseArgs('src/sample.ts -- ajuste o guard')).toEqual({
      mode: 'preview',
      filePath: 'src/sample.ts',
      instruction: 'ajuste o guard',
    });
    expect(controller.parseArgs('preview src/sample.ts -- ajuste o guard')).toEqual({
      mode: 'preview',
      filePath: 'src/sample.ts',
      instruction: 'ajuste o guard',
    });
    // Chat has no apply subcommand: approvals resolve via the card or /approve.
    expect(controller.parseArgs('apply preview-123')).toBeNull();
    expect(controller.parseArgs('goal -- criar capability qa sob demanda')).toEqual({
      mode: 'goal',
      goal: 'criar capability qa sob demanda',
    });
    expect(controller.parseArgs('rollback change-123')).toEqual({
      mode: 'rollback',
      changeId: 'change-123',
    });
  });

  it('rejects usage in non-private chats', async () => {
    const ctx = {
      chat: { id: 42, type: 'group' },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as { chat: { id: number; type: string }; from: { id: number }; reply: jest.Mock };
    const { controller, deps } = createController();

    await controller.handleCommand(ctx, 'src/sample.ts -- ajuste o guard');

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('private chat');
    expect(deps.taskManager.createPendingTask).not.toHaveBeenCalled();
  });

  it('requires BUILD mode', async () => {
    const ctx = {
      chat: { id: 42, type: 'private' },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as { chat: { id: number; type: string }; from: { id: number }; reply: jest.Mock };
    const { controller, deps } = createController(createTask(), {
      executionGateway: {
        getModeManager: jest.fn().mockReturnValue({
          getMode: jest.fn().mockReturnValue('WORKSPACE'),
          isSufficientFor: jest.fn().mockReturnValue(false),
        }),
      },
    });

    await controller.handleCommand(ctx, 'src/sample.ts -- ajuste o guard');

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('/selfmod requires BUILD mode');
    expect(deps.taskManager.createPendingTask).not.toHaveBeenCalled();
  });

  it('creates a preview and replies with the registry-less proposal card', async () => {
    const ctx = {
      chat: { id: 42, type: 'private' },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as { chat: { id: number; type: string }; from: { id: number }; reply: jest.Mock };
    const { controller, deps, task } = createController();

    await controller.handleCommand(ctx, 'src/sample.ts -- ajuste o guard');

    expect(deps.selfModificationService.createPreview).toHaveBeenCalledWith(
      'src/sample.ts',
      'ajuste o guard',
      '42',
      expect.objectContaining({
        buildMode: expect.any(Boolean),
        ownerOrTrusted: expect.any(Boolean),
      }),
    );
    expect(task.status).toBe('completed');
    expect(task.metadata.preview_id).toBe('preview-1');
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toMatch(/no central approval registry/i);
  });

  it('routes a preview with a central approval id to the /approve card', async () => {
    const ctx = {
      chat: { id: 42, type: 'private' },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as { chat: { id: number; type: string }; from: { id: number }; reply: jest.Mock };
    const { controller } = createController(createTask(), {
      selfModificationService: {
        createPreview: jest.fn().mockResolvedValue({
          success: true,
          previewId: 'preview-1',
          approvalId: 'perm-selfmod-apply-1',
          relativePath: 'src/sample.ts',
          summary: 'Atualiza o valor exportado.',
          diffSummary: '@@ -1 +1 @@\n-export const value = 1;\n+export const value = 2;',
        }),
      },
    });

    await controller.handleCommand(ctx, 'src/sample.ts -- ajuste o guard');

    const replyText = String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'));
    expect(replyText).toMatch(/Use the buttons below, or reply with \/approve 1 · \/reject 1/);
    expect(replyText).not.toContain('/selfmod apply preview-1');
    const replyMarkup = JSON.stringify(ctx.reply.mock.calls[0]?.[1] || {});
    // Human decision path is the ordinal; the permission id never reaches the markup.
    expect(replyMarkup).toContain('/approve 1');
    expect(replyMarkup).toContain('/reject 1');
    expect(replyMarkup).not.toContain('perm-selfmod-apply-1');
  });

  it('answers /selfmod apply with the honest usage text and never executes anything', async () => {
    const ctx = {
      chat: { id: 42, type: 'private' },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as { chat: { id: number; type: string }; from: { id: number }; reply: jest.Mock };
    const { controller, deps } = createController();

    await controller.handleCommand(ctx, 'apply preview-1');

    const replyText = String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'));
    expect(replyText).toContain('Usage:');
    expect(replyText).toContain('/selfmod rollback <change_id>');
    // Usage is honest: the retired apply subcommand is not listed.
    expect(replyText).not.toContain('/selfmod apply');
    expect(deps.taskManager.createPendingTask).not.toHaveBeenCalled();
    expect(deps.selfModificationService.createPreview).not.toHaveBeenCalled();
    expect(deps.selfModificationService.applyPreview).not.toHaveBeenCalled();
  });

  it('blocks rollback for admins that are not owner or trusted', async () => {
    config.telegramUserRoles = {
      ...originalTelegramUserRoles,
      '42': ['admin'],
    };
    const ctx = {
      chat: { id: 42, type: 'private' },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as { chat: { id: number; type: string }; from: { id: number }; reply: jest.Mock };
    const { controller, deps } = createController(
      createTask({
        raw_message: '/selfmod rollback change-123',
        normalized_message: '/selfmod rollback change-123',
      }),
      {
        selfModificationService: {
          rollbackChangeSet: jest.fn(),
        },
      },
    );

    await controller.handleCommand(ctx, 'rollback change-123');

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('owner/trusted');
    expect(deps.taskManager.createPendingTask).not.toHaveBeenCalled();
    expect(deps.selfModificationService.rollbackChangeSet).not.toHaveBeenCalled();
  });

  it('dispatches goal previews and rollbacks for trusted operators', async () => {
    config.telegramUserRoles = {
      ...originalTelegramUserRoles,
      '42': ['trusted'],
    };
    const ctx = {
      chat: { id: 42, type: 'private' },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as { chat: { id: number; type: string }; from: { id: number }; reply: jest.Mock };
    const { controller, deps } = createController(createTask(), {
      selfModificationService: {
        createPreview: jest.fn(),
        createGoalPreview: jest.fn().mockResolvedValue({
          success: true,
          mode: 'goal',
          previewId: 'goal-preview-1',
          summary: 'Changeset pronto.',
          changeCount: 2,
          validationPlan: ['build', 'launcher dry-run'],
          diffSummary: 'diff',
        }),
        applyPreview: jest.fn(),
        rollbackChangeSet: jest.fn().mockResolvedValue({
          success: true,
          changeId: 'change-123',
          restoredFiles: 2,
          summary: 'Rollback concluido.',
        }),
      },
    });

    await controller.handleCommand(ctx, 'goal -- criar capability de teste');
    await controller.handleCommand(ctx, 'rollback change-123');

    expect(deps.selfModificationService.createGoalPreview).toHaveBeenCalledWith(
      'criar capability de teste',
      '42',
      expect.objectContaining({
        buildMode: expect.any(Boolean),
        ownerOrTrusted: expect.any(Boolean),
      }),
    );
    expect(deps.selfModificationService.rollbackChangeSet).toHaveBeenCalledWith('change-123', '42');
  });

  it('preserves validation output when a preview is blocked', async () => {
    const ctx = {
      chat: { id: 42, type: 'private' },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as { chat: { id: number; type: string }; from: { id: number }; reply: jest.Mock };
    const { controller, deps, task } = createController(createTask(), {
      selfModificationService: {
        createPreview: jest.fn().mockResolvedValue({
          success: false,
          previewId: 'preview-blocked',
          relativePath: 'src/sample.ts',
          summary: 'Preview bloqueado pela validacao.',
          diffSummary: null,
          validationOutput: 'lint: found 2 issues',
        }),
        applyPreview: jest.fn(),
      },
    });

    await controller.handleCommand(ctx, 'src/sample.ts -- ajuste o guard');

    expect(task.status).toBe('failed');
    expect(deps.selfModificationService.createPreview).toHaveBeenCalled();
    expect(String(ctx.reply.mock.calls[0]?.[0] ?? '')).toMatch(/Saida da validacao|validation|Preview|bloqueado/i);
  });
});
