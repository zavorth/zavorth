import { TelegramPermissionController } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramPermissionController';
import { ZavorthBridgeWindowAutomator } from '../../../../../../../src/domain/execution/agents/ZavorthBridgeWindowAutomator';
import { config } from '../../../../../../../src/shared/config/index';
import type { Context } from 'grammy';
import type { Task } from '../../../../../../../src/contracts/core/TaskContract';
import type { PermissionRequest } from '../../../../../../../src/contracts/core/PermissionRequest';
import type { TaskManager } from '../../../../../../../src/domain/execution/orchestrator/TaskManager';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/**
 * White-box seam: the suites drive grammy-typed handlers with narrow ctx
 * doubles and assert on jest mocks, so this widens exactly the members the
 * tests read while keeping the handlers' parameter types intact.
 */
type TelegramTestContext = Context & {
  reply: jest.Mock;
  answerCallbackQuery?: jest.Mock;
  editMessageReplyMarkup?: jest.Mock;
};

function telegramCtx(overrides: { from?: { id: number } } = {}): TelegramTestContext {
  return asPartial<TelegramTestContext>({
    from: { id: 42 },
    reply: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  });
}


interface MockPermissionService {
  grantPolicy: jest.Mock;
  approveRequest: jest.Mock;
  rejectRequest: jest.Mock;
  listRequests: jest.Mock;
  listApprovedRequests: jest.Mock;
  getRequest: jest.Mock;
}

interface MockTaskManager {
  getTask: jest.Mock;
  advanceState: jest.Mock;
  getRecentTasks?: jest.Mock;
  getRecentTasksByChat?: jest.Mock;
}

interface MockBotApi {
  sendMessage: jest.Mock;
}


interface MockCompanionBridge {
  isOnline: jest.Mock;
  readStatus: jest.Mock;
}

interface MockAuditLogger {
  logPermissionDecision: jest.Mock;
  logApprovalDecision: jest.Mock;
}

interface MockControllerDeps {
  permissionService?: Partial<MockPermissionService>;
  taskManager?: MockTaskManager;
  botApi?: MockBotApi;
  persistTask?: jest.Mock;
  getZavorthBridgeController?: jest.Mock;
  resumeTaskExecution?: jest.Mock;
  resumeWorkflowExecution?: jest.Mock;
  resumeFileDeliveryPermission?: jest.Mock;
  resumeFileInspectionPermission?: jest.Mock;
  handleUndo?: jest.Mock;
  workflowRunService?: {
    applyStageApprovalDecision: jest.Mock;
  };
  createCompanionBridge?: () => MockCompanionBridge;
  hostIdentityService?: {
    getStatus: jest.Mock;
  };
  auditLogger?: Partial<MockAuditLogger>;
}

describe('TelegramPermissionController', () => {
  const originalHighRiskPin = config.highRiskApprovalPin;
  const originalHighRiskTotpSecret = config.highRiskApprovalTotpSecret;
  const originalHighRiskTotpSecretRef = config.highRiskApprovalTotpSecretRef;
  const originalHighRiskTotpEnvFallback = config.highRiskApprovalAllowEnvFallback;
  const originalTelegramUserRoles = { ...(config.telegramUserRoles || {}) };

  beforeEach(() => {
    config.telegramUserRoles = {
      ...originalTelegramUserRoles,
      '42': ['admin']};
  });

  afterEach(() => {
    config.highRiskApprovalPin = originalHighRiskPin;
    config.highRiskApprovalTotpSecret = originalHighRiskTotpSecret;
    config.highRiskApprovalTotpSecretRef = originalHighRiskTotpSecretRef;
    config.highRiskApprovalAllowEnvFallback = originalHighRiskTotpEnvFallback;
    config.telegramUserRoles = { ...originalTelegramUserRoles };
    jest.restoreAllMocks();
  });

  function createController(overrides: MockControllerDeps = {}) {
    const createCompanionBridge =
      overrides.createCompanionBridge ||
      (() => ({
        isOnline: jest.fn().mockResolvedValue(false),
        readStatus: jest.fn().mockResolvedValue(null),
      }));
    const defaultPermissionService = {
      grantPolicy: jest.fn().mockResolvedValue({
        permission_id: 'perm-1',
        executor: 'codex',
        kind: 'command_access',
        scope: 'persistent',
        resolved_value: 'npm test',
        decision_note: null,
      }),
      approveRequest: jest.fn().mockResolvedValue({
        permission_id: 'perm-1',
        executor: 'codex',
        kind: 'command_access',
        scope: 'persistent',
        resolved_value: 'npm test',
        metadata: {},
      }),
      rejectRequest: jest.fn().mockResolvedValue({
        permission_id: 'perm-1',
        executor: 'codex',
        kind: 'command_access',
        scope: 'persistent',
        resolved_value: 'npm test',
        decision_note: 'revogado',
      }),
      listRequests: jest.fn().mockResolvedValue([]),
      listApprovedRequests: jest.fn().mockResolvedValue([]),
      getRequest: jest.fn().mockResolvedValue(null),
      runPostApprovalEffects: jest.fn().mockResolvedValue([]),
    };
    return new TelegramPermissionController({
      taskManager: asPartial<TaskManager>({
        getTask: jest.fn(),
        advanceState: jest.fn(),
        ...overrides.taskManager,
      }),
      botApi: { sendMessage: jest.fn() },
      persistTask: jest.fn(),
      getZavorthBridgeController: jest.fn(),
      resumeTaskExecution: jest.fn(),
      resumeWorkflowExecution: jest.fn().mockResolvedValue(false),
      workflowRunService: {
        applyStageApprovalDecision: jest.fn(),
        ...overrides.workflowRunService,
      },
      createCompanionBridge,
      ...overrides,
      // Merge after the override spread: a test-provided permissionService
      // extends the defaults instead of clobbering them (the post-approval
      // effect dispatch must stay mockable on every controller instance).
      permissionService: asPartial({
        ...defaultPermissionService,
        ...(overrides.permissionService as Record<string, unknown> | undefined),
      }),
    });
  }

  it('creates persistent policies via /permallow with normalized kinds', async () => {
    const grantPolicy = jest.fn().mockResolvedValue({
      permission_id: 'perm-1',
      executor: 'codex',
      kind: 'command_access',
      scope: 'persistent',
      resolved_value: 'npm test',
      decision_note: null,
    });
    const controller = createController({
      permissionService: {
        grantPolicy,
      },
    });
    const ctx = telegramCtx();

    await controller.handlePermissionAllowCommand(
      ctx,
      'executor=codex kind=command value="npm test" scope=persistent',
    );

    expect(grantPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        executor: 'codex',
        kind: 'command_access',
        scope: 'persistent',
        requested_value: 'npm test',
        resolved_value: 'npm test',
        metadata: expect.objectContaining({
          match_type: 'exact'})}),
    );
    expect(String(ctx.reply.mock.calls.map((c: unknown[]) => c?.[0]).join('\n'))).toMatch(/Aprovado|Permission approved|approved/i);
  });

  it('accepts fine-grained policy hints in /permallow for path and command permissions', async () => {
    const grantPolicy = jest.fn().mockResolvedValue({
      permission_id: 'perm-2',
      executor: 'file_delivery',
      kind: 'workspace_access',
      scope: 'workspace',
      resolved_value: 'C:/fora',
      decision_note: null,
    });
    const controller = createController({
      permissionService: {
        grantPolicy,
      },
    });
    const ctx = telegramCtx();

    await controller.handlePermissionAllowCommand(
      ctx,
      'executor=file_delivery kind=folder value="C:/fora" scope=workspace access=read_write',
    );

    expect(grantPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          access_level: 'read_write'})}),
    );
  });

  it('revokes a policy through /permrevoke using short ids', async () => {
    const rejectRequest = jest.fn().mockResolvedValue({
      permission_id: 'perm-1',
      executor: 'codex',
      kind: 'command_access',
      scope: 'persistent',
      resolved_value: 'npm test',
      decision_note: 'revogado',
    });
    const controller = createController({
      permissionService: {
        getRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-12345678',
          executor: 'codex',
          kind: 'command_access',
          scope: 'persistent',
          resolved_value: 'npm test',
        }),
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-12345678',
            executor: 'codex',
            kind: 'command_access',
            scope: 'persistent',
            resolved_value: 'npm test',
          },
        ]),
        rejectRequest,
      },
    });
    const ctx = telegramCtx();

    await controller.handlePermissionRevokeCommand(ctx, 'perm-123 revogada pelo operador');

    expect(rejectRequest).toHaveBeenCalledWith(
      'perm-12345678',
      '42',
      'revogada pelo operador',
    );
    expect(String(ctx.reply.mock.calls.map((c: unknown[]) => c?.[0]).join('\n'))).toMatch(/Rejeitado|Permission rejected|rejected/i);
  });

  it('formats created permission prompts with quick actions', () => {
    const controller = createController();

    const text = controller.formatPermissionCreatedMessage(asPartial<PermissionRequest>({
      permission_id: 'perm-12345678',
      executor: 'external_executor',
      kind: 'agent_binding',
      scope: 'workspace',
      reason: 'workspace mismatch',
      workspace: 'C:/repo',
      requested_value: '/mnt/c/repo',
      resolved_value: 'zavorth',
      metadata: {
        agent_role: 'reviewer',
        suggested_command: 'runtime adapters bind zavorth --workspace "/mnt/c/repo" --non-interactive',
      },
    }));

    expect(text).toContain('I need your decision to unblock this ExternalExecutor workflow.');
    expect(text).toContain('Quick choices');
    expect(text).toContain('Use in this project');
    expect(text).toContain('Save for future requests');
    expect(text).toContain('Role: reviewer');
    expect(text).toContain('/perm approve 1');
    expect(text).toContain('/perm approve perm-123 scope=workspace');
    expect(text).toContain('Technical suggestion');
  });

  it('formats permission lists with a more human-readable subject', () => {
    const controller = createController();

    const text = controller.formatPermissionList(
      asPartial<PermissionRequest>([
        {
          permission_id: 'perm-file-12345678',
          executor: 'file_delivery',
          kind: 'workspace_access',
          scope: 'once',
          status: 'pending',
          requested_value: 'C:/fora',
          resolved_value: 'C:/fora',
          metadata: {
            permission_source: 'file_delivery',
            access_level: 'read_only',
          },
        },
      ]),
      'pending',
    );

    expect(text).toContain('Permission');
    expect(text).toContain('Local read for file delivery');
    expect(text).toContain('Scope:');
  });

  it('shows permission details through /perm show with grouped sections', async () => {
    const permission = {
      permission_id: 'perm-external_executor-12345678',
      executor: 'external_executor',
      kind: 'agent_binding',
      scope: 'workspace',
      status: 'pending',
      workspace: 'C:/repo',
      task_id: 'task-123',
      requested_value: 'reviewer-agent',
      resolved_value: 'reviewer-agent',
      reason: 'workspace mismatch',
      created_at: '2026-04-04T10:00:00.000Z',
      updated_at: null,
      decided_by: null,
      decision_note: null,
      metadata: {
        agent_role: 'reviewer',
      },
    };
    const listRequests = jest.fn().mockImplementation(async (status: string) => {
      if (status === 'pending') {
        return [permission];
      }
      if (status === 'all') {
        return [permission];
      }
      return [];
    });
    const controller = createController({
      permissionService: {
        listRequests,
      },
    });
    const ctx = telegramCtx();

    await controller.handlePermissionCommand(ctx, 'show perm-external_executor');

    const [message] = ctx.reply.mock.calls[0];
    expect(message).toMatch(/Resumo|Summary/i);
    expect(message).toMatch(/Executor interno: external_executor|Internal executor: external_executor/i);
    expect(message).toMatch(/Valores:|Values:/i);
    expect(message).toMatch(/Historico:|History:/i);
    expect(message).toMatch(/Papel: reviewer|Role: reviewer/i);
    expect(message).toContain('ExternalExecutor Agent [require_user_confirmation]');
    expect(message).toContain('- redacted: yes');
    expect(message).toMatch(/Acoes|Actions/i);
  });

  it('includes the detected ZavorthBridge prompt summary in the Telegram permission message', () => {
    const controller = createController();

    const text = controller.formatPermissionCreatedMessage(asPartial<PermissionRequest>({
      permission_id: 'perm-ag-12345678',
      executor: 'zavorthBridge',
      kind: 'ui_permission',
      scope: 'once',
      reason: 'O ZavorthBridge pediu permissao na UI: Allow command execution for npm test',
      workspace: 'C:/repo',
      requested_value: 'approve-visible-step-once',
      resolved_value: 'approve-visible-step-once',
      metadata: {
        permission_prompt_summary: 'Allow command execution for npm test',
      },
    }));

    expect(text).toContain('Recommended approval');
    expect(text).toContain('Prompt detected: Allow command execution for npm test');
  });

  it('offers a conversation-scoped approval button for ZavorthBridge UI permissions', () => {
    const controller = createController();

    const keyboard = controller.buildPermissionKeyboard(asPartial({
      permission_id: 'perm-zavorth-bridge-1',
      executor: 'zavorthBridge',
      kind: 'ui_permission',
      scope: 'once',
      status: 'pending'}));

    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:approve:perm-zav:session');
    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:approve:perm-zav:once');
  });

  it('offers a task-scoped approval button for ExternalExecutor path access permissions', () => {
    const controller = createController();

    const keyboard = controller.buildPermissionKeyboard(asPartial({
      permission_id: 'perm-external_executor-path-1',
      executor: 'external_executor',
      kind: 'workspace_access',
      scope: 'once',
      status: 'pending'}));

    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('Allow for this task only');
    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:approve:perm-ext:once');
    expect(JSON.stringify(keyboard.inline_keyboard)).not.toContain('persistent');
  });

  it('offers scoped approval buttons for local file access permissions', () => {
    const controller = createController();

    const keyboard = controller.buildPermissionKeyboard(asPartial({
      permission_id: 'perm-file-path-1',
      executor: 'file_delivery',
      kind: 'workspace_access',
      scope: 'once',
      status: 'pending'}));

    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('Allow for this task only');
    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:approve:perm-fil:once');
    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:approve:perm-fil:workspace');
    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:reject:perm-fil');
  });

  it('formats local file access permission prompts with explicit guidance', () => {
    const controller = createController();

    const text = controller.formatPermissionCreatedMessage(asPartial({
      permission_id: 'perm-file-12345678',
      executor: 'file_delivery',
      kind: 'workspace_access',
      scope: 'once',
      reason: 'Esse caminho existe, mas ainda nao esta nas areas liberadas para leitura e envio pelo Zavorth.',
      workspace: 'C:/repo',
      requested_value: 'C:/fora',
      resolved_value: 'C:/fora',
      metadata: {
        original_request: 'me envie "C:/fora/index.html"'}}));

    expect(text).toContain('Zavorth found the requested path');
    expect(text).toContain('Requested folder: C:/fora');
    expect(text).toContain('Access level');
    expect(text).toContain('Allow read-only for this task only');
    expect(text).toContain('/perm approve 1');
    expect(text).toContain('/perm approve perm-fil scope=once access=read_only');
  });

  it('offers scoped approval buttons for Google AI Studio tools', () => {
    const controller = createController();

    const keyboard = controller.buildPermissionKeyboard(asPartial({
      permission_id: 'perm-aistudio-tools-1',
      executor: 'aistudio',
      kind: 'builtin_tool_access',
      scope: 'once',
      status: 'pending',
      metadata: {
        requested_tools: ['google_search', 'code_execution']}}));

    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:approve:perm-ais:once');
    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:approve:perm-ais:workspace');
    expect(JSON.stringify(keyboard.inline_keyboard)).toContain('perm:reject:perm-ais');
  });

  it('formats Google AI Studio permission prompts with explicit guidance', () => {
    const controller = createController();

    const text = controller.formatPermissionCreatedMessage(asPartial({
      permission_id: 'perm-aistudio-12345678',
      executor: 'aistudio',
      kind: 'service_access',
      scope: 'once',
      reason: 'O Google AI Studio pediu acesso ao servico drive.',
      workspace: 'C:/repo',
      requested_value: 'drive',
      resolved_value: 'drive',
      metadata: {
        requested_services: ['drive'],
        suggested_model: 'gemini-2.5-pro',
        service_request_reason: 'Preciso ler um documento para concluir a tarefa.'}}));

    expect(text).toContain('Google AI Studio requested extra access');
    expect(text).toContain('Requested service(s): drive');
    expect(text).toContain('Suggested model: gemini-2.5-pro');
    expect(text).toContain('Allow for this task only');
    expect(text).toContain('/perm approve 1');
    expect(text).toContain('/perm approve perm-ais scope=once');
  });

  it('creates manual ExternalExecutor bindings with an explicit role', async () => {
    const grantPolicy = jest.fn().mockResolvedValue({
      permission_id: 'perm-external_executor-1',
      executor: 'external_executor',
      kind: 'agent_binding',
      scope: 'persistent',
      resolved_value: 'reviewer-agent',
      decision_note: null});
    const controller = createController({
      permissionService: asPartial({
        grantPolicy})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionAllowCommand(
      ctx,
      'executor=external_executor kind=agent_binding value=reviewer-agent role=reviewer scope=persistent workspace="C:/repo"',
    );

    expect(grantPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        executor: 'external_executor',
        kind: 'agent_binding',
        metadata: expect.objectContaining({
          agent_role: 'reviewer'})}),
    );
  });

  it('preserves task-local extra allowed paths while loading persisted ExternalExecutor policies', async () => {
    const task = asPartial<Task>({
      workspace: 'C:/repo',
      metadata: {
        extra_allowed_paths: ['C:/workspace'],
        external_executor_agent_role: 'default'}});
    const listApprovedRequests = jest
      .fn()
      .mockResolvedValueOnce([
        {
          resolved_value: 'C:/repo/shared'}])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const persistTask = jest.fn();
    const controller = createController({
      permissionService: asPartial({
        listApprovedRequests}),
      persistTask});

    await controller.applyPersistedPermissionPolicies(asPartial(task), 'external_executor');

    expect(task.metadata.extra_allowed_paths).toEqual(
      expect.arrayContaining(['C:/workspace', 'C:/repo/shared']),
    );
    expect(task.metadata.extra_allowed_path_policies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'C:/repo/shared',
          access_level: 'read_only'})]),
    );
    expect(persistTask).toHaveBeenCalledWith(task);
  });

  it('loads persisted command policies with match type metadata', async () => {
    const task = asPartial<Task>({
      workspace: 'C:/repo',
      metadata: {
        extra_allowed_commands: ['npm test']}});
    const listApprovedRequests = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          permission_id: 'perm-cmd-1',
          resolved_value: 'npm run *',
          metadata: { match_type: 'prefix' },
          scope: 'workspace'}]);
    const persistTask = jest.fn();
    const controller = createController({
      permissionService: asPartial({
        listApprovedRequests}),
      persistTask});

    await controller.applyPersistedPermissionPolicies(asPartial(task), 'codex');

    expect(task.metadata.extra_allowed_command_policies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          command: 'npm run *',
          match_type: 'prefix'})]),
    );
    expect(persistTask).toHaveBeenCalledWith(task);
  });

  it('loads persisted Google AI Studio permissions into the task metadata', async () => {
    const task = asPartial<Task>({
      workspace: 'C:/repo',
      metadata: {
        aistudio_allowed_tools: ['google_search']}});
    const listApprovedRequests = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          permission_id: 'perm-tool-1',
          resolved_value: 'google_search, code_execution',
          metadata: {
            requested_tools: ['google_search', 'code_execution']}}])
      .mockResolvedValueOnce([
        {
          permission_id: 'perm-service-1',
          resolved_value: 'drive',
          metadata: {
            requested_services: ['drive']}}]);
    const persistTask = jest.fn();
    const controller = createController({
      permissionService: asPartial({
        listApprovedRequests}),
      persistTask});

    await controller.applyPersistedPermissionPolicies(asPartial(task), 'aistudio');

    expect(task.metadata.aistudio_allowed_tools).toEqual(
      expect.arrayContaining(['google_search', 'code_execution']),
    );
    expect(task.metadata.aistudio_allowed_services).toEqual(['drive']);
    expect(persistTask).toHaveBeenCalledWith(task);
  });

  it('approves Google AI Studio tool access for the current task and resumes execution', async () => {
    const task = asPartial<Task>({
      task_id: 'task-aistudio-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      metadata: {}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-aistudio-tools-1',
            task_id: 'task-aistudio-1',
            executor: 'aistudio',
            kind: 'builtin_tool_access',
            scope: 'once',
            status: 'pending',
            requested_value: 'google_search, code_execution',
            resolved_value: 'google_search, code_execution',
            metadata: {
              requested_tools: ['google_search', 'code_execution'],
              suggested_model: 'gemini-2.5-pro'}}]),
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-aistudio-tools-1',
          task_id: 'task-aistudio-1',
          executor: 'aistudio',
          kind: 'builtin_tool_access',
          scope: 'once',
          status: 'approved',
          requested_value: 'google_search, code_execution',
          resolved_value: 'google_search, code_execution',
          metadata: {
            requested_tools: ['google_search', 'code_execution'],
            suggested_model: 'gemini-2.5-pro'}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-ais:workspace');

    expect(task.requires_approval).toBe(false);
    expect(task.approval_status).toBe('approved');
    expect(task.metadata.aistudio_allowed_tools).toEqual(
      expect.arrayContaining(['google_search', 'code_execution']),
    );
    expect(task.metadata.aistudio_model).toBe('gemini-2.5-pro');
    expect(task.metadata.pendingPermissionId).toBeNull();
    expect(resumeTaskExecution).toHaveBeenCalledWith(ctx, task);
  });

  it('runs central post-approval effects after an inline approve and reports the honest outcome', async () => {
    const permission = {
      permission_id: 'perm-selfmod-apply-1',
      executor: 'selfmod',
      kind: 'apply',
      scope: 'once',
      status: 'pending',
      requested_value: 'preview-1',
      resolved_value: null,
      metadata: {}};
    const approved = {
      ...permission,
      status: 'approved',
      decided_by: '42'};
    const runPostApprovalEffects = jest.fn().mockResolvedValue([
      {
        key: 'selfmod:apply',
        success: false,
        summary: 'post-approval effect failed: sandbox unavailable'}]);
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([permission]),
        approveRequest: jest.fn().mockResolvedValue(approved),
        runPostApprovalEffects})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-selfmod:once');

    expect(runPostApprovalEffects).toHaveBeenCalledWith(approved);
    const replies = String(ctx.reply.mock.calls.map((c: unknown[]) => c?.[0]).join('\n'));
    expect(replies).toContain('Approved, but the effect failed: post-approval effect failed: sandbox unavailable');
  });

  it('keeps the plain approval reply when no post-approval effect is registered', async () => {
    const permission = {
      permission_id: 'perm-codex-command-1',
      executor: 'codex',
      kind: 'command_access',
      scope: 'once',
      status: 'pending',
      requested_value: 'npm test',
      resolved_value: 'npm test',
      metadata: {}};
    const approved = {
      ...permission,
      status: 'approved',
      decided_by: '42'};
    const runPostApprovalEffects = jest.fn().mockResolvedValue([]);
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([permission]),
        approveRequest: jest.fn().mockResolvedValue(approved),
        runPostApprovalEffects})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-codex:once');

    expect(runPostApprovalEffects).toHaveBeenCalledWith(approved);
    const replies = String(ctx.reply.mock.calls.map((c: unknown[]) => c?.[0]).join('\n'));
    expect(replies).toMatch(/Aprovado|Permission approved|approved/i);
    expect(replies).not.toMatch(/effect failed|executed:/i);
  });

  it('resumes file delivery after approving workspace access', async () => {
    const resumeFileDeliveryPermission = jest.fn().mockResolvedValue(true);
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-file-delivery-1',
            executor: 'file_delivery',
            kind: 'workspace_access',
            scope: 'once',
            status: 'pending',
            requested_value: 'C:/fora',
            resolved_value: 'C:/fora',
            metadata: {}}]),
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-file-delivery-1',
          executor: 'file_delivery',
          kind: 'workspace_access',
          scope: 'once',
          status: 'approved',
          requested_value: 'C:/fora',
          resolved_value: 'C:/fora',
          metadata: {}})}),
      resumeFileDeliveryPermission});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-fil:once');

    expect(resumeFileDeliveryPermission).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        permission_id: 'perm-file-delivery-1'}),
    );
    expect(String(ctx.reply.mock.calls.map((c: unknown[]) => c?.[0]).join('\n'))).toContain('Permission approved');
  });

  it('keeps ZavorthBridge handoff approvals on the watcher path when start state is absent', async () => {
    const approveVisibleStep = jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'approveVisibleStep')
      .mockResolvedValue(asPartial({ ok: true, pid: 412 }));
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'readLatestResponse')
      .mockResolvedValue(asPartial({
        ok: true,
        status: 'generating',
        hasPermissionPrompt: false,
        hasInputBar: true,
        visibleModel: 'Gemini 3 Flash',
        responseText: '',
        screenshotPath: null,
        captureMethod: 'uia',
        confidence: 0.95,
        notes: 'prompt dismissed',
        rawResponse: null,
        errorCode: null,
        errorMessage: null,
        taskId: 'task-123'}));
    const finishPrompt = jest.fn();
    const task = asPartial<Task>({
      task_id: 'task-123',
      status: 'waiting_approval',
      approval_status: 'pending',
      metadata: {
        zavorthBridgeTrackingFile: 'tracking.json'}});
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-12345678',
            task_id: 'task-123',
            executor: 'zavorthBridge',
            kind: 'ui_permission',
            scope: 'once',
            status: 'pending',
            requested_value: 'approve-visible-step-once',
            resolved_value: 'approve-visible-step-once'}]),
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-12345678',
          task_id: 'task-123',
          executor: 'zavorthBridge',
          kind: 'ui_permission',
          scope: 'once',
          status: 'approved'})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      getZavorthBridgeController: jest.fn().mockReturnValue({
        finishPrompt})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-123:once');

    expect(approveVisibleStep).toHaveBeenCalledWith(0, 'once', 0);
    expect(finishPrompt).not.toHaveBeenCalled();
    expect(ctx.reply).toHaveBeenCalledWith(
      'Permission sent to ZavorthBridge. I will monitor the real task and notify you when it finishes.',
    );
    expect(task.status).toBe('running');
    expect(task.metadata.pendingPermissionId).toBeNull();
  });

  it('uses the conversation approval mode for ZavorthBridge session approvals', async () => {
    const approveVisibleStep = jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'approveVisibleStep')
      .mockResolvedValue(asPartial({ ok: true, pid: 778 }));
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'readLatestResponse')
      .mockResolvedValue(asPartial({
        ok: true,
        status: 'generating',
        hasPermissionPrompt: false,
        hasInputBar: true,
        visibleModel: 'Gemini 3 Flash',
        responseText: '',
        screenshotPath: null,
        captureMethod: 'uia',
        confidence: 0.95,
        notes: 'prompt dismissed',
        rawResponse: null,
        errorCode: null,
        errorMessage: null,
        taskId: 'task-456'}));
    const task = asPartial<Task>({
      task_id: 'task-456',
      status: 'waiting_approval',
      approval_status: 'pending',
      metadata: {
        zavorthBridgeTrackingFile: 'tracking.json'}});
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-abcdef12',
            task_id: 'task-456',
            executor: 'zavorthBridge',
            kind: 'ui_permission',
            scope: 'once',
            status: 'pending',
            requested_value: 'approve-visible-step-once',
            resolved_value: 'approve-visible-step-once',
            metadata: {
              companion_instance_id: 'bridge-9',
              companion_process_id: 778}}]),
        approveRequest: jest.fn().mockImplementation(async (_permissionId: string, _userId: string, patch: Partial<PermissionRequest>) => ({
          permission_id: 'perm-abcdef12',
          task_id: 'task-456',
          executor: 'zavorthBridge',
          kind: 'ui_permission',
          scope: patch.scope,
          status: 'approved',
          requested_value: patch.requested_value,
          resolved_value: patch.resolved_value,
          metadata: patch.metadata}))}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      getZavorthBridgeController: jest.fn().mockReturnValue({
        finishPrompt: jest.fn()})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-abc:session');

    expect(approveVisibleStep).toHaveBeenCalledWith(0, 'conversation', 778);
    expect(task.metadata.zavorthBridgePermissionScope).toBe('session');
    expect(task.metadata.zavorthBridgePermissionValue).toBe('approve-visible-step-conversation');
  });

  it('prefers the live ZavorthBridge process id when the bridge instance matches the pending permission', async () => {
    const approveVisibleStep = jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'approveVisibleStep')
      .mockResolvedValue(asPartial({ ok: true, pid: 5856 }));
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'readLatestResponse')
      .mockResolvedValue(asPartial({
        ok: true,
        status: 'generating',
        hasPermissionPrompt: false,
        hasInputBar: true,
        visibleModel: 'Gemini 3 Flash',
        responseText: '',
        screenshotPath: null,
        captureMethod: 'uia',
        confidence: 0.95,
        notes: 'prompt dismissed',
        rawResponse: null,
        errorCode: null,
        errorMessage: null,
        taskId: 'task-live-bridge'}));
    const task = asPartial<Task>({
      task_id: 'task-live-bridge',
      status: 'waiting_approval',
      approval_status: 'pending',
      metadata: {
        zavorthBridgeTrackingFile: 'tracking.json',
        zavorthBridgeCompanionInstanceId: 'bridge-live',
        zavorthBridgeCompanionProcessId: 22796}});
    const controller = createController({
      createCompanionBridge: () => ({
        isOnline: jest.fn().mockResolvedValue(true),
        readStatus: jest.fn().mockResolvedValue({
          instanceId: 'bridge-live',
          processId: 5856})}),
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-live-1234',
            task_id: 'task-live-bridge',
            executor: 'zavorthBridge',
            kind: 'ui_permission',
            scope: 'once',
            status: 'pending',
            requested_value: 'approve-visible-step-once',
            resolved_value: 'approve-visible-step-once',
            metadata: {
              companion_instance_id: 'bridge-live',
              companion_process_id: 22796}}]),
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-live-1234',
          task_id: 'task-live-bridge',
          executor: 'zavorthBridge',
          kind: 'ui_permission',
          scope: 'once',
          status: 'approved',
          requested_value: 'approve-visible-step-once',
          resolved_value: 'approve-visible-step-once',
          metadata: {}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      getZavorthBridgeController: jest.fn().mockReturnValue({
        finishPrompt: jest.fn()})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-liv:once');

    expect(approveVisibleStep).toHaveBeenCalledWith(0, 'once', 5856);
    expect(task.metadata.zavorthBridgeCompanionProcessId).toBe(5856);
  });

  it('rejects sibling ZavorthBridge permission requests when one approval succeeds', async () => {
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'approveVisibleStep')
      .mockResolvedValue(asPartial({ ok: true, pid: 778 }));
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'readLatestResponse')
      .mockResolvedValue(asPartial({
        ok: true,
        status: 'generating',
        hasPermissionPrompt: false,
        hasInputBar: true,
        visibleModel: 'Gemini 3 Flash',
        responseText: '',
        screenshotPath: null,
        captureMethod: 'uia',
        confidence: 0.95,
        notes: 'prompt dismissed',
        rawResponse: null,
        errorCode: null,
        errorMessage: null,
        taskId: 'task-777'}));

    const listRequests = jest.fn().mockResolvedValue([
      {
        permission_id: 'perm-main-1234',
        task_id: 'task-777',
        executor: 'zavorthBridge',
        kind: 'ui_permission',
        scope: 'once',
        status: 'pending',
        requested_value: 'approve-visible-step-once',
        resolved_value: 'approve-visible-step-once',
        metadata: {}},
      {
        permission_id: 'perm-dup-9999',
        task_id: 'task-777',
        executor: 'zavorthBridge',
        kind: 'ui_permission',
        scope: 'once',
        status: 'pending',
        requested_value: 'approve-visible-step-once',
        resolved_value: 'approve-visible-step-once',
        metadata: {}}]);
    const rejectRequest = jest.fn().mockResolvedValue({
      permission_id: 'perm-dup-9999',
      executor: 'zavorthBridge',
      kind: 'ui_permission',
      scope: 'once',
      status: 'rejected'});
    const task = asPartial<Task>({
      task_id: 'task-777',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      metadata: {
        pendingPermissionId: 'perm-main-1234',
        pendingPermissionNotifiedAt: '2026-03-25T20:00:00.000Z',
        zavorthBridgeTrackingFile: 'tracking.json'}});
    const controller = createController({
      permissionService: asPartial({
        listRequests,
        rejectRequest,
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-main-1234',
          task_id: 'task-777',
          executor: 'zavorthBridge',
          kind: 'ui_permission',
          scope: 'once',
          status: 'approved',
          requested_value: 'approve-visible-step-once',
          resolved_value: 'approve-visible-step-once',
          metadata: {}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      getZavorthBridgeController: jest.fn().mockReturnValue({
        finishPrompt: jest.fn()})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-mai:once');

    expect(rejectRequest).toHaveBeenCalledWith(
      'perm-dup-9999',
      'system',
      expect.stringContaining('Request replaced by approval'),
    );
    expect(task.metadata.pendingPermissionId).toBeNull();
    expect(task.metadata.pendingPermissionNotifiedAt).toBeNull();
    expect(task.metadata.pendingPermissionNotificationError).toBeNull();
    expect(task.requires_approval).toBe(false);
  });

  it('does not mark ZavorthBridge permission as approved when the prompt remains visible', async () => {
    const approveVisibleStep = jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'approveVisibleStep')
      .mockResolvedValue(asPartial({ ok: true, pid: 991 }));
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'readLatestResponse')
      .mockResolvedValue(asPartial({
        ok: true,
        status: 'permission_prompt',
        hasPermissionPrompt: true,
        hasInputBar: false,
        visibleModel: 'Gemini 3 Flash',
        responseText: '',
        screenshotPath: null,
        captureMethod: 'uia',
        confidence: 0.98,
        notes: 'permission still visible',
        rawResponse: null,
        errorCode: null,
        errorMessage: null,
        taskId: 'task-789'}));
    const approveRequest = jest.fn();
    const task = asPartial<Task>({
      task_id: 'task-789',
      status: 'waiting_approval',
      approval_status: 'pending',
      metadata: {
        zavorthBridgeTrackingFile: 'tracking.json'}});
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-99999999',
            task_id: 'task-789',
            executor: 'zavorthBridge',
            kind: 'ui_permission',
            scope: 'once',
            status: 'pending',
            requested_value: 'approve-visible-step-once',
            resolved_value: 'approve-visible-step-once',
            metadata: {
              companion_process_id: 991}}]),
        approveRequest}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn()})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-999:session');

    expect(approveVisibleStep).toHaveBeenCalledWith(0, 'conversation', 991);
    expect(approveRequest).not.toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({
      text: expect.stringMatching(/Aprovando permissao\.\.\.|Approving permission\.\.\./i)});
  });

  it('rejects ZavorthBridge permission on the live bridge process and marks the task as rejected', async () => {
    const rejectVisibleStep = jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'rejectVisibleStep')
      .mockResolvedValue(asPartial({ ok: true, pid: 5856 }));
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'readLatestResponse')
      .mockResolvedValue(asPartial({
        ok: true,
        status: 'generating',
        hasPermissionPrompt: false,
        hasInputBar: true,
        visibleModel: 'Gemini 3 Flash',
        responseText: '',
        screenshotPath: null,
        captureMethod: 'uia',
        confidence: 0.95,
        notes: 'prompt dismissed after rejection',
        rawResponse: null,
        errorCode: null,
        errorMessage: null,
        taskId: 'task-reject-live'}));
    const task = asPartial<Task>({
      task_id: 'task-reject-live',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      metadata: {
        pendingPermissionId: 'perm-rej-1234',
        zavorthBridgeTrackingFile: 'tracking.json',
        zavorthBridgeCompanionInstanceId: 'bridge-live',
        zavorthBridgeCompanionProcessId: 22796}});
    const rejectRequest = jest.fn().mockResolvedValue({
      permission_id: 'perm-rej-1234',
      task_id: 'task-reject-live',
      executor: 'zavorthBridge',
      kind: 'ui_permission',
      scope: 'once',
      status: 'rejected',
      requested_value: 'approve-visible-step-once',
      resolved_value: 'approve-visible-step-once',
      metadata: {}});
    const controller = createController({
      createCompanionBridge: () => ({
        isOnline: jest.fn().mockResolvedValue(true),
        readStatus: jest.fn().mockResolvedValue({
          instanceId: 'bridge-live',
          processId: 5856})}),
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-rej-1234',
            task_id: 'task-reject-live',
            executor: 'zavorthBridge',
            kind: 'ui_permission',
            scope: 'once',
            status: 'pending',
            requested_value: 'approve-visible-step-once',
            resolved_value: 'approve-visible-step-once',
            metadata: {
              companion_instance_id: 'bridge-live',
              companion_process_id: 22796}}]),
        rejectRequest}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:reject:perm-rej');

    expect(rejectVisibleStep).toHaveBeenCalledWith(0, 5856);
    expect(task.status).toBe('rejected');
    expect(task.approval_status).toBe('rejected');
    expect(task.metadata.zavorthBridgeCompanionProcessId).toBe(5856);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Permission rejected'));
  });

  it('fails an already running ZavorthBridge task when its permission is rejected', async () => {
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'rejectVisibleStep')
      .mockResolvedValue(asPartial({ ok: true, pid: 991 }));
    jest
      .spyOn(ZavorthBridgeWindowAutomator.prototype, 'readLatestResponse')
      .mockResolvedValue(asPartial({
        ok: true,
        status: 'idle',
        hasPermissionPrompt: false,
        hasInputBar: true,
        visibleModel: 'Gemini 3 Flash',
        responseText: '',
        screenshotPath: null,
        captureMethod: 'uia',
        confidence: 0.9,
        notes: 'prompt dismissed after rejection',
        rawResponse: null,
        errorCode: null,
        errorMessage: null,
        taskId: 'task-running-reject'}));

    const task = asPartial<Task>({
      task_id: 'task-running-reject',
      status: 'running',
      approval_status: 'pending',
      requires_approval: true,
      metadata: {
        pendingPermissionId: 'perm-run-1234',
        zavorthBridgeTrackingFile: 'tracking.json'}});
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-run-1234',
            task_id: 'task-running-reject',
            executor: 'zavorthBridge',
            kind: 'ui_permission',
            scope: 'once',
            status: 'pending',
            requested_value: 'approve-visible-step-once',
            resolved_value: 'approve-visible-step-once',
            metadata: {
              companion_process_id: 991}}]),
        rejectRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-run-1234',
          task_id: 'task-running-reject',
          executor: 'zavorthBridge',
          kind: 'ui_permission',
          scope: 'once',
          status: 'rejected',
          requested_value: 'approve-visible-step-once',
          resolved_value: 'approve-visible-step-once',
          metadata: {}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:reject:perm-run');

    expect(task.status).toBe('failed');
    expect(task.approval_status).toBe('rejected');
    expect(task.metadata.pendingPermissionId).toBeNull();
    expect(task.error_summary).toContain('Inline rejection from Telegram');
  });

  it('rejects non-ZavorthBridge workflow permissions and clears pending metadata', async () => {
    const task = asPartial<Task>({
      task_id: 'task-external_executor-reject-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      metadata: {
        pendingPermissionId: 'perm-rej-7654',
        pendingPermissionNotifiedAt: '2026-04-03T20:00:00.000Z',
        pendingPermissionNotificationError: 'callback timeout',
        workflow_run_id: 'wf-external_executor-reject-1',
        workflow_stage_id: 'review'}});
    const applyStageApprovalDecision = jest.fn();
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-rej-7654',
            task_id: 'task-external_executor-reject-1',
            executor: 'external_executor',
            kind: 'workspace_access',
            scope: 'once',
            status: 'pending',
            requested_value: 'C:/workspace',
            resolved_value: 'C:/workspace',
            metadata: {}}]),
        rejectRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-rej-7654',
          task_id: 'task-external_executor-reject-1',
          executor: 'external_executor',
          kind: 'workspace_access',
          scope: 'once',
          status: 'rejected',
          requested_value: 'C:/workspace',
          resolved_value: 'C:/workspace',
          metadata: {}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      workflowRunService: {
        applyStageApprovalDecision}});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:reject:perm-rej');

    expect(task.status).toBe('rejected');
    expect(task.requires_approval).toBe(false);
    expect(task.approval_status).toBe('rejected');
    expect(task.metadata.pendingPermissionId).toBeNull();
    expect(task.metadata.pendingPermissionNotifiedAt).toBeNull();
    expect(task.metadata.pendingPermissionNotificationError).toBeNull();
    expect(task.error_summary).toContain('Inline rejection from Telegram');
    expect(applyStageApprovalDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowRunId: 'wf-external_executor-reject-1',
        stageId: 'review',
        taskId: 'task-external_executor-reject-1',
        action: 'reject'}),
    );
  });

  it('applies ExternalExecutor approvals to the role-specific binding map before resuming', async () => {
    const task = asPartial<Task>({
      task_id: 'task-external_executor-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      metadata: {
        external_executor_agent_role: 'reviewer'}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-76543210',
            task_id: 'task-external_executor-1',
            executor: 'external_executor',
            kind: 'agent_binding',
            scope: 'workspace',
            status: 'pending',
            metadata: {
              agent_role: 'reviewer',
              suggested_agent_id: 'reviewer-agent'}}]),
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-76543210',
          task_id: 'task-external_executor-1',
          executor: 'external_executor',
          kind: 'agent_binding',
          scope: 'workspace',
          status: 'approved',
          resolved_value: 'reviewer-agent',
          metadata: {
            agent_role: 'reviewer',
            suggested_agent_id: 'reviewer-agent'}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-765:workspace');

    expect(task.requires_approval).toBe(false);
    expect(task.metadata.external_executor_agent_id).toBe('reviewer-agent');
    expect(task.metadata.external_executor_agent_role).toBe('reviewer');
    expect(task.metadata.external_executor_agent_bindings).toEqual(
      expect.objectContaining({
        reviewer: 'reviewer-agent'}),
    );
    expect(task.metadata.pendingPermissionId).toBeNull();
    expect(resumeTaskExecution).toHaveBeenCalled();
  });

  it('loads persisted ExternalExecutor bindings into the task metadata by role', async () => {
    const task = asPartial<Task>({
      workspace: 'C:/repo',
      metadata: {
        external_executor_agent_role: 'reviewer'}});
    const listApprovedRequests = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          permission_id: 'perm-maker',
          resolved_value: 'maker-agent',
          metadata: { agent_role: 'maker' }},
        {
          permission_id: 'perm-reviewer',
          resolved_value: 'reviewer-agent',
          metadata: { agent_role: 'reviewer' }}]);
    const persistTask = jest.fn();
    const controller = createController({
      permissionService: asPartial({
        listApprovedRequests}),
      persistTask});

    await controller.applyPersistedPermissionPolicies(asPartial(task), 'external_executor');

    expect(task.metadata.external_executor_agent_bindings).toEqual({
      maker: 'maker-agent',
      reviewer: 'reviewer-agent'});
    expect(task.metadata.external_executor_agent_id).toBe('reviewer-agent');
    expect(task.metadata.external_executor_permission_id).toBe('perm-reviewer');
    expect(persistTask).toHaveBeenCalledWith(task);
  });

  it('approves ExternalExecutor path access for the current task only and resumes execution', async () => {
    const task = asPartial<Task>({
      task_id: 'task-external_executor-path-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      metadata: {}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-path-76543210',
            task_id: 'task-external_executor-path-1',
            executor: 'external_executor',
            kind: 'workspace_access',
            scope: 'once',
            status: 'pending',
            requested_value: 'C:/workspace',
            resolved_value: 'C:/workspace',
            metadata: {}}]),
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-path-76543210',
          task_id: 'task-external_executor-path-1',
          executor: 'external_executor',
          kind: 'workspace_access',
          scope: 'once',
          status: 'approved',
          requested_value: 'C:/workspace',
          resolved_value: 'C:/workspace',
          metadata: {}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-pat:once');

    expect(task.requires_approval).toBe(false);
    expect(task.metadata.extra_allowed_paths).toEqual(['C:/workspace']);
    expect(task.metadata.extra_allowed_path_policies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'C:/workspace',
          access_level: 'read_only'})]),
    );
    expect(task.metadata.pendingPermissionId).toBeNull();
    expect(task.approval_status).toBe('approved');
    expect(resumeTaskExecution).toHaveBeenCalledWith(ctx, task);
  });

  it('continues approval flow when permission decision audit logging fails', async () => {
    const task = asPartial<Task>({
      task_id: 'task-external_executor-audit-approve-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      metadata: {
        pendingPermissionId: 'perm-audit-approve-1'}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const logPermissionDecision = jest
      .fn()
      .mockRejectedValue(new Error('audit backend offline'));
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-audit-approve-1',
            task_id: 'task-external_executor-audit-approve-1',
            executor: 'external_executor',
            kind: 'workspace_access',
            scope: 'once',
            status: 'pending',
            requested_value: 'C:/workspace',
            resolved_value: 'C:/workspace',
            metadata: {}}]),
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-audit-approve-1',
          task_id: 'task-external_executor-audit-approve-1',
          executor: 'external_executor',
          kind: 'workspace_access',
          scope: 'once',
          status: 'approved',
          requested_value: 'C:/workspace',
          resolved_value: 'C:/workspace',
          metadata: {}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      auditLogger: {
        logPermissionDecision},
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-aud:once');

    expect(logPermissionDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        permission_id: 'perm-audit-approve-1'}),
      'approve',
      '42',
      expect.objectContaining({
        patch: expect.objectContaining({
          scope: 'once'})}),
    );
    expect(task.requires_approval).toBe(false);
    expect(task.approval_status).toBe('approved');
    expect(task.status).toBe('running');
    expect(task.metadata.pendingPermissionId).toBeNull();
    expect(resumeTaskExecution).toHaveBeenCalledWith(ctx, task);
  });

  it('approves high-risk waiting tasks with a simple slash /approve (no TOTP)', async () => {
    const task = asPartial<Task>({
      task_id: 'task-high-risk-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      risk_level: 3,
      metadata: {
        requiresHighRiskPin: true}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleApproval(ctx, 'task-high-risk-1');

    expect(task.approval_status).toBe('approved');
    expect(resumeTaskExecution).toHaveBeenCalled();
  });

  it('resolves bare /approve when only one pending task exists for the user', async () => {
    const task = asPartial<Task>({
      task_id: 'task-bare-only-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      user_id: '42',
      chat_id: '9001',
      updated_at: '2026-05-12T12:00:00.000Z',
      metadata: {}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const getTask = jest.fn((id: string) => (id === task.task_id ? task : undefined));
    const controller = createController({
      taskManager: asPartial({
        getTask,
        getRecentTasks: jest.fn().mockReturnValue([task]),
        getRecentTasksByChat: jest.fn().mockReturnValue([task]),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      chat: { id: 9001 },
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleApproval(ctx, '');

    expect(task.approval_status).toBe('approved');
    expect(resumeTaskExecution).toHaveBeenCalledWith(ctx, task);
  });

  it('resolves /approve 1 against a sorted pending list (newest first)', async () => {
    const older = {
      task_id: 'task-old-pending',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      user_id: '42',
      chat_id: '9001',
      updated_at: '2026-05-12T10:00:00.000Z',
      metadata: {}};
    const newer = {
      task_id: 'task-new-pending',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      user_id: '42',
      chat_id: '9001',
      updated_at: '2026-05-12T11:00:00.000Z',
      metadata: {}};
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const tasksById: Record<string, Record<string, unknown>> = {
      [older.task_id]: older,
      [newer.task_id]: newer};
    const controller = createController({
      taskManager: asPartial({
        getTask: jest.fn((id: string) => tasksById[id]),
        getRecentTasks: jest.fn().mockReturnValue([newer, older]),
        getRecentTasksByChat: jest.fn().mockReturnValue([newer, older]),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      chat: { id: 9001 },
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleApproval(ctx, '1');

    expect(newer.approval_status).toBe('approved');
    expect(older.approval_status).toBe('pending');
    expect(resumeTaskExecution).toHaveBeenCalledWith(ctx, newer);
  });

  it('explains bare /approve ambiguity without forcing a long task_id', async () => {
    const a = {
      task_id: 'task-a-pending',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      user_id: '42',
      chat_id: '9001',
      updated_at: '2026-05-12T10:00:00.000Z',
      metadata: {}};
    const b = {
      task_id: 'task-b-pending',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      user_id: '42',
      chat_id: '9001',
      updated_at: '2026-05-12T11:00:00.000Z',
      metadata: {}};
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      taskManager: asPartial({
        getTask: jest.fn(),
        getRecentTasks: jest.fn().mockReturnValue([b, a]),
        getRecentTasksByChat: jest.fn().mockReturnValue([b, a]),
        advanceState: jest.fn()}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      chat: { id: 9001 },
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleApproval(ctx, '');

    expect(resumeTaskExecution).not.toHaveBeenCalled();
    expect(String(ctx.reply.mock.calls[0]?.[0] || '')).toMatch(
      /Use \/approve 1|tap Approve|not a long id/i,
    );
    expect(String(ctx.reply.mock.calls[0]?.[0] || '')).not.toMatch(/Use \/approve <task_id>/i);
  });

  it('rejects slash /approve for non-admin roles (same gate as callbacks)', async () => {
    (asPartial(config)).telegramUserRoles = {
      ...originalTelegramUserRoles,
      '99': ['vice-owner']};
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue({
          task_id: 'task-deny-non-admin',
          status: 'waiting_approval',
          approval_status: 'pending',
          metadata: {}}),
        advanceState: jest.fn()}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 99 },
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleApproval(ctx, 'task-deny-non-admin');

    expect(resumeTaskExecution).not.toHaveBeenCalled();
    expect(ctx.reply).toHaveBeenCalledWith(
      expect.stringMatching(/administradores|admin/i),
    );
  });

  it('handles inline task:undo via handleUndo dependency', async () => {
    const handleUndo = jest.fn().mockResolvedValue(undefined);
    const controller = createController({ handleUndo });
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleTaskCallback(ctx, 'task:undo:task-undo-inline-1');

    expect(handleUndo).toHaveBeenCalledWith(ctx, 'task-undo-inline-1');
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Undoing task...' });
    expect(ctx.editMessageReplyMarkup).toHaveBeenCalledWith({ reply_markup: undefined });
  });

  it('reports undo unavailable when handleUndo is not wired', async () => {
    const controller = createController();
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleTaskCallback(ctx, 'task:undo:task-undo-missing-1');

    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Undo unavailable.' });
    expect(String(ctx.reply.mock.calls.map((c: unknown[]) => c?.[0]).join('\n'))).toMatch(/\/undo/);
  });

  it('approves high-risk tasks from once/session callbacks (agent permission choices)', async () => {
    const task = asPartial<Task>({
      task_id: 'task-high-risk-inline-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      risk_level: 3,
      metadata: {
        requiresHighRiskPin: true}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      chat: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleTaskCallback(ctx, 'task:once:task-high-risk-inline-1');

    expect(task.approval_status).toBe('approved');
    expect(resumeTaskExecution).toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Allow once...' });
  });

  it('accepts legacy task:approve callback as once', async () => {
    const task = asPartial<Task>({
      task_id: 'task-legacy-approve-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      risk_level: 1,
      metadata: {}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      chat: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleTaskCallback(ctx, 'task:approve:task-legacy-approve-1');
    expect(task.approval_status).toBe('approved');
    expect(resumeTaskExecution).toHaveBeenCalled();
  });

  it('blocks inline task callbacks while the host is read-only', async () => {
    const task = asPartial<Task>({
      task_id: 'task-readonly-inline-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      risk_level: 1,
      metadata: {}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      hostIdentityService: {
        getStatus: jest.fn().mockReturnValue({ authorized: false })},
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleTaskCallback(ctx, 'task:approve:task-readonly-inline-1');

    const replyText = String(ctx.reply.mock.calls.map((c: unknown[]) => c?.[0]).join('\n'));
    expect(replyText).toMatch(/Host novo detectado|read-only|somente leitura|\/hostauth trust/i);
    expect(task.approval_status).toBe('pending');
    expect(resumeTaskExecution).not.toHaveBeenCalled();
  });

  it('blocks inline task callbacks from users without explicit admin role', async () => {
    (asPartial(config)).telegramUserRoles = {
      ...config.telegramUserRoles,
      '42': ['vice-owner']};
    const task = asPartial<Task>({
      task_id: 'task-non-admin-inline-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      risk_level: 1,
      metadata: {}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleTaskCallback(ctx, 'task:approve:task-non-admin-inline-1');

    const replyText = String(ctx.reply.mock.calls.map((c: unknown[]) => c?.[0]).join('\n'));
    expect(replyText).toMatch(/Apenas administradores|Only administrators|admin/i);
    expect(task.approval_status).toBe('pending');
    expect(resumeTaskExecution).not.toHaveBeenCalled();
  });

  it('blocks inline permission callbacks from users without explicit admin role', async () => {
    (asPartial(config)).telegramUserRoles = {
      ...config.telegramUserRoles,
      '42': ['vice-owner']};
    const listRequests = jest.fn().mockResolvedValue([
      {
        permission_id: 'perm-non-admin-1',
        executor: 'codex',
        kind: 'command_access',
        scope: 'once',
        resolved_value: 'npm test',
        metadata: {}}]);
    const approveRequest = jest.fn();
    const controller = createController({
      permissionService: asPartial({
        listRequests,
        approveRequest})});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await expect(controller.handlePermissionCallback(ctx, 'perm:approve:perm-non-admin-1:once')).rejects.toThrow(
      'Only administrators',
    );

    expect(listRequests).not.toHaveBeenCalled();
    expect(approveRequest).not.toHaveBeenCalled();
  });

  it('resumes the workflow run instead of the plain task after approving a workflow stage', async () => {
    const task = asPartial<Task>({
      task_id: 'task-workflow-approval-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      metadata: {
        workflow_run_id: 'wf-ship-demo-001',
        workflow_stage_id: 'review'}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const resumeWorkflowExecution = jest.fn().mockResolvedValue(true);
    const applyStageApprovalDecision = jest.fn();
    const controller = createController({
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution,
      resumeWorkflowExecution,
      workflowRunService: {
        applyStageApprovalDecision}});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handleApproval(ctx, 'task-workflow-approval-1');

    expect(task.approval_status).toBe('approved');
    expect(applyStageApprovalDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowRunId: 'wf-ship-demo-001',
        stageId: 'review',
        taskId: 'task-workflow-approval-1',
        action: 'approve'}),
    );
    expect(resumeWorkflowExecution).toHaveBeenCalledWith(ctx, task);
    expect(resumeTaskExecution).not.toHaveBeenCalled();
  });

  it('resumes the workflow run after approving a workflow permission gate', async () => {
    const task = asPartial<Task>({
      task_id: 'task-external_executor-workflow-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      metadata: {
        workflow_run_id: 'wf-review-demo-001',
        workflow_stage_id: 'maker'}});
    const resumeTaskExecution = jest.fn().mockResolvedValue(undefined);
    const resumeWorkflowExecution = jest.fn().mockResolvedValue(true);
    const applyStageApprovalDecision = jest.fn();
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-path-76543210',
            task_id: 'task-external_executor-workflow-1',
            executor: 'external_executor',
            kind: 'workspace_access',
            scope: 'once',
            status: 'pending',
            requested_value: 'C:/workspace',
            resolved_value: 'C:/workspace',
            metadata: {}}]),
        approveRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-path-76543210',
          task_id: 'task-external_executor-workflow-1',
          executor: 'external_executor',
          kind: 'workspace_access',
          scope: 'once',
          status: 'approved',
          requested_value: 'C:/workspace',
          resolved_value: 'C:/workspace',
          metadata: {}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      resumeTaskExecution,
      resumeWorkflowExecution,
      workflowRunService: {
        applyStageApprovalDecision}});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:approve:perm-pat:once');

    expect(task.approval_status).toBe('approved');
    expect(applyStageApprovalDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowRunId: 'wf-review-demo-001',
        stageId: 'maker',
        taskId: 'task-external_executor-workflow-1',
        action: 'approve'}),
    );
    expect(resumeWorkflowExecution).toHaveBeenCalledWith(ctx, task);
    expect(resumeTaskExecution).not.toHaveBeenCalled();
  });

  it('continues rejection flow when permission decision audit logging fails', async () => {
    const task = asPartial<Task>({
      task_id: 'task-external_executor-audit-reject-1',
      status: 'waiting_approval',
      approval_status: 'pending',
      requires_approval: true,
      metadata: {
        pendingPermissionId: 'perm-audit-reject-1',
        pendingPermissionNotifiedAt: '2026-04-03T20:00:00.000Z',
        pendingPermissionNotificationError: 'callback timeout',
        workflow_run_id: 'wf-external_executor-audit-reject-1',
        workflow_stage_id: 'review'}});
    const logPermissionDecision = jest
      .fn()
      .mockRejectedValue(new Error('audit backend offline'));
    const applyStageApprovalDecision = jest.fn();
    const controller = createController({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([
          {
            permission_id: 'perm-audit-reject-1',
            task_id: 'task-external_executor-audit-reject-1',
            executor: 'external_executor',
            kind: 'workspace_access',
            scope: 'once',
            status: 'pending',
            requested_value: 'C:/workspace',
            resolved_value: 'C:/workspace',
            metadata: {}}]),
        rejectRequest: jest.fn().mockResolvedValue({
          permission_id: 'perm-audit-reject-1',
          task_id: 'task-external_executor-audit-reject-1',
          executor: 'external_executor',
          kind: 'workspace_access',
          scope: 'once',
          status: 'rejected',
          requested_value: 'C:/workspace',
          resolved_value: 'C:/workspace',
          metadata: {}})}),
      taskManager: asPartial({
        getTask: jest.fn().mockReturnValue(task),
        advanceState: jest.fn((targetTask: Task, nextStatus: Task['status']) => {
          targetTask.status = nextStatus;
        })}),
      workflowRunService: {
        applyStageApprovalDecision},
      auditLogger: {
        logPermissionDecision}});
    const ctx = asPartial<TelegramTestContext>({
      from: { id: 42 },
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined)});

    await controller.handlePermissionCallback(ctx, 'perm:reject:perm-aud');

    expect(logPermissionDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        permission_id: 'perm-audit-reject-1'}),
      'reject',
      '42',
      expect.objectContaining({
        note: expect.stringMatching(/Rejeicao inline pelo Telegram\.|Inline rejection from Telegram\./i)}),
    );
    expect(task.status).toBe('rejected');
    expect(task.requires_approval).toBe(false);
    expect(task.approval_status).toBe('rejected');
    expect(task.metadata.pendingPermissionId).toBeNull();
    expect(task.metadata.pendingPermissionNotifiedAt).toBeNull();
    expect(task.metadata.pendingPermissionNotificationError).toBeNull();
    expect(task.error_summary).toContain('Inline rejection from Telegram');
    expect(applyStageApprovalDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowRunId: 'wf-external_executor-audit-reject-1',
        stageId: 'review',
        taskId: 'task-external_executor-audit-reject-1',
        action: 'reject'}),
    );
  });
});

