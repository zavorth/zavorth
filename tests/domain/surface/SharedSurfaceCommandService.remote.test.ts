import { SharedSurfaceCommandService } from '../../../src/domain/workspace/application/SharedSurfaceCommandService.js';
import { ZavorthSmartCommandSurfaceService } from '../../../src/domain/surface/application/ZavorthSmartCommandSurfaceService.js';
import { config } from '../../../src/shared/config/index';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SharedSurfaceCommandService', () => {
  const originalProvider = config.llmProvider;
  const originalGeminiProviderSettings = config.providers.gemini;
  const hadGeminiProviderSettings = Object.prototype.hasOwnProperty.call(config.providers, 'gemini');
  const originalOpenAiKey = config.openaiApiKey;
  const originalOpenRouterKey = config.openRouterApiKey;
  const originalTelegramUserRoles = config.telegramUserRoles;
  const originalSelfmodPolicy = config.zavorthSelfmodPolicy;

  afterEach(() => {
    (asPartial(config)).llmProvider = originalProvider;
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    (asPartial(config)).openaiApiKey = originalOpenAiKey;
    (asPartial(config)).openRouterApiKey = originalOpenRouterKey;
    (asPartial(config)).telegramUserRoles = originalTelegramUserRoles;
    (asPartial(config)).zavorthSelfmodPolicy = originalSelfmodPolicy;
  });

  it('answers explicit /selfmod apply with usage instead of executing (apply is not a chat subcommand)', async () => {
    (asPartial(config)).telegramUserRoles = {
      ...(originalTelegramUserRoles || {}),
      '42': ['owner'],
    };
    const ctx = {
      platform: 'telegram',
      userId: '42',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/selfmod apply preview-1',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const selfModificationCommandService = {
      createPreview: jest.fn(),
      createGoalPreview: jest.fn(),
      applyPreview: jest.fn(),
      rollbackChangeSet: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      selfModificationCommandService: asPartial(selfModificationCommandService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    const replyBlob = String(ctx.reply.mock.calls.map((c) => c[0]).join('\n'));
    expect(replyBlob).toContain('Guarded selfmod usage');
    // Honest usage: the retired apply subcommand is not listed.
    expect(replyBlob).not.toMatch(/\/selfmod apply/);
    expect(selfModificationCommandService.applyPreview).not.toHaveBeenCalled();
    expect(selfModificationCommandService.createPreview).not.toHaveBeenCalled();
  });

  it('routes explicit /perm commands through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/perm show perm-123',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const permission = {
      permission_id: 'perm-123',
      status: 'approved',
      scope: 'once',
      executor: 'external_executor',
      kind: 'workspace_access',
      workspace: 'C:\\workspace',
      requested_value: 'workspace',
      resolved_value: 'workspace',
      requested_by: 'telegram-user',
      decided_by: 'telegram-user',
      decision_note: null,
      reason: 'Supervised workspace access.',
    };
    const permissionService = {
      listRequests: jest.fn(async () => [permission]),
      getRequest: jest.fn(async () => permission),
      approveRequest: jest.fn(),
      rejectRequest: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      permissionService: asPartial(permissionService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    // Proposal-time card (may include reply_markup as 2nd arg).
    const permReply = String(ctx.reply.mock.calls[0]?.[0] || '');
    expect(permReply).toContain('Approval needed');
    expect(permReply).toMatch(/\/perm approve 1|buttons/i);
  });

  it('routes explicit /approve commands through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/approve task-123',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskApprovalController = {
      handleApproval: jest.fn(async () => undefined),
      handleRejection: jest.fn(async () => undefined),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskApprovalController: asPartial(taskApprovalController),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(taskApprovalController.handleApproval).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
      }),
      'task-123',
    );
    expect(taskApprovalController.handleRejection).not.toHaveBeenCalled();
  });

  it('routes explicit /reject commands through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/reject task-123',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskApprovalController = {
      handleApproval: jest.fn(async () => undefined),
      handleRejection: jest.fn(async () => undefined),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskApprovalController: asPartial(taskApprovalController),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(taskApprovalController.handleRejection).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
      }),
      'task-123',
    );
    expect(taskApprovalController.handleApproval).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text task approval (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'aprove a tarefa task-123',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskApprovalController = {
      handleApproval: jest.fn(async () => undefined),
      handleRejection: jest.fn(async () => undefined),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskApprovalController: asPartial(taskApprovalController),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(taskApprovalController.handleApproval).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text latest pending task approvals (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'aprove a ultima tarefa pendente',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskApprovalController = {
      handleApproval: jest.fn(async () => undefined),
      handleRejection: jest.fn(async () => undefined),
    };
    const taskManager = {
      getRecentTasks: jest.fn(() => [
        {
          task_id: 'task-2',
          requires_approval: true,
          approval_status: 'pending',
          status: 'waiting_approval',
          raw_message: 'publicar o rollout do discord',
        },
      ]),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskApprovalController: asPartial(taskApprovalController),
      taskManager: asPartial(taskManager),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(taskManager.getRecentTasks).not.toHaveBeenCalled();
    expect(taskApprovalController.handleApproval).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text contextual task approvals (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'aprove a tarefa de onboarding do discord',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskApprovalController = {
      handleApproval: jest.fn(async () => undefined),
      handleRejection: jest.fn(async () => undefined),
    };
    const taskManager = {
      getRecentTasks: jest.fn(() => []),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskApprovalController: asPartial(taskApprovalController),
      taskManager: asPartial(taskManager),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(taskApprovalController.handleApproval).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('routes explicit /undo without a task id through the latest undoable task', async () => {
    const smartSpy = jest.spyOn(ZavorthSmartCommandSurfaceService.prototype, 'canHandle').mockReturnValue(false);
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/undo',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskExecutionController = {
      handleUndo: jest.fn(async () => undefined),
      resumeTaskExecution: jest.fn(async () => undefined),
    };
    const taskManager = {
      getRecentTasks: jest.fn(() => [
        {
          task_id: 'task-2',
          rollback_available: true,
          raw_message: 'ajustar onboarding do discord',
          result_summary: null,
          error_summary: null,
          intent: 'review',
          target: null,
        },
      ]),
      getTask: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskExecutionController: asPartial(taskExecutionController),
      taskManager: asPartial(taskManager),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(taskExecutionController.handleUndo).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
      }),
      'task-2',
    );
    smartSpy.mockRestore();
  });

  it('does not keyword-route free-text undo (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'desfaca a tarefa de onboarding do discord',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskExecutionController = {
      handleUndo: jest.fn(async () => undefined),
      resumeTaskExecution: jest.fn(async () => undefined),
    };
    const taskManager = {
      getRecentTasks: jest.fn(() => []),
      getTask: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskExecutionController: asPartial(taskExecutionController),
      taskManager: asPartial(taskManager),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(taskExecutionController.handleUndo).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text recent-task status followups (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'e a ultima tarefa?',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskManager = {
      getRecentTasks: jest.fn(() => []),
      getTask: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskManager: asPartial(taskManager),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(taskManager.getRecentTasks).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text recent-task next-step followups (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'o que falta nela?',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const taskManager = {
      getRecentTasks: jest.fn(() => []),
      getTask: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskManager: asPartial(taskManager),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(taskManager.getRecentTasks).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text task reopen/retry (agent-first purity)', async () => {
    const phrases = [
      'tente de novo a tarefa de onboarding do discord',
      'reabra isso',
      'repita isso com mais foco no discord',
      'faca igual de novo com um resumo mais curto',
      'faca a mesma coisa para o slack',
      'gera outra versao mais curta para o app',
      'agora faz para telegram tambem',
      'usa o mesmo formato da anterior',
      'mantem a ideia mas deixa mais executivo',
      'deixa mais curto',
      'faz mais tecnico',
      'menos marketing',
    ];
    const surfaceTaskDispatcher = {
      dispatchTaskMessage: jest.fn(async () => ({ task: { task_id: 'task-99' } })),
    };
    const taskManager = {
      getRecentTasks: jest.fn(() => []),
      getTask: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      taskManager: asPartial(taskManager),
      surfaceTaskDispatcher: asPartial(surfaceTaskDispatcher),
    });

    for (const rawText of phrases) {
      const ctx = {
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
        isGroup: false,
        rawText,
        reply: jest.fn(async () => undefined),
        editMessage: jest.fn(async () => undefined),
      };
      const handled = await service.maybeHandle(asPartial(ctx));
      expect(handled).toBe(false);
      expect(ctx.reply).not.toHaveBeenCalled();
    }

    expect(surfaceTaskDispatcher.dispatchTaskMessage).not.toHaveBeenCalled();
    expect(taskManager.getRecentTasks).not.toHaveBeenCalled();
  });
});
