import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../../../../src/shared/config/index.js';
import { CanonicalSkillLoader } from '../../../../../src/domain/ecosystem/skills/CanonicalSkillLoader.js';
import { ZavorthControlService } from '../../../../../src/application/services/ZavorthControlService.js';
import { RuntimeInstallJourneyService } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeInstallJourneyService.js';
import { RuntimeOfficialRemoteAccessService } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeOfficialRemoteAccessService.js';
import { RuntimeRemoteAccessService } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeRemoteAccessService.js';
import { WorkflowRunService } from '../../../../../src/domain/execution/application/WorkflowRunService.js';
import type { RuntimeInstallJourneyReport } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeInstallJourneyService.js';
import type { RuntimeOfficialRemoteAccessReport } from '../../../../../src/domain/channels/infrastructure/runtime-access/runtime-official-remote-access/RuntimeOfficialRemoteAccessTypes.js';
import type { RuntimeRemoteAccessReport } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeRemoteAccessService.js';

import {
  createTestLogRepo,
  fetchZavorthControlJson,
  fetchNoKeepAlive,
} from '../../../../helpers/zavorthControlWebTestUtils.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/** Parsed session snapshot payload the web approval flows assert on. */
type WebSessionSnapshotPayload = {
  snapshot: {
    tasks: unknown[];
    messages: unknown[];
    continuity?: unknown;
  };
};

/** Task double shape these approval flows read and mutate. */
type HandoffApprovalTask = {
  task_id: string;
  chat_id?: string;
  status: string;
  approval_status: string;
  updated_at: string;
  created_at: string;
  result_summary?: string | null;
  error_summary?: string | null;
  metadata: Record<string, unknown>;
  target_files: unknown[];
  artifacts: unknown[];
};



jest.setTimeout(60000);

function createInstallJourneyFixture(): RuntimeInstallJourneyReport {
  const now = new Date().toISOString();
  const readiness = {
    generatedAt: now,
    summary: 'Zavorth pronto para uso local e remoto',
    local: {
      ready: true,
      baseUrl: 'http://127.0.0.1:33333',
      appUrl: 'http://127.0.0.1:33333/zavorthControl',
      issues: [],
    },
    remote: {
      configured: true,
      ready: true,
      baseUrl: 'https://zavorth.example.com',
      appUrl: 'https://zavorth.example.com/zavorthControl',
      issues: [],
    },
    runtime: {
      supervisorRunning: true,
      workerRunning: true,
      hostAuthorized: true,
      issues: [],
    },
    nextSteps: [],
  };
  const bootstrapReport = {
    checkedAt: now,
    projectRoot: 'C:/repo',
    env: {
      envFilePresent: true,
      llmProvider: 'gemini',
      llmCredentialReady: true,
      issues: [],
    },
    dependencies: {
      installRequired: false,
      buildRequired: false,
    },
    platforms: [],
    supervisedRuntime: {
      running: true,
      installRequired: false,
      buildRequired: false,
      accessReadiness: readiness,
    },
    actions: [],
    summary: 'Bootstrap ok.',
  };

  return asPartial({
    startedAt: now,
    finishedAt: now,
    dryRun: true,
    bootstrapRepair: {
      startedAt: now,
      finishedAt: now,
      dryRun: true,
      initial: bootstrapReport,
      steps: [],
      final: bootstrapReport,
      summary: 'No safe correction available.',
    },
    startup: null,
    manifest: {
      summary: 'Zavorth pronto para uso local e remoto',
      local: {
        ready: true,
        baseUrl: 'http://127.0.0.1:33333',
        appUrl: 'http://127.0.0.1:33333/zavorthControl',
        zavorthControlUrl: 'http://127.0.0.1:33333/zavorthControl',
      },
      remote: {
        ready: true,
        requiresHttps: true,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
      },
      auth: {
        webTokenConfigured: true,
        authorizedHost: true,
      },
      commands: {
        install: 'npm run ops:install -- --trust-local --launcher --open-best',
        bootstrap: 'npm run ops:bootstrap -- --repair',
        start: 'npm run ops:start',
        access: 'npm run ops:access',
        journey: 'npm run ops:journey',
        remote: 'npm run ops:remote:official',
        trust: '/hostauth trust',
      },
      journey: [
        {
          id: 'install',
          title: 'Instalacao',
          description: 'Instale o runtime supervisionado.',
        },
      ],
      nextSteps: [],
      surfaces: [
        { id: 'control', label: 'ZavorthControl', url: 'http://127.0.0.1:33333/zavorthControl' },
        { id: 'telegram', label: 'Telegram', url: 'telegram://zavorth' },
      ],
    },
    phases: [
      {
        id: 'bootstrap',
        title: 'Plano de bootstrap',
        status: 'ready',
        summary: 'Bootstrap ok.',
        command: null,
        details: [],
      },
    ],
    summary: 'Zavorth pronto para uso local e remoto',
  });
}

function createOfficialRemoteAccessFixture(): RuntimeOfficialRemoteAccessReport {
  const now = new Date().toISOString();
  return asPartial({
    generatedAt: now,
    summary: 'Acesso remoto oficial pronto.',
    official: {
      generatedAt: now,
      summary: 'Zavorth pronto para uso local e remoto',
      tokenSource: 'env',
      journey: asPartial({}),
      manifest: asPartial({}),
      readiness: asPartial({}),
      local: {
        ready: true,
        appUrl: 'http://127.0.0.1:33333/zavorthControl',
        trust: {
          attempted: false,
          applied: true,
          statusCode: 200,
          error: null,
        },
      },
      remote: {
        configured: true,
        appUrl: 'https://zavorth.example.com/zavorthControl',
        appProbe: null,
        authProbe: null,
        issues: [],
        ready: true,
      },
      nextSteps: [],
    },
    recommendedPathId: 'official',
    recommendedPathReason: 'O caminho oficial ja esta validado.',
    paths: [
      {
        id: 'official',
        label: 'Caminho oficial do app remoto',
        status: 'ready',
        summary: 'App remoto validado.',
        command: 'npm run ops:remote:official',
        steps: [],
      },
    ],
    remote: {
      configured: true,
      baseUrl: 'https://zavorth.example.com',
      appUrl: 'https://zavorth.example.com/zavorthControl',
      shareUrl: 'https://zavorth.example.com/zavorthControl',
      ready: true,
      issues: [],
    },
    rollout: {
      activeId: 'local-cloudflare',
      recommendedId: 'local-cloudflare',
      candidates: [],
    },
    state: {
      provider: 'local-cloudflare',
      status: 'ready',
      lastAction: 'verify',
      lastActionAt: now,
      lastVerifiedAt: now,
      appUrl: 'https://zavorth.example.com/zavorthControl',
      baseUrl: 'https://zavorth.example.com',
      issues: [],
      summary: 'Acesso remoto oficial validado.',
    },
    actions: {
      canApply: true,
      canVerify: true,
      canRollback: true,
      recommendedAction: 'verify',
      recommendedProvider: 'local-cloudflare',
    },
    nextSteps: [],
  });
}

function createRemoteAccessFixture(): RuntimeRemoteAccessReport {
  const now = new Date().toISOString();
  return asPartial({
    generatedAt: now,
    summary: 'Acesso remoto oficial pronto.',
    official: asPartial({}),
    recommendedPathId: 'official',
    recommendedPathReason: 'O caminho oficial ja esta validado.',
    paths: [
      {
        id: 'official',
        label: 'Caminho oficial do app remoto',
        status: 'ready',
        summary: 'App remoto validado.',
        command: 'npm run ops:remote:official',
        steps: [],
      },
    ],
    nextSteps: [],
  });
}


describe('ZavorthControlService', () => {
  const logRepo = createTestLogRepo();
  const originalPublicBaseUrl = config.zavorthPublicBaseUrl;
  const originalWebAuthToken = config.zavorthWebAuthToken;
  const originalZavorthControlRuntimeStateFile = config.zavorthControlRuntimeStateFile;
  const originalWorkflowRunDir = config.workflowRunDir;
  const originalProvider = config.llmProvider;
  const originalGeminiModel = config.geminiModel;
  const originalGeminiProviderSettings = config.providers.gemini;
  const hadGeminiProviderSettings = Object.prototype.hasOwnProperty.call(config.providers, 'gemini');
  const originalOpenAiKey = config.openaiApiKey;
  const originalAIGatewayBaseUrl = config.AIGatewayBaseUrl;
  const tempDirs: string[] = [];

  beforeEach(() => {
    jest.spyOn(CanonicalSkillLoader.prototype, 'loadAll').mockReturnValue(asPartial([]));
    jest.spyOn(RuntimeInstallJourneyService.prototype, 'run').mockResolvedValue(createInstallJourneyFixture());
    jest.spyOn(RuntimeOfficialRemoteAccessService.prototype, 'inspect').mockResolvedValue(createOfficialRemoteAccessFixture());
    jest.spyOn(RuntimeRemoteAccessService.prototype, 'inspect').mockResolvedValue(createRemoteAccessFixture());
  });

  afterEach(() => {
    config.zavorthPublicBaseUrl = originalPublicBaseUrl;
    config.zavorthWebAuthToken = originalWebAuthToken;
    config.zavorthControlRuntimeStateFile = originalZavorthControlRuntimeStateFile;
    config.workflowRunDir = originalWorkflowRunDir;
    config.llmProvider = originalProvider;
    config.geminiModel = originalGeminiModel;
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    config.openaiApiKey = originalOpenAiKey;
    config.AIGatewayBaseUrl = originalAIGatewayBaseUrl;
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
    jest.restoreAllMocks();
  });

  it('serves the runtime handoff shell while preserving SDD workflow catalog and teams data', async () => {
    config.zavorthWebAuthToken = 'test-web-token';
    const workflowRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-sdd-workflow-'));
    tempDirs.push(workflowRoot);
    config.workflowRunDir = workflowRoot;

    const workflowRuns = new WorkflowRunService({
      storageDir: workflowRoot,
      persist: true,
      now: () => new Date('2026-04-03T11:00:00.000Z'),
    });
    const run = workflowRuns.createRun(
      'sdd',
      'Avancar o loop SDD da feature.',
      'core',
      [],
      null,
      {
        trigger: {
          feature_id: 'multisurface/shared-command-contract',
        },
      },
    );

    const tasks: Array<Record<string, unknown>> = [
      {
        task_id: 'task-sdd-123456789',
        raw_message: '/workflow sdd multisurface/shared-command-contract',
        normalized_message: '/workflow sdd multisurface/shared-command-contract',
        command_type: '/workflow',
        status: 'completed',
        risk_level: 0,
        requires_approval: false,
        approval_status: 'not_required',
        executor_used: 'codex',
        workspace: 'core',
        result_summary: 'Loop SDD pronto para a proxima iteracao.',
        error_summary: null,
        updated_at: new Date().toISOString(),
        metadata: {
          workflow_run_id: run.workflow_run_id,
          workflow_trigger_feature_id: 'multisurface/shared-command-contract',
        },
        target_files: [],
        artifacts: [],
      },
    ];

    const service = new ZavorthControlService(logRepo);
    service.attachChatRuntime({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([]),
      }),
      taskManager: asPartial({
        getRecentTasksByChat: jest.fn(() => tasks),
        getTask: jest.fn((taskId: string) => tasks.find((task) => task.task_id === taskId)),
      }),
      parser: asPartial({
        parse: jest.fn(),
      }),
      taskOrchestrationController: asPartial({
        handleTaskMessage: jest.fn(),
      }),
      permissionController: asPartial({
        resolvePermissionReference: jest.fn(),
        shortPermissionId: jest.fn(),
        handlePermissionCallback: jest.fn(),
        formatPermissionCreatedMessage: jest.fn(() => 'Permissao pendente'),
      }),
      webUserId: '1',
    });

    await service.start();
    const baseUrl = service.getUrl();
    const token = 'test-web-token';
    const appResponse = await fetchNoKeepAlive(`${baseUrl}/app`);
    const appPayload = await appResponse.json();
    const scriptResponse = await fetchNoKeepAlive(`${baseUrl}/app.js`);
    const { status: sessionStatus, payload: sessionPayload } = await fetchZavorthControlJson(
      baseUrl,
      '/api/web/session',
      { token },
    );
    const { status: catalogStatus, payload: catalogPayload } = await fetchZavorthControlJson<{
      catalog: { suggestedActions: unknown[] };
    }>(
      baseUrl,
      `/api/web/catalog?sessionId=${encodeURIComponent(sessionPayload.sessionId)}`,
      { token },
    );
    const { status: teamsStatus, payload: teamsPayload } = await fetchZavorthControlJson(
      baseUrl,
      '/api/web/teams',
      { token },
    );
    await service.stopAsync();

    expect(appResponse.status).toBe(410);
    expect(appPayload).toEqual(
      expect.objectContaining({
        ok: false,
        error: 'This web surface has been removed. Use /zavorthControl.',
        zavorthControlUrl: '/zavorthControl',
      }),
    );
    expect(scriptResponse.status).toBe(410);
    expect(sessionStatus).toBe(200);
    expect(catalogStatus).toBe(200);
    expect(catalogPayload.catalog.suggestedActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: expect.stringContaining('#workflow-sdd:'),
          payload: expect.objectContaining({
            action: 'compose_followup',
            draftMessage: '/workflow sdd multisurface/shared-command-contract',
          }),
        }),
      ]),
    );
    expect(teamsStatus).toBe(200);
    expect(teamsPayload).toEqual(
      expect.objectContaining({
        ok: true,
        teams: expect.objectContaining({
          teams: expect.arrayContaining([
            expect.objectContaining({
              id: 'sdd',
              entryCommand: '/workflow sdd <feature-id>',
            }),
          ]),
        }),
      }),
    );
  });

  it('processes live task approvals and rejections through the web app endpoints', async () => {
    config.zavorthWebAuthToken = 'test-web-token';

    const createdAt = new Date().toISOString();
    const tasks: Array<Record<string, unknown>> = [
      {
        task_id: 'web-approval-task-1',
        chat_id: '',
        raw_message: '/run echo approval one',
        normalized_message: '/run echo approval one',
        command_type: '/run',
        status: 'waiting_approval',
        risk_level: 9,
        requires_approval: true,
        approval_status: 'pending',
        executor_used: 'local',
        workspace: 'C:/repo',
        result_summary: 'Aguardando approval humano para retomar a execucao.',
        error_summary: null,
        updated_at: createdAt,
        created_at: createdAt,
        metadata: {},
        target_files: [],
        artifacts: [],
      },
      {
        task_id: 'web-approval-task-2',
        chat_id: '',
        raw_message: '/run echo approval two',
        normalized_message: '/run echo approval two',
        command_type: '/run',
        status: 'waiting_approval',
        risk_level: 7,
        requires_approval: true,
        approval_status: 'pending',
        executor_used: 'local',
        workspace: 'C:/repo',
        result_summary: 'Aguardando approval humano para retomar a execucao.',
        error_summary: null,
        updated_at: createdAt,
        created_at: createdAt,
        metadata: {},
        target_files: [],
        artifacts: [],
      },
    ];

    const permissionController = {
      resolvePermissionReference: jest.fn(),
      shortPermissionId: jest.fn(),
      handlePermissionCallback: jest.fn(),
      handleApproval: jest.fn(async (ctx: { reply: (message: string) => Promise<void> }, args: string) => {
        const taskId = String(args || '').trim().split(/\s+/)[0];
        const task = tasks.find((entry) => entry.task_id === taskId)!;
        task.status = 'completed';
        task.approval_status = 'approved';
        task.updated_at = new Date().toISOString();
        task.result_summary = 'Approval registrado e run retomada.';
        await ctx.reply('Aprovacao da tarefa registrada.');
      }),
      handleRejection: jest.fn(async (ctx: { reply: (message: string) => Promise<void> }, taskId: string) => {
        const task = tasks.find((entry) => entry.task_id === taskId)!;
        task.status = 'rejected';
        task.approval_status = 'rejected';
        task.updated_at = new Date().toISOString();
        task.error_summary = 'Approval rejeitado pelo operador.';
        await ctx.reply('Tudo certo. A tarefa foi rejeitada.');
      }),
      formatPermissionCreatedMessage: jest.fn(() => 'Permissao pendente'),
    };

    const service = new ZavorthControlService(logRepo);
    service.attachChatRuntime({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([]),
      }),
      taskManager: asPartial({
        getRecentTasksByChat: jest.fn((chatId: string) => tasks.filter((task) => task.chat_id === chatId)),
        getTask: jest.fn((taskId: string) => tasks.find((task) => task.task_id === taskId)),
      }),
      parser: asPartial({
        parse: jest.fn(),
      }),
      taskOrchestrationController: asPartial({
        handleTaskMessage: jest.fn(),
      }),
      permissionController: asPartial(permissionController),
      webUserId: '1',
    });

    await service.start();
    const baseUrl = service.getUrl();
    const token = 'test-web-token';
    const { status: sessionStatus, payload: sessionPayload } = await fetchZavorthControlJson(
      baseUrl,
      '/api/web/session',
      { token },
    );
    tasks.forEach((task) => {
      task.chat_id = `web:${sessionPayload.sessionId}`;
    });

    const { status: approveStatus, payload: approvePayload } = await fetchZavorthControlJson<WebSessionSnapshotPayload>(
      baseUrl,
      '/api/web/tasks/approve',
      {
        token,
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sessionId: sessionPayload.sessionId,
            taskId: 'web-approval-task-1',
          }),
        },
      },
    );

    const { status: rejectStatus, payload: rejectPayload } = await fetchZavorthControlJson<WebSessionSnapshotPayload>(
      baseUrl,
      '/api/web/tasks/reject',
      {
        token,
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sessionId: sessionPayload.sessionId,
            taskId: 'web-approval-task-2',
          }),
        },
      },
    );
    await service.stopAsync();

    expect(sessionStatus).toBe(200);
    expect(approveStatus).toBe(200);
    expect(rejectStatus).toBe(200);
    expect(permissionController.handleApproval).toHaveBeenCalledWith(
      expect.any(Object),
      expect.stringContaining('web-approval-task-1'),
    );
    expect(permissionController.handleRejection).toHaveBeenCalledWith(
      expect.any(Object),
      'web-approval-task-2',
    );
    expect(approvePayload.snapshot.tasks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          task_id: 'web-approval-task-1',
          status: 'completed',
          approval_status: 'approved',
        }),
      ]),
    );
    expect(approvePayload.snapshot.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'assistant',
          content: expect.stringContaining('Aprovacao da tarefa registrada'),
        }),
      ]),
    );
    expect(rejectPayload.snapshot.tasks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          task_id: 'web-approval-task-2',
          status: 'rejected',
          approval_status: 'rejected',
        }),
      ]),
    );
    expect(rejectPayload.snapshot.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'assistant',
          content: expect.stringContaining('A tarefa foi rejeitada'),
        }),
      ]),
    );
  });

  it('updates paused workflow continuity after web approval and exposes the final delivery preview', async () => {
    config.zavorthWebAuthToken = 'test-web-token';
    const workflowRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-approval-workflow-'));
    tempDirs.push(workflowRoot);
    config.workflowRunDir = workflowRoot;

    const finalArtifactPath = path.join(__dirname, `zavorthControl-final-delivery-${Date.now()}.md`);
    fs.writeFileSync(
      finalArtifactPath,
      '# Briefing final\n\nEntrega final pronta para reviewao e publicacao.\n',
      'utf8',
    );

    const workflowRuns = new WorkflowRunService({ storageDir: workflowRoot, persist: true });
    const persistedRun = workflowRuns.createRun('ship', 'Concluir briefing final', workflowRoot, [
      {
        id: 'maker',
        executor: 'codex',
        role: 'maker',
        label: 'Codex Maker',
        intro: 'Implementacao.',
        buildObjective: ({ originalObjective }) => originalObjective,
      },
      {
        id: 'reviewer',
        executor: 'external_executor',
        role: 'reviewer',
        label: 'ExternalExecutor Reviewer',
        intro: 'Revisao.',
        buildObjective: ({ originalObjective }) => originalObjective,
      },
    ]);
    workflowRuns.markStageStarted(persistedRun, 'maker', 'Concluir briefing final', null);
    workflowRuns.markStageCompleted(persistedRun, 'maker', {
      execution_id: 'exec-maker-approval',
      task_id: 'task-maker-approval',
      executor: 'codex',
      success: true,
      started_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
      actions_executed: [],
      files_read: [],
      files_written: [],
      files_deleted: [],
      commands_executed: [],
      stdout: 'Briefing consolidado.',
      stderr: null,
      diff_summary: null,
      artifacts: [],
      rollback_available: false,
      error_code: null,
      error_message: null,
      metadata: {},
    }, 'Briefing consolidado.');
    workflowRuns.markStageStarted(
      persistedRun,
      'reviewer',
      'Revisar briefing final antes da liberacao',
      'Aguardando approval humano para retomar a execucao.',
    );
    workflowRuns.markStageInterrupted(
      persistedRun,
      'reviewer',
      'approval_pending',
      'Aguardando approval humano para retomar a execucao.',
    );

    const createdAt = new Date().toISOString();
    const telegramTask = asPartial<HandoffApprovalTask>({
      task_id: 'telegram-workflow-task-1',
      chat_id: 'telegram:chat-approval-1',
      source: 'telegram',
      raw_message: 'continue o briefing final',
      normalized_message: 'continue o briefing final',
      command_type: '/workflow',
      status: 'waiting_approval',
      risk_level: 7,
      requires_approval: true,
      approval_status: 'pending',
      executor_used: 'external_executor',
      workspace: workflowRoot,
      result_summary: 'Workflow pausado aguardando sua confirmacao.',
      error_summary: null,
      updated_at: createdAt,
      created_at: createdAt,
      metadata: {
        workflow_run_id: persistedRun.workflow_run_id,
        workflow_resume_stage_id: 'reviewer',
        workflow_resume_stage_label: 'ExternalExecutor Reviewer',
        workflow_stage_id: 'reviewer',
        telegram_surface_summary: {
          titleHint: 'Briefing final',
          summary: 'Retomando briefing final aguardando sua confirmacao para seguir.',
          followupPrompt: 'Retome a conversa que veio do Telegram sobre Briefing final. Revise o briefing e siga para a liberacao final.',
          workflowLabel: 'Workflow de entrega',
          recentArtifact: 'briefing-checklist-draft.md',
          activeFocus: 'Briefing final em andamento',
          isContinuationRequest: true,
        },
        workspace_operational_memory_summary: 'Briefing final em andamento com reviewao pendente.',
        workspace_response_style: 'implementation_ready',
        workspace_workflow_recommendation: {
          workflow: 'ship',
          reason: 'The briefing is ready for review and release.',
        },
        workspace_operational_memory: {
          active_focuses: [
            {
              task_id: 'telegram-workflow-task-1',
              summary: 'Briefing final em andamento',
            },
          ],
          recent_artifacts: [
            {
              task_id: 'telegram-workflow-task-1',
              name: 'briefing-checklist-draft.md',
              kind: 'report',
              path: path.join(workflowRoot, 'briefing-checklist-draft.md'),
            },
          ],
          continuity_recommendations: [
            {
              label: 'Retomar briefing final',
              reason: 'The briefing is ready for review final and release.',
            },
          ],
        },
      },
      target_files: [],
      artifacts: [],
    });
    const webTask = asPartial<HandoffApprovalTask>({
      task_id: 'web-workflow-task-1',
      chat_id: '',
      source: 'web',
      raw_message: '/task reviewar briefing final',
      normalized_message: '/task reviewar briefing final',
      command_type: '/task',
      status: 'completed',
      risk_level: 0,
      requires_approval: false,
      approval_status: 'not_required',
      executor_used: 'local',
      workspace: workflowRoot,
      result_summary: 'Revisao anterior concluida.',
      error_summary: null,
      updated_at: createdAt,
      created_at: createdAt,
      metadata: {},
      target_files: [],
      artifacts: [],
    });
    const tasks: HandoffApprovalTask[] = [telegramTask, webTask];

    const permissionController = {
      resolvePermissionReference: jest.fn(),
      shortPermissionId: jest.fn(),
      handlePermissionCallback: jest.fn(),
      handleApproval: jest.fn(async (ctx: { reply: (message: string) => Promise<void> }, args: string) => {
        const taskId = String(args || '').trim().split(/\s+/)[0];
        const task = tasks.find((entry) => entry.task_id === taskId)!;
        task.status = 'completed';
        task.approval_status = 'approved';
        task.updated_at = new Date().toISOString();
        task.result_summary = 'Approval registrado e workflow retomado.';
        task.metadata.workflow_resume_stage_id = null;
        task.metadata.workflow_resume_stage_label = null;
        task.metadata.workflow_stage_id = null;
        task.metadata.telegram_surface_summary = {
          ...asPartial<Record<string, unknown>>(task.metadata.telegram_surface_summary),
          summary: 'Briefing final approvedado e pronto para entrega.',
          followupPrompt:
            'A entrega final briefing-final.md ja foi approvedada. Abra a ultima entrega ou siga para a publicacao final.',
          recentArtifact: 'Briefing final',
        };
        task.metadata.workspace_operational_memory = {
          ...asPartial<Record<string, unknown>>(task.metadata.workspace_operational_memory),
          recent_artifacts: [
            {
              task_id: task.task_id,
              name: 'briefing-final.md',
              kind: 'report',
              path: finalArtifactPath,
            },
          ],
          continuity_recommendations: [
            {
              label: 'Abrir entrega final',
              reason: 'The approval was recorded and the final file is ready.',
            },
          ],
        };
        task.artifacts = [
          {
            id: 'artifact-final-1',
            key: 'briefing-final',
            type: 'document',
            kind: 'report',
            name: 'briefing-final.md',
            source: 'web',
            path: finalArtifactPath,
            url: null,
            mimeType: 'text/markdown',
            summary: 'Briefing final pronto para reviewao.',
            description: null,
            previewText: null,
            sizeBytes: fs.statSync(finalArtifactPath).size,
            exists: true,
            deliveryChannel: 'document',
            createdAt: new Date().toISOString(),
          },
        ];
        workflowRuns.markStageCompleted(persistedRun, 'reviewer', {
          execution_id: 'exec-reviewer-approval',
          task_id: taskId,
          executor: 'external_executor',
          success: true,
          started_at: new Date().toISOString(),
          finished_at: new Date().toISOString(),
          actions_executed: [],
          files_read: [],
          files_written: [finalArtifactPath],
          files_deleted: [],
          commands_executed: [],
          stdout: 'Briefing final entregue.',
          stderr: null,
          diff_summary: null,
          artifacts: task.artifacts,
          rollback_available: false,
          error_code: null,
          error_message: null,
          metadata: {},
        }, 'Briefing final entregue.');
        await ctx.reply('Aprovacao da tarefa registrada.');
      }),
      handleRejection: jest.fn(),
      formatPermissionCreatedMessage: jest.fn(() => 'Permissao pendente'),
    };

    const service = new ZavorthControlService(logRepo);
    service.attachChatRuntime({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([]),
      }),
      taskManager: asPartial({
        getRecentTasks: jest.fn(() => tasks),
        getRecentTasksByChat: jest.fn((chatId: string) => tasks.filter((task) => task.chat_id === chatId)),
        getTask: jest.fn((taskId: string) => tasks.find((task) => task.task_id === taskId)),
      }),
      parser: asPartial({
        parse: jest.fn(),
      }),
      taskOrchestrationController: asPartial({
        handleTaskMessage: jest.fn(),
      }),
      permissionController: asPartial(permissionController),
      hostIdentityService: asPartial({
        getStatus: jest.fn(() => ({
          authorized: true,
          firstRun: false,
          currentFingerprint: 'host-current',
          storedFingerprint: 'host-current',
        })),
      }),
      webUserId: '1',
    });

    await service.start();
    const baseUrl = service.getUrl();
    const token = 'test-web-token';
    const { status: sessionStatus, payload: sessionPayload } = await fetchZavorthControlJson(
      baseUrl,
      '/api/web/session',
      { token },
    );
    telegramTask.chat_id = `web:${sessionPayload.sessionId}`;
    webTask.chat_id = `web:${sessionPayload.sessionId}`;

    const { status: beforeStatus, payload: beforePayload } = await fetchZavorthControlJson<WebSessionSnapshotPayload>(
      baseUrl,
      `/api/web/state?sessionId=${encodeURIComponent(sessionPayload.sessionId)}`,
      { token },
    );
    const { status: approveStatus, payload: approvePayload } = await fetchZavorthControlJson<WebSessionSnapshotPayload>(
      baseUrl,
      '/api/web/tasks/approve',
      {
        token,
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sessionId: sessionPayload.sessionId,
            taskId: telegramTask.task_id,
          }),
        },
      },
    );
    const { status: afterStatus, payload: afterPayload } = await fetchZavorthControlJson<WebSessionSnapshotPayload>(
      baseUrl,
      `/api/web/state?sessionId=${encodeURIComponent(sessionPayload.sessionId)}`,
      { token },
    );
    const { status: previewStatus, payload: previewPayload } = await fetchZavorthControlJson(
      baseUrl,
      `/api/web/file-preview?path=${encodeURIComponent(finalArtifactPath)}`,
      { token },
    );
    if (fs.existsSync(finalArtifactPath)) {
      fs.unlinkSync(finalArtifactPath);
    }
    await service.stopAsync();

    expect(sessionStatus).toBe(200);
    if (beforeStatus !== 200) console.log("State Error:", beforePayload);
    expect(beforeStatus).toBe(200);
    expect(approveStatus).toBe(200);
    expect(afterStatus).toBe(200);
    expect(previewStatus).toBe(200);
    expect(beforePayload.snapshot.continuity).toEqual(
      expect.objectContaining({
        latestTelegramTask: expect.objectContaining({
          taskId: telegramTask.task_id,
          status: 'waiting_approval',
        }),
        workspaceContext: expect.objectContaining({
          titleHint: 'Briefing final',
          workflowRun: expect.objectContaining({
            workflow: 'ship',
            status: 'approval_pending',
            resumeStage: expect.objectContaining({
              id: 'reviewer',
              status: 'approval_pending',
            }),
          }),
          nextActions: expect.arrayContaining([
            expect.objectContaining({
              kind: 'approve_task',
              taskId: telegramTask.task_id,
            }),
            expect.objectContaining({
              kind: 'resume_workflow',
              workflowRunId: persistedRun.workflow_run_id,
            }),
          ]),
        }),
      }),
    );
    expect(permissionController.handleApproval).toHaveBeenCalledWith(
      expect.any(Object),
      expect.stringContaining(telegramTask.task_id),
    );
    expect(approvePayload.snapshot.tasks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          task_id: telegramTask.task_id,
          approval_status: 'approved',
          status: 'completed',
          artifacts: expect.arrayContaining([
            expect.objectContaining({
              name: 'briefing-final.md',
            }),
          ]),
        }),
      ]),
    );
    expect(afterPayload.snapshot.continuity).toEqual(
      expect.objectContaining({
        latestTelegramTask: expect.objectContaining({
          taskId: telegramTask.task_id,
          status: 'completed',
        }),
        workspaceContext: expect.objectContaining({
          titleHint: 'Briefing final',
          recentArtifact: expect.objectContaining({
            name: 'Briefing final',
            path: finalArtifactPath,
          }),
          workflowRun: expect.objectContaining({
            workflow: 'ship',
            status: 'completed',
            resumeStage: null,
          }),
          nextActions: expect.arrayContaining([
            expect.objectContaining({
              kind: 'open_latest_delivery',
            }),
          ]),
        }),
        suggestedAction: expect.objectContaining({
          prompt: expect.stringContaining('briefing-final.md'),
        }),
      }),
    );
    expect(afterPayload.snapshot.workflowRuns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          workflow_run_id: persistedRun.workflow_run_id,
          status: 'completed',
          artifacts: expect.arrayContaining([
            expect.objectContaining({
              name: 'briefing-final.md',
            }),
          ]),
        }),
      ]),
    );
    expect(previewPayload.preview).toEqual(
      expect.objectContaining({
        path: finalArtifactPath,
        content: expect.stringContaining('Briefing final'),
      }),
    );
  }, 180000);

});
