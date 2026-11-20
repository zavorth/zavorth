import { TelegramOpsController } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramOpsController';
import { config } from '../../../../../../../src/shared/config/index.js';

import {
  InMemoryCentralApprovalPort,
  InMemorySessionModeStore,
  ModeAuthority,
  ModeCommandAdapter,
  ModeApprovalGateway,
  ModeDivergenceLog,
  ModeAuthoringService,
  ModeEventBus,
  ModePolicyComposer,
  ModeRegistry,
  ModeResolver,
  ModeSwitchService,
  SecurityTier,
  legacyTierNameToTier,
  type TierSink,
} from '../../../../../../../src/domain/modes/index.js';
import { SecurityTierGuard } from '../../../../../../../src/domain/security/SecurityTierGuard.js';

// The mounted mode world shared by every controller construction (§14.5).
const modeRegistry = new ModeRegistry();
const modeBus = new ModeEventBus();
const modeAuthoring = new ModeAuthoringService({
  llm: {
    async draftFromRequest() {
      throw new Error('authoring LLM not bound in this unit test');
    },
  },
  registry: modeRegistry,
  bus: modeBus,
  central: new InMemoryCentralApprovalPort(),
});
modeRegistry.register(
  {
    schemaVersion: '1.0',
    id: 'core/plan',
    name: 'Plan',
    description: 'Read-only planning mode.',
    source: 'core',
    version: 1,
    status: 'active',
    mission: { summary: 'Plan only.', systemPrompt: 'Plan. Never edit.' },
    workflow: { kind: 'plan', planFirst: true },
    capabilities: { allow: ['read_files', 'search_files'], deny: ['write_files', 'execute_commands'] },
    security: { requestedTier: 'read-only', ceiling: 'read-only', network: false, approval: 'ask' },
    handoff: { allowedTargets: [], auto: false, requiresApproval: true },
  },
  { allowCoreRegistration: true },
);

interface MockAuditLogger {
  getRecentEvents: jest.Mock;
  logEvent: jest.Mock;
}

interface MockExecutionGateway {
  getTierState: jest.Mock;
  getActiveGuard: jest.Mock;
}

interface MockZavorthBridgePreferenceStore {
  getPreferredModel: jest.Mock;
}

interface MockDashboardService {
  start: jest.Mock;
  getUrl: jest.Mock;
  getPublicBaseUrl: jest.Mock;
}

interface MockDailyReportService {
  getStatus: jest.Mock;
  enable: jest.Mock;
  disable: jest.Mock;
  sendNow: jest.Mock;
}

interface MockOperatorModeService {
  isEnabled: jest.Mock;
  getStatus: jest.Mock;
  enable: jest.Mock;
  disable: jest.Mock;
}

interface MockRuntimeDiagnostics {
  writeSnapshot: jest.Mock;
}

interface MockWslControl {
  status: jest.Mock;
}

interface MockSupervisedRuntimeService {
  summarizeRecentChanges: jest.Mock;
  requestReload: jest.Mock;
}

interface MockAutoRepairService {
  summarizeLastRun: jest.Mock;
  run: jest.Mock;
}

interface MockIntegrationHubService {
  renderCatalogReport: jest.Mock;
  renderManifestReport: jest.Mock;
  renderConnectReport: jest.Mock;
}

interface MockProductObservabilityService {
  buildSnapshot: jest.Mock;
}

interface MockCapabilityLifecycleService {
  buildSnapshot: jest.Mock;
}

interface MockRuntimeAccessManifestService {
  buildManifest: jest.Mock;
}

interface MockRuntimeBootstrapService {
  inspectLive: jest.Mock;
}

interface MockRuntimeOfficialRemoteAccessService {
  inspect: jest.Mock;
  runAction: jest.Mock;
}

interface MockControllerDeps {
  auditLogger?: MockAuditLogger;
  executionGateway?: MockExecutionGateway;
  zavorthBridgePreferenceStore?: MockZavorthBridgePreferenceStore;
  dashboardService?: MockDashboardService;
  dailyReportService?: MockDailyReportService;
  operatorModeService?: MockOperatorModeService;
  runtimeDiagnostics?: MockRuntimeDiagnostics;
  wslControl?: MockWslControl;
  supervisedRuntimeService?: MockSupervisedRuntimeService;
  autoRepairService?: MockAutoRepairService;
  integrationHubService?: MockIntegrationHubService;
  productObservabilityService?: MockProductObservabilityService;
  capabilityLifecycleService?: MockCapabilityLifecycleService;
  runtimeAccessManifestService?: MockRuntimeAccessManifestService;
  runtimeBootstrapService?: MockRuntimeBootstrapService;
  runtimeOfficialRemoteAccessService?: MockRuntimeOfficialRemoteAccessService;
}

jest.setTimeout(15000);

describe('TelegramOpsController', () => {
  function createController(overrides: MockControllerDeps & { legacyMode?: string } = {}) {
    // The mode system is REQUIRED by the controller now (§14.5): compose the
    // real mounted world against this test's own tier holder, so the sink and
    // the mock stay the same instance. The override keeps speaking the frozen
    // legacy vocabulary (READ_ONLY, WORKSPACE, BUILD, PRIVILEGED).
    const startingTier =
      legacyTierNameToTier(overrides.legacyMode ?? 'WORKSPACE') ?? SecurityTier.Workspace;
    let currentTier = startingTier;
    const tierSet = jest.fn((tier: SecurityTier) => {
      currentTier = tier;
    });
    const tierState = {
      get: () => currentTier,
      set: tierSet,
    };
    const tierGuard = new SecurityTierGuard(() => currentTier);
    const modeDivergenceLog = new ModeDivergenceLog();
    const modeTierSink: TierSink = {
      getTier: () => tierState.get(),
      setTier: (tier) => tierState.set(tier),
    };
    const modeCentral = new InMemoryCentralApprovalPort();
    const modeApprovalGateway = new ModeApprovalGateway(modeCentral, {
      decide: (requestId, decision) => modeSwitchService.decide(requestId, decision),
    });
    const modeSwitchService = new ModeSwitchService({
      resolver: new ModeResolver(modeRegistry),
      composer: new ModePolicyComposer(),
      bus: modeBus,
      store: new InMemorySessionModeStore(),
      policies: new ModeAuthority(modeTierSink, modeDivergenceLog),
      approvalSubmitter: modeApprovalGateway.submitter,
    });
    modeApprovalGateway.attach();
    const modeCommands = new ModeCommandAdapter({
      registry: modeRegistry,
      switchService: modeSwitchService,
      authority: new ModeAuthority(modeTierSink, modeDivergenceLog),
      central: modeCentral,
      authoring: modeAuthoring,
      gateway: modeApprovalGateway,
    });
    modeCommands.attachAuthorityApprovals();
    return new TelegramOpsController(
      undefined,
      {
        getRecentEvents: jest.fn().mockResolvedValue([]),
        logEvent: jest.fn().mockResolvedValue(undefined),
        ...overrides.auditLogger,
      },
      {
        getTierState: jest.fn().mockReturnValue(tierState),
        getActiveGuard: jest.fn().mockReturnValue(tierGuard),
        ...overrides.executionGateway,
      },
      {
        getPreferredModel: jest.fn().mockResolvedValue(null),
        ...overrides.zavorthBridgePreferenceStore,
      },
      {
        start: jest.fn().mockResolvedValue('http://127.0.0.1:3030'),
        getUrl: jest.fn().mockReturnValue('http://127.0.0.1:3030'),
        getPublicBaseUrl: jest.fn().mockReturnValue(null),
        ...overrides.dashboardService,
      },
      {
        getStatus: jest.fn().mockReturnValue({
          enabled: true,
          lastSentAt: '2026-03-28T09:00:00.000Z',
          updatedAt: '2026-03-28T08:00:00.000Z',
          updatedBy: '42',
          note: 'Activated via Telegram.',
          nextPlannedAt: '2026-03-29T09:00:00.000Z',
        }),
        enable: jest.fn().mockReturnValue({
          enabled: true,
          lastSentAt: null,
          updatedAt: '2026-03-28T10:00:00.000Z',
          updatedBy: '42',
          note: 'Activated via Telegram.',
          nextPlannedAt: '2026-03-29T09:00:00.000Z',
        }),
        disable: jest.fn().mockReturnValue({
          enabled: false,
          lastSentAt: '2026-03-28T09:00:00.000Z',
          updatedAt: '2026-03-28T11:00:00.000Z',
          updatedBy: '42',
          note: 'Deactivated via Telegram.',
          nextPlannedAt: '2026-03-29T09:00:00.000Z',
        }),
        sendNow: jest.fn().mockResolvedValue({
          sent: true,
          message: 'Relatorio diario enviado agora.',
        }),
        ...overrides.dailyReportService,
      },
      {
        isEnabled: jest.fn().mockReturnValue(false),
        getStatus: jest.fn().mockReturnValue({
          enabled: false,
          updatedAt: null,
          updatedBy: null,
          note: null,
        }),
        enable: jest.fn().mockReturnValue({
          enabled: true,
          updatedAt: '2026-03-28T10:00:00.000Z',
          updatedBy: '42',
          note: 'Activated via Telegram.',
        }),
        disable: jest.fn().mockReturnValue({
          enabled: false,
          updatedAt: '2026-03-28T11:00:00.000Z',
          updatedBy: '42',
          note: 'Deactivated via Telegram.',
        }),
        ...overrides.operatorModeService,
      },
      {
        writeSnapshot: jest.fn().mockReturnValue({
          process: {
            uptimeSeconds: 600,
            rssMb: 256,
            heapMb: 96,
            platform: 'win32',
            cpuArch: 'x64',
          },
          runtime: {
            hostSupervisor: { pid: 111, alive: true },
            telegramWorker: { pid: 222, alive: true },
          },
          tasks: {
            activeCount: 2,
            byStatus: { running: 1, waiting_approval: 1 },
            recentFailures: [],
          },
        }),
        ...overrides.runtimeDiagnostics,
      },
      {
        status: jest.fn().mockResolvedValue({
          ok: true,
          action: 'status',
          message: 'WSL operacional.',
          distros: [],
          warnings: [],
        }),
        ...overrides.wslControl,
      },
      {
        summarizeRecentChanges: jest.fn().mockReturnValue('Mudancas e estado do Zavorth\n\nBuild: em dia.'),
        requestReload: jest.fn().mockResolvedValue({
          accepted: true,
          requestId: 'reload-123',
          summary: 'O host supervisor aceitou o handoff do reload.',
        }),
        ...overrides.supervisedRuntimeService,
      },
      {
        summarizeLastRun: jest.fn().mockReturnValue('Autoreparo do Zavorth\n\nStatus: noop.'),
        run: jest.fn().mockResolvedValue({
          success: true,
          status: 'reloaded',
          summary: 'Autoreparo do Zavorth\n\nStatus final: reloaded.',
          report: {},
        }),
        ...overrides.autoRepairService,
      },
      {
        renderCatalogReport: jest.fn().mockReturnValue('Zavorth Integration Hub\n\nConectores em destaque:'),
        renderManifestReport: jest.fn().mockReturnValue('Integracao selecionada'),
        renderConnectReport: jest.fn().mockReturnValue('Conexao preparada:\n\ncustomizado em Docker'),
        ...overrides.integrationHubService,
      },
      {
        buildSnapshot: jest.fn().mockResolvedValue({
          generatedAt: '2026-04-02T10:10:00.000Z',
          windowHours: 168,
          totals: {
            tasks: 0,
            completed: 0,
            failed: 0,
            waitingApproval: 0,
            workflowRuns: 0,
            resumableWorkflowRuns: 0,
            artifacts: 0,
            approvals: 0,
          },
          routes: {
            strategies: [],
            taskKinds: [],
            taskSubtypes: [],
          },
          surfaces: {
            sources: [],
          },
          workflows: {
            active: 0,
            resumable: 0,
            completed: 0,
            failed: 0,
            recent: [],
          },
          executors: {
            top: [],
            friction: [],
          },
          approvals: {
            pending: 0,
            approved: 0,
            rejected: 0,
            highRisk: 0,
            permissionPending: 0,
            permissionRejected: 0,
          },
          artifacts: {
            topKinds: [],
            recent: [],
          },
          learning: {
            routes: {
              topSuccessful: [],
              highestFriction: [],
            },
            approvedPolicies: [],
            workflowResumeStages: [],
          },
          insights: [],
        }),
        ...overrides.productObservabilityService,
      },
      {
        buildSnapshot: jest.fn().mockReturnValue({
          profile: 'ops',
          productMode: 'operator',
          policy: 'opt-in',
          commands: {
            profile: '/profile <core|ops|full>',
            mode: '/mode <chat|assistant|builder|operator>',
            capabilities: '/capabilities [id]',
            enable: '/enable <capability> [once|session|host]',
            disable: '/disable <capability>',
          },
          summary: {
            total: 2,
            builtinCapabilities: 12,
            registeredCommands: 9,
            active: 1,
            dormant: 1,
            requiringApproval: 1,
          },
          capabilities: [
            {
              capabilityId: 'core-runtime',
              label: 'Core runtime',
              state: 'active',
              activationMode: 'builtin',
              approvalRequired: false,
              enabledByProfile: true,
              enabledByUser: false,
              approvalScope: null,
              idleTtlMs: null,
              fallbackBehavior: 'always available with the runtime.',
              estimatedFootprint: { ramIdleMb: 128, diskMb: 0, processCount: 0 },
              lastUpdatedAt: null,
            },
            {
              capabilityId: 'skill-plane',
              label: 'Skill plane',
              state: 'dormant',
              activationMode: 'lazy',
              approvalRequired: true,
              enabledByProfile: false,
              enabledByUser: true,
              approvalScope: 'session',
              idleTtlMs: 1800000,
              fallbackBehavior: 'stays dormant until approved.',
              estimatedFootprint: { ramIdleMb: 256, diskMb: 512, processCount: 1 },
              lastUpdatedAt: '2026-04-05T10:00:00.000Z',
              notes: 'enabled by operator through /enable skill-plane session.',
            },
          ],
        }),
        ...overrides.capabilityLifecycleService,
      },
      {
        buildManifest: jest.fn().mockResolvedValue({
          generatedAt: '2026-04-05T10:00:00.000Z',
          summary: 'Zavorth pronto para uso local e remoto.',
          local: {
            ready: true,
            baseUrl: 'http://127.0.0.1:33333',
            appUrl: 'http://127.0.0.1:33333/app',
            dashboardUrl: 'http://127.0.0.1:33333/',
            apiBaseUrl: 'http://127.0.0.1:33333/api/web',
          },
          remote: {
            ready: false,
            baseUrl: null,
            appUrl: null,
            requiresHttps: false,
          },
          auth: {
            required: true,
            source: 'env',
            tokenFile: 'C:/tmp/web-token.txt',
            authorizedHost: true,
          },
          commands: {
            install: 'npm run ops:install',
            bootstrap: 'npm run ops:bootstrap -- --repair',
            start: 'npm run ops:up',
            access: 'npm run ops:access',
            remote: 'npm run ops:remote',
            manifest: 'npm run ops:manifest',
            trust: '/hostauth trust',
          },
          journey: [],
          surfaces: [],
          guides: {
            local: ['Use http://127.0.0.1:33333/app.'],
            remote: ['Defina ZAVORTH_PUBLIC_BASE_URL.'],
          },
          warnings: [],
          nextSteps: [],
        }),
        ...overrides.runtimeAccessManifestService,
      },
      {
        inspectLive: jest.fn().mockResolvedValue({
          checkedAt: '2026-04-05T10:00:00.000Z',
          projectRoot: 'C:/workspace/zavorth',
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
            installRequired: false,
            buildRequired: false,
            accessReadiness: {
              local: { ready: true },
              remote: { ready: false },
              nextSteps: [],
            },
          },
          actions: [
            {
              id: 'configure-public-base-url',
              title: 'Configure public URL',
              command: 'definir ZAVORTH_PUBLIC_BASE_URL',
              reason: 'Falta URL publica.',
              blocking: false,
            },
          ],
          summary: 'Bootstrap basico fechado: Zavorth pronto para uso local.',
        }),
        ...overrides.runtimeBootstrapService,
      },
      {
        inspect: jest.fn().mockResolvedValue({
          summary: 'Acesso remoto oficial do Zavorth',
          remote: {
            ready: false,
            baseUrl: null,
            appUrl: null,
            issues: ['Defina uma URL publica.'],
          },
          rollout: {
            activeId: null,
            candidates: [],
          },
          actions: {
            recommendedProvider: null,
            recommendedAction: 'configure-public-base-url',
          },
          nextSteps: ['npm run ops:manifest'],
        }),
        runAction: jest.fn().mockResolvedValue({
          summary: 'Acesso remoto oficial do Zavorth',
          remote: {
            ready: false,
            baseUrl: null,
            appUrl: null,
            issues: [],
          },
          rollout: {
            activeId: null,
            candidates: [],
          },
          actions: {
            recommendedProvider: null,
            recommendedAction: null,
          },
          nextSteps: [],
        }),
        ...overrides.runtimeOfficialRemoteAccessService,
      },
      modeCommands,
      modeAuthoring,
    );
  }

  it('includes task/runtime diagnostics in the status reply', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController({
      runtimeDiagnostics: {
        writeSnapshot: jest.fn().mockReturnValue({
          process: {
            uptimeSeconds: 3660,
            rssMb: 320,
            heapMb: 110,
            platform: 'win32',
            cpuArch: 'x64',
          },
          runtime: {
            hostSupervisor: { pid: 9001, alive: true },
            telegramWorker: { pid: 9002, alive: true },
          },
          tasks: {
            activeCount: 3,
            byStatus: { running: 2, waiting_approval: 1 },
            recentFailures: [
              {
                taskId: 'abcdef123456',
                executor: 'external_executor',
                commandType: 'external_executor',
                errorSummary: 'gateway timeout',
              },
            ],
          },
        }),
      },
    });

    await controller.handleStatus(ctx as unknown as Parameters<typeof controller.handleStatus>[0]);

    const [statusText, statusOptions] = ctx.reply.mock.calls[0];
    expect(statusText).toContain('Zavorth overview');
    expect(statusText).toContain('Active processes: host 9001 | worker 9002.');
    expect(statusText).toContain('Tasks in progress: 3 (running 2 | awaiting approval 1).');
    expect(statusText).toContain('Skill plane');
    expect(statusText).toContain('Last alert: external_executor | task abcdef12.');
    expect(statusText).toContain('Reason: gateway timeout');
    expect(JSON.stringify(statusOptions.reply_markup.inline_keyboard)).toContain('/zavorthControl');
  });

  it('adds product observability highlights to the status reply', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController({
      productObservabilityService: {
        buildSnapshot: jest.fn().mockResolvedValue({
          generatedAt: '2026-04-02T10:10:00.000Z',
          windowHours: 168,
          totals: {
            tasks: 3,
            completed: 2,
            failed: 1,
            waitingApproval: 1,
            workflowRuns: 1,
            resumableWorkflowRuns: 1,
            artifacts: 1,
            approvals: 2},
          routes: {
            strategies: [],
            taskKinds: [],
            taskSubtypes: []},
          surfaces: {
            sources: [
              { label: 'telegram', count: 3, last_seen_at: '2026-04-02T10:05:00.000Z' }]},
          workflows: {
            active: 0,
            resumable: 1,
            completed: 0,
            failed: 0,
            recent: [
              {
                workflow_run_id: 'wf-1',
                workflow: 'ship',
                status: 'approval_pending',
                completed_stages: 1,
                total_stages: 2,
                resume_stage_label: 'ExternalExecutor review',
                primary_artifact_name: 'briefing-final.md',
                updated_at: '2026-04-02T10:05:00.000Z'}]},
          executors: {
            top: [
              {
                executor: 'codex',
                total: 2,
                completed: 2,
                failed: 0,
                waiting_approval: 0,
                approval_friction: 0,
                success_rate: 1,
                last_seen_at: '2026-04-02T10:05:00.000Z'}],
            friction: []},
          approvals: {
            pending: 1,
            approved: 1,
            rejected: 1,
            highRisk: 0,
            permissionPending: 1,
            permissionRejected: 1},
          artifacts: {
            topKinds: [],
            recent: []},
          learning: {
            routes: {
              topSuccessful: [
                {
                  executor: 'codex',
                  source: 'workflow_memory',
                  strategy: 'review',
                  workflow: 'ship',
                  kind: 'research',
                  subtype: 'competitive_analysis',
                  total: 2,
                  completed: 2,
                  failed: 0,
                  waitingApproval: 0,
                  waitingPermission: 0,
                  artifactful: 1,
                  success_rate: 1,
                  friction_rate: 0,
                  last_seen_at: '2026-04-02T10:05:00.000Z',
                  rationale: '2/2 concluido(s).'}],
              highestFriction: [
                {
                  executor: 'external_executor',
                  source: 'workflow_memory',
                  strategy: 'ship',
                  workflow: 'ship',
                  kind: 'automation',
                  subtype: 'delivery',
                  total: 2,
                  completed: 0,
                  failed: 1,
                  waitingApproval: 1,
                  waitingPermission: 0,
                  artifactful: 0,
                  success_rate: 0,
                  friction_rate: 1,
                  last_seen_at: '2026-04-02T10:05:00.000Z',
                  rationale: '1 falha, 1 aguardando aprovacao.'}]},
            approvedPolicies: [
              {
                executor: 'external_executor',
                kind: 'workspace_access',
                scope: 'once',
                count: 1,
                last_seen_at: '2026-04-02T10:05:00.000Z'}],
            workflowResumeStages: [
              {
                workflow: 'ship',
                stage_label: 'ExternalExecutor review',
                approval_pending: 1,
                blocked: 0,
                failed: 0,
                last_seen_at: '2026-04-02T10:05:00.000Z'}]},
          insights: ['Workflow com retomada pronta no ship.']})}});

    await controller.handleStatus(ctx);

    const productText = ctx.reply.mock.calls[0][0];
    expect(productText).toMatch(/Produto|Product/);
    expect(productText).toContain('Observed window: 3 request(s) | 1 workflow(s) | 1 delivery item(s).');
    expect(productText).toContain('Primary insight: Workflow com retomada pronta no ship.');
    expect(productText).toContain('Most active surface: telegram (3 request(s)).');
    expect(productText).toContain('Best recent route: codex in research/competitive_analysis (2/2 completed).');
    expect(productText).toContain('Workflow to resume: ship');
    expect(productText).toContain('ExternalExecutor review');
    expect(productText).toContain('Featured executor: codex (100% success).');
    expect(productText).toContain('Highest recent friction: external_executor in automation/delivery (1 failure(s), 1 awaiting approval).');
    expect(productText).toContain('Most reused policy: external_executor/workspace_access (1 authorization(s)).');
  });

  it('renders the capability summary reply', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController();

    await controller.handleCapabilities(ctx as Parameters<typeof controller.handleCapabilities>[0]);

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Zavorth Capabilities');
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('On-demand capabilities:');
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('skill-plane');
  });

  it('renders the integration catalog', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController();

    await controller.handleIntegrations(ctx as Parameters<typeof controller.handleIntegrations>[0], '');

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Zavorth Integration Hub');
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Conectores em destaque:');
  });

  it('starts a safe connection draft', async () => {
    const ctx = {
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { from: { id: number }; reply: jest.Mock };

    const controller = createController();

    await controller.handleConnect(ctx as Parameters<typeof controller.handleConnect>[0], 'zerocloud docker');

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Conexao preparada:');
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('customizado em Docker');
  });

  it('returns the dashboard URL through the chat context', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController();

    await controller.handleDashboard(ctx as Parameters<typeof controller.handleDashboard>[0]);

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('http://127.0.0.1:3030');
      expect(ctx.reply.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ parse_mode: 'Markdown' }));
  });

  it('renders the access manifest through the chat context', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController();

    await controller.handleAccess(ctx as Parameters<typeof controller.handleAccess>[0], 'remote');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Acesso remoto oficial do Zavorth'));
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('npm run ops:manifest');
  });

  it('renders the bootstrap summary through the chat context', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController();

    await controller.handleBootstrap(ctx);

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Zavorth Operational Bootstrap');
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Configure public URL');
  });

  it('includes the configured public dashboard url when available', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController({
      dashboardService: {
        getPublicBaseUrl: jest.fn().mockReturnValue('https://dashboard.example.com'),
      },
    });

    await controller.handleDashboard(ctx as unknown as Parameters<typeof controller.handleDashboard>[0]);

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('https://dashboard.example.com');
      expect(ctx.reply.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ parse_mode: 'Markdown' }));
  });

  it('shows WSL status details when no explicit action is provided', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };

    const controller = createController({
      wslControl: {
        status: jest.fn().mockResolvedValue({
          ok: true,
          action: 'status',
          message: 'WSL operacional.',
          distros: [{ name: 'Ubuntu-24.04', version: 2, state: 'Running', isDefault: true }],
          warnings: [],
        }),
      },
    });

    await controller.handleWslCommand(ctx as unknown as Parameters<typeof controller.handleWslCommand>[0], '');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Ubuntu-24.04'));
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Use /wsl on to start');
  });

  it('reports and toggles operator mode', async () => {
    const ctx = {
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { from: { id: number }; reply: jest.Mock };
    const enable = jest.fn().mockReturnValue({
      enabled: true,
      updatedAt: '2026-03-28T10:00:00.000Z',
      updatedBy: '42',
      note: 'Enabled through Telegram.',
    });
    const controller = createController({
      operatorModeService: {
        isEnabled: jest.fn().mockReturnValue(true),
        getStatus: jest.fn().mockReturnValue({
          enabled: true,
          updatedAt: '2026-03-28T10:00:00.000Z',
          updatedBy: '42',
          note: 'Activated via Telegram.',
        }),
        enable,
      },
    });

    await controller.handleOperatorMode(ctx as unknown as Parameters<typeof controller.handleOperatorMode>[0], '');
    await controller.handleOperatorMode(ctx as unknown as Parameters<typeof controller.handleOperatorMode>[0], 'on');

    expect(String(ctx.reply.mock.calls[0]?.[0] ?? '')).toContain('Operator mode is active.');
    expect(enable).toHaveBeenCalledWith('42', 'Activated via Telegram.');
    expect(String(ctx.reply.mock.calls[1]?.[0] ?? '')).toContain('Operator mode activated.');
  });


  it('reports and sends the daily report on demand', async () => {
    const ctx = {
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { from: { id: number }; reply: jest.Mock };
    const sendNow = jest.fn().mockResolvedValue({
      sent: true,
      message: 'Daily report sent now.',
    });
    const controller = createController({
      dailyReportService: {
        getStatus: jest.fn().mockReturnValue({
          enabled: true,
          lastSentAt: '2026-03-28T09:00:00.000Z',
          updatedAt: '2026-03-28T08:00:00.000Z',
          updatedBy: '42',
          note: 'Activated via Telegram.',
          nextPlannedAt: '2026-03-29T09:00:00.000Z',
        }),
        sendNow,
      },
    });

    await controller.handleDailyReport(ctx as unknown as Parameters<typeof controller.handleDailyReport>[0], '');
    await controller.handleDailyReport(ctx as unknown as Parameters<typeof controller.handleDailyReport>[0], 'now');

    expect(String(ctx.reply.mock.calls[0]?.[0] ?? '')).toContain('Daily report is active.');
    expect(sendNow).toHaveBeenCalledWith('42');
    expect(ctx.reply).toHaveBeenNthCalledWith(2, 'Daily report sent now.');
  });

  it('reports the current primary and ZavorthBridge models', async () => {
    const originalLlmProvider = config.llmProvider;
    config.llmProvider = 'gemini';
    try {
      const ctx = {
        reply: jest.fn().mockResolvedValue(undefined),
      } as { reply: jest.Mock };
      const controller = createController({
        zavorthBridgePreferenceStore: {
          getPreferredModel: jest.fn().mockResolvedValue('gemini-2.5-pro'),
        },
      });

      await controller.handleModels(ctx as unknown as Parameters<typeof controller.handleModels>[0]);

      const modelText = ctx.reply.mock.calls[0][0];
      expect(modelText).toContain('Current conversational model');
      expect(modelText).toContain('Preferred ZavorthBridge model');
      expect(modelText).toContain('gemini-2.5-pro');
    } finally {
      config.llmProvider = originalLlmProvider;
    }
  });

  it('confirms WSL start with the verified distro status', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };
    const start = jest.fn().mockResolvedValue({
      ok: true,
      action: 'start',
      message: 'WSL iniciado e confirmado para a distro Ubuntu-24.04.',
      warnings: ['Sem marcador extra'],
      distros: [
        { name: 'Ubuntu-24.04', version: 2, state: 'Running', isDefault: true },
      ],
    });
    const controller = createController({
      wslControl: {
        start,
      },
    });

    await controller.handleWslCommand(ctx as unknown as Parameters<typeof controller.handleWslCommand>[0], 'on Ubuntu-24.04');

    expect(start).toHaveBeenCalledWith('Ubuntu-24.04');
    expect(String(ctx.reply.mock.calls[1]?.[0] ?? '')).toContain('Ubuntu-24.04');
    expect(String(ctx.reply.mock.calls[1]?.[0] ?? '')).toContain('Warnings: Sem marcador extra');
  });

  it('summarizes the latest local changes on demand', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };
    const summarizeRecentChanges = jest.fn().mockReturnValue('Mudancas e estado do Zavorth\n\nBuild: em dia.');
    const controller = createController({
      supervisedRuntimeService: {
        summarizeRecentChanges,
      },
    });

    await controller.handleChanges(ctx as unknown as Parameters<typeof controller.handleChanges>[0]);

    expect(summarizeRecentChanges).toHaveBeenCalled();
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Mudancas e estado do Zavorth');
  });

  it('requests a supervised reload and passes the chat as notification target', async () => {
    const ctx = {
      chat: { id: 987654321 },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { chat: { id: number }; from: { id: number }; reply: jest.Mock };
    const requestReload = jest.fn().mockResolvedValue({
      accepted: true,
      requestId: 'reload-456',
      summary: 'O host supervisor aceitou o handoff do reload.',
    });
    const controller = createController({
      supervisedRuntimeService: {
        requestReload,
      },
    });

    await controller.handleSelfUpdate(ctx as unknown as Parameters<typeof controller.handleSelfUpdate>[0], 'force');

    expect(requestReload).toHaveBeenCalledWith({
      reason: 'Forced supervised reload via Telegram.',
      requestedBy: '42',
      notifyChatId: '987654321',
      forceRestart: true,
    });
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('O host supervisor aceitou o handoff do reload.');
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('telegram-runtime-reload-reload-456');
  });

  it('only forces reload when explicitly asked', async () => {
    const ctx = {
      chat: { id: 987654321 },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { chat: { id: number }; from: { id: number }; reply: jest.Mock };
    const requestReload = jest.fn().mockResolvedValue({
      accepted: false,
      requestId: 'reload-789',
      summary: 'O runtime supervisionado ja parece saudavel e sem pendencias de install/build. Use /selfupdate force se quiser reciclar mesmo assim.',
    });
    const controller = createController({
      supervisedRuntimeService: {
        requestReload,
      },
    });

    await controller.handleSelfUpdate(ctx as unknown as Parameters<typeof controller.handleSelfUpdate>[0], '');

    expect(requestReload).toHaveBeenCalledWith({
      reason: 'Supervised reload requested via Telegram.',
      requestedBy: '42',
      notifyChatId: '987654321',
      forceRestart: false,
    });
  });

  it('runs autorepair with dry-run and improvement modes', async () => {
    const ctx = {
      chat: { id: 987654321 },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { chat: { id: number }; from: { id: number }; reply: jest.Mock };
    const run = jest
      .fn()
      .mockResolvedValueOnce({
        success: true,
        status: 'dry_run',
        summary: 'Autoreparo do Zavorth\n\nStatus final: dry_run.',
        report: {}})
      .mockResolvedValueOnce({
        success: true,
        status: 'reloaded',
        summary: 'Autoreparo do Zavorth\n\nStatus final: reloaded.',
        report: {}});
    const controller = createController({
      autoRepairService: {
        summarizeLastRun: jest.fn().mockReturnValue('Autoreparo do Zavorth\n\nStatus: noop.'),
        run,
      },
    });

    await controller.handleAutoRepair(ctx as unknown as Parameters<typeof controller.handleAutoRepair>[0], 'dryrun');
    await controller.handleAutoRepair(ctx as unknown as Parameters<typeof controller.handleAutoRepair>[0], 'improve');

    expect(run).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        dryRun: true,
        force: false,
        goal: 'auto',
      }),
    );
    expect(run).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        dryRun: false,
        force: true,
        goal: 'improve',
      }),
    );
  });

  it('runs full autorepair by default and only uses status when explicitly requested', async () => {
    const ctx = {
      chat: { id: 987654321 },
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { chat: { id: number }; from: { id: number }; reply: jest.Mock };
    const summarizeLastRun = jest.fn().mockReturnValue('Autoreparo do Zavorth\n\nStatus: noop.');
    const run = jest.fn().mockResolvedValue({
      success: true,
      status: 'reloaded',
      summary: 'Autoreparo do Zavorth\n\nStatus final: reloaded.',
      report: {},
    });
    const controller = createController({
      autoRepairService: {
        summarizeLastRun,
        run,
      },
    });

    await controller.handleAutoRepair(ctx as unknown as Parameters<typeof controller.handleAutoRepair>[0], '');
    await controller.handleAutoRepair(ctx as unknown as Parameters<typeof controller.handleAutoRepair>[0], 'status');

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        dryRun: false,
        force: false,
        goal: 'auto',
      }),
    );
    expect(summarizeLastRun).toHaveBeenCalledTimes(1);
  });

  it('keeps maintenance on explicit slash commands', () => {
    const controller = createController();

    expect(controller.parseRuntimeMaintenanceCommand('resuma as ultimas alteracoes do zavorth')).toBeNull();
    expect(controller.parseRuntimeMaintenanceCommand('/changes')).toEqual({
      action: 'changes',
      force: false,
      dryRun: false,
      improve: false});
    expect(controller.parseRuntimeMaintenanceCommand('se autoatualize com as mudancas')).toBeNull();
    expect(controller.parseRuntimeMaintenanceCommand('/reload')).toEqual({
      action: 'reload',
      force: false,
      dryRun: false,
      improve: false});
    expect(controller.parseRuntimeMaintenanceCommand('se autorepare e se melhore')).toBeNull();
    expect(controller.parseRuntimeMaintenanceCommand('/autorepair improve')).toEqual({
      action: 'autorepair',
      force: false,
      dryRun: false,
      improve: true});
  });

  it('summarizes recent audit events together with the current operational mode', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };
    const getRecentEvents = jest.fn().mockResolvedValue([
      {
        timestamp: '2026-04-03T12:34:56.000Z',
        event_type: 'SECURITY_BLOCK',
        task_id: 'task-12345678',
        policy_decision: 'BLOCKED',
        execution_summary: 'Tentativa barrada por policy.',
      },
      {
        timestamp: '2026-04-03T12:40:00.000Z',
        event_type: 'EXECUTION_COMPLETED',
        task_id: 'task-abcdef12',
        policy_decision: 'ALLOWED',
        execution_summary: 'Execucao concluida com sucesso.',
      },
    ]);
    const controller = createController({
      auditLogger: {
        getRecentEvents,
      },
      legacyMode: 'BUILD',
    });

    await controller.handleAudit(ctx as unknown as Parameters<typeof controller.handleAudit>[0], '20');

    expect(getRecentEvents).toHaveBeenCalledWith(20);
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toMatch(/Ultimos 2 eventos do audit log|Latest 2 audit log events/i);
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('BLOCK [12:34:56] SECURITY_BLOCK');
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toMatch(/Authority ceiling: execute/);
  });

  it('/modes with no args reports the authority ceiling and the shared catalog', async () => {
    const ctx = {
      reply: jest.fn().mockResolvedValue(undefined),
    } as { reply: jest.Mock };
    const controller = createController({ legacyMode: 'WORKSPACE' });

    await controller.handleOperationalMode(ctx as unknown as Parameters<typeof controller.handleOperationalMode>[0], '');

    const reply = String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'));
    expect(reply).toMatch(/Authority ceiling: workspace/);
    expect(reply).toContain('core/plan');
  });

  it('a legacy tier alias that lowers authority applies immediately with dual-write and audit', async () => {
    const ctx = {
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { from: { id: number }; reply: jest.Mock };
    const logEvent = jest.fn().mockResolvedValue(undefined);
    const controller = createController({
      auditLogger: {
        logEvent,
      },
      legacyMode: 'WORKSPACE',
    });

    await controller.handleOperationalMode(ctx as unknown as Parameters<typeof controller.handleOperationalMode>[0], 'READ_ONLY');

    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event_type: 'MODE_CHANGE',
        user_id: 'user:telegram:42',
        operational_mode: 'read-only',
        execution_summary: 'authority ceiling lowered',
      }),
    );
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain(
      'Authority ceiling is now read-only (was workspace)',
    );
  });

  it('an authority escalation parks centrally — nothing changes until approved', async () => {
    const ctx = {
      from: { id: 42 },
      reply: jest.fn().mockResolvedValue(undefined),
    } as { from: { id: number }; reply: jest.Mock };
    const controller = createController({ legacyMode: 'WORKSPACE' });

    await controller.handleOperationalMode(ctx as unknown as Parameters<typeof controller.handleOperationalMode>[0], 'PRIVILEGED');

    const reply = String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'));
    expect(reply).toContain('Raising the authority ceiling to privileged requires approval');
  });
});
