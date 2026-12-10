import fs from 'fs';
import { config } from '../../../../../src/shared/config/index.js';
import { CanonicalSkillLoader } from '../../../../../src/domain/ecosystem/skills/CanonicalSkillLoader.js';
import { ZavorthControlService } from '../../../../../src/application/services/ZavorthControlService.js';
import { RuntimeInstallJourneyService } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeInstallJourneyService.js';
import { RuntimeOfficialRemoteAccessService } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeOfficialRemoteAccessService.js';
import { RuntimeRemoteAccessService } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeRemoteAccessService.js';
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



/**
 * Boots the full web-app composition and then drives nineteen live routes in
 * parallel. On a constrained workstation the route batch alone needs minutes,
 * so the bound covers the measured work instead of cutting it off mid-flight.
 */
jest.setTimeout(600000);

function createInstallJourneyFixture() {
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

function createOfficialRemoteAccessFixture() {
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

function createRemoteAccessFixture() {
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
    (asPartial(config)).llmProvider = originalProvider;
    (asPartial(config)).geminiModel = originalGeminiModel;
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    (asPartial(config)).openaiApiKey = originalOpenAiKey;
    (asPartial(config)).AIGatewayBaseUrl = originalAIGatewayBaseUrl;
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
    jest.restoreAllMocks();
  });

  it('redirects the root to the web app, retires /classic, and serves stats and healthcheck', async () => {
    const continuityTasks = [
      {
        task_id: 'telegram-task-1',
        source: 'telegram',
        command_type: '/task',
        status: 'completed',
        workspace: 'core',
        result_summary: 'Resumo vindo do Telegram.',
        error_summary: null,
        raw_message: '/task revisar deploy',
        updated_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
          metadata: {
            execution_lifecycle: [
              {
                kind: 'approval',
                id: 'approval-zavorthControl-1',
                traceId: 'trace-zavorthControl-1',
                runId: 'run-zavorthControl-1',
                sessionId: 'classic-zavorthControl',
                approvalId: 'approval-zavorthControl-1',
                artifactId: null,
                status: 'approval_required',
                summary: 'Aguardando confirmacao no zavorthControl.',
                source: 'test',
                surface: 'telegram',
                parentId: 'telegram-task-1',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                metadata: {},
              },
            ],
            telegram_surface_summary: {
              titleHint: 'Deploy final',
            summary: 'Retomando deploy final com foco em revisar os ultimos ajustes.',
            followupPrompt: 'Retome a conversa que veio do Telegram sobre Deploy final. Revise os ultimos ajustes e siga para o proximo passo util.',
            workflowLabel: 'Workflow de entrega',
            recentArtifact: 'Deploy final',
            activeFocus: 'Deploy final em andamento',
            isContinuationRequest: true,
          },
        },
      },
      {
        task_id: 'web-task-2',
        source: 'web',
        command_type: '/task',
        status: 'running',
        workspace: 'core',
        result_summary: 'Task ativa na web.',
        error_summary: null,
        raw_message: '/task acompanhar runtime',
        updated_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
    ];
    const service = new ZavorthControlService(logRepo, {
      executionGateway: {
        listActions: jest.fn(() => [
          {
            actionId: 'host-action-zavorthControl-1',
            metadata: {
              execution_lifecycle: [
                {
                  kind: 'execution',
                  id: 'host-action-zavorthControl-1',
                  traceId: 'trace-host-zavorthControl-1',
                  runId: 'host-run-zavorthControl-1',
                  sessionId: 'classic-zavorthControl',
                  approvalId: null,
                  artifactId: null,
                  status: 'completed',
                  summary: 'Host action completed in zavorthControl.',
                  source: 'supervised-execution-gateway',
                  surface: 'web',
                  parentId: 'host-action-zavorthControl-1',
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  metadata: {},
                },
              ],
            },
          },
        ]),
      },
      capabilityCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: new Date().toISOString(),
          summary: {
            total: 12,
            builtin: 12,
            plugin: 0,
            commands: 6,
            implicitRoutes: 3,
            categories: 4,
            readyPlatforms: 1,
            installedIntegrations: 2,
            readyIntegrations: 1,
          },
          categories: [
            {
              type: 'executor',
              label: 'Executores',
              total: 4,
              commands: 2,
              implicitRoutes: 1,
              builtin: 4,
              plugin: 0,
              featured: [],
            },
          ],
          featuredCommands: [
            {
              id: 'executor-codex',
              label: 'Codex CLI',
              description: 'Executa tarefas locais.',
              command: '/codex',
              usage: '<request>',
              section: 'execution',
              executorPreference: 'codex',
              source: 'builtin',
            },
          ],
          featuredImplicitRoutes: [
            {
              id: 'route-external-executor-auto',
              label: 'Investigacao ampla',
              description: 'Rota automatica.',
              routingReason: 'Pedido amplo de investigacao.',
              executorPreference: 'external_executor',
              confidence: 0.82,
            },
          ],
          platforms: {
            entries: [],
            summary: {
              ready: 1,
              partial: 1,
              planned: 1,
              disabled: 0,
            },
          },
          integrations: {
            total: 4,
            ready: 1,
            needsConfiguration: 2,
            templates: 1,
            installed: 2,
            featured: [],
          },
          narrative: {
            headline: 'Zavorth displays 12 capabilities loaded in core.',
            operatorSummary: '6 comandos diretos e 3 rotas automaticas.',
          },
        })),
      }),
      runtimeModesService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: new Date().toISOString(),
          summary: {
            total: 5,
            ready: 3,
            partial: 2,
            planned: 0,
            disabled: 0,
          },
          entries: [
            {
              id: 'local-supervised',
              label: 'Local supervisionado',
              family: 'local',
              readiness: 'ready',
              available: true,
              operatorSummary: 'Reload supervisionado pronto.',
              recommendedFor: 'Iteracao local.',
              actionHint: '/selfupdate',
              details: ['Reload supervisionado e build local.'],
            },
            {
              id: 'docker-hardened',
              label: 'Container endurecido',
              family: 'container',
              readiness: 'ready',
              available: true,
              operatorSummary: 'Docker forte pronto.',
              recommendedFor: 'Risco moderado.',
              actionHint: 'npm run sandbox:doctor',
              details: ['gVisor ativo.'],
            },
            {
              id: 'firecracker-microvm',
              label: 'MicroVM Firecracker',
              family: 'microvm',
              readiness: 'partial',
              available: false,
              operatorSummary: 'MicroVM em preparo.',
              recommendedFor: 'Alto risco.',
              actionHint: 'npm run sandbox:firecracker:smoke',
              details: ['Rootfs ainda em preparo.'],
            },
          ],
          narrative: {
            headline: 'Zavorth displays 5 runtime modes.',
            operatorSummary: '3 modos prontos e 2 em preparo.',
          },
        })),
      }),
      nodeMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: new Date().toISOString(),
          summary: {
            total: 2,
            paired: 1,
            pending: 1,
            online: 1,
            offline: 0,
            invokable: 1,
            capabilities: 3,
          },
          entries: [
            {
              id: 'oracle-node',
              label: 'Oracle Node',
              kind: 'headless',
              transport: 'bridge',
              status: 'online',
              pairingStatus: 'paired',
              paired: true,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              pairedAt: new Date().toISOString(),
              lastSeenAt: new Date().toISOString(),
              requestedBy: 'zavorthControl',
              capabilityIds: ['system.run', 'files.read'],
              hostHints: {
                hostname: 'oracle',
                platform: 'linux',
                workspace: '/srv/zavorth',
                surface: 'node-host',
              },
              notes: [],
              operatorSummary: 'Heartbeat recente.',
              capabilities: [
                {
                  id: 'system.run',
                  label: 'System Run',
                  summary: 'Executa comandos controlados.',
                  category: 'system',
                  risky: true,
                  actionHint: 'Use com zero-trust.',
                },
              ],
              canInvoke: true,
              nextAction: 'Conectar o transporte remoto.',
              trustLabel: 'pareado',
            },
          ],
          selected: {
            id: 'oracle-node',
            label: 'Oracle Node',
            kind: 'headless',
            transport: 'bridge',
            status: 'online',
            pairingStatus: 'paired',
            paired: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            pairedAt: new Date().toISOString(),
            lastSeenAt: new Date().toISOString(),
            requestedBy: 'zavorthControl',
            capabilityIds: ['system.run', 'files.read'],
            hostHints: {
              hostname: 'oracle',
              platform: 'linux',
              workspace: '/srv/zavorth',
              surface: 'node-host',
            },
            notes: [],
            operatorSummary: 'Heartbeat recente.',
            capabilities: [
              {
                id: 'system.run',
                label: 'System Run',
                summary: 'Executa comandos controlados.',
                category: 'system',
                risky: true,
                actionHint: 'Use com zero-trust.',
              },
            ],
            canInvoke: true,
            nextAction: 'Conectar o transporte remoto.',
            trustLabel: 'pareado',
          },
          capabilityCatalog: [],
          suggestedActions: [
            {
              label: 'Conectar transporte remoto',
              reason: 'Falta fechar o invoke plane.',
              actionHint: 'Use esta fundacao para ligar node-host.',
            },
          ],
          narrative: {
            headline: 'Node Mesh expoe 2 nodes registrados.',
            operatorSummary: '1 pareado e 1 pending.',
          },
        })),
      }),
      teamCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: new Date().toISOString(),
          summary: {
            total: 3,
            active: 1,
            resumable: 1,
            completedRecently: 1,
            executors: ['aistudio', 'codex', 'external_executor'],
          },
          teams: [
            {
              id: 'ship',
              label: 'Ship Team',
              summary: 'Entrega com implementacao e revisao.',
              whenToUse: 'Use para fechar uma entrega.',
              entryCommand: '/workflow ship <objetivo>',
              status: 'resumable',
              members: [
                {
                  role: 'maker',
                  label: 'Codex Maker',
                  executor: 'codex',
                  responsibility: 'Implementa.',
                },
              ],
              runStats: {
                total: 1,
                active: 0,
                resumable: 1,
                completedRecently: 0,
              },
              latestRun: {
                workflowRunId: 'wf-ship-001',
                objective: 'Concluir o deploy',
                status: 'approval_pending',
                updatedAt: new Date().toISOString(),
                resumeStageLabel: 'ExternalExecutor Reviewer',
                resumeAvailable: true,
              },
              operatorSummary: 'Existe retomada pronta para Ship Team.',
            },
          ],
          narrative: {
            headline: 'Zavorth displays 3 composed teams.',
            operatorSummary: '3 composed teams e 1 retomada pronta.',
          },
        })),
      }),
      operationsHealthService: asPartial({
        readSnapshot: jest.fn(() => ({
          generatedAt: new Date().toISOString(),
          sidecars: {},
          docker: {
            enabled: true,
            required: false,
            available: true,
            canRun: true,
            detail: 'ok',
            languages: {
              javascript: { canRun: true, detail: 'ok', image: 'node:22-bullseye' },
              python: { canRun: true, detail: 'ok', image: 'python:3.12-slim' },
              shell: { canRun: true, detail: 'ok', image: 'bash:5.2' },
            },
          },
          publish: {
            available: true,
            publishedAt: new Date().toISOString(),
            branch: 'codex/initial-publish',
            commit: 'abc123',
            docsUrl: 'https://docs.example.com',
            remoteConsoleUrl: 'https://console.example.com',
            gitPush: 'completed',
            smokeTest: 'passed',
          },
          storage: {
            rootPath: 'C:/workspace/zavorth/data',
            totalBytes: 1000,
            freeBytes: 800,
            usedBytes: 200,
            freePercent: 80,
            hotspots: [],
          },
          security: {
            zavorthControlAuth: {
              enabled: true,
              source: 'env',
              tokenFile: '/runtime/web-api-token.txt',
              tokenFileExists: true,
              note: 'Protegido por env.',
            },
            mailboxSecret: {
              source: 'runtime-file',
              filePath: '/runtime/mailbox-secret.key',
              fileExists: true,
            },
            dbEncryption: {
              enabled: true,
              source: 'runtime-file',
              filePath: '/runtime/db-field.key',
              fileExists: true,
            },
            hostIdentity: {
              filePath: '/runtime/authorized-host.json',
              exists: true,
            },
            lastAudit: {
              available: true,
              generatedAt: new Date().toISOString(),
              ok: true,
              summary: 'Nenhum problema relevante detectado.',
              trailAvailable: true,
              trailDir: '/runtime/security-audit-trail',
              eventsFile: '/runtime/security-audit-trail/events.ndjson',
              ledgerFile: '/runtime/security-audit-trail/ledger.json',
              totalEvents: 4,
              latestEventId: 'audit-0000004',
              latestEventType: 'PERMISSION_DECISION',
              latestTaskId: 'task-audit-1',
              latestTimestamp: new Date().toISOString(),
              latestChainHash: 'abcdef1234567890',
              recentChain: [
                {
                  eventId: 'audit-0000004',
                  eventType: 'PERMISSION_DECISION',
                  taskId: 'task-audit-1',
                  timestamp: new Date().toISOString(),
                  chainHash: 'abcdef1234567890',
                  previousChainHash: '1234567890abcdef',
                },
              ],
            },
            lastPreflight: {
              available: true,
              generatedAt: new Date().toISOString(),
              ok: true,
              summary: 'Nenhum problema relevante detectado.',
            },
            needsAttention: false,
          },
          errors: {
            lastError: null,
            recent: [],
          },
        })),
      }),
      operatorBriefService: asPartial({
        readSnapshot: jest.fn(() => ({
          generatedAt: new Date().toISOString(),
          posture: 'watch',
          headline: 'Briefing operacional com atencao leve.',
          highlights: ['2/2 sidecars prontos.'],
          nextAction: {
            label: 'Rodar doctor',
            command: 'npm run zavorthBridge:remote:doctor',
            reason: 'Ultimo incidente foi apenas warning.',
            actionId: 'zavorth-bridge-remote-doctor',
            manualOnly: false,
          },
          zavorthBridge: {
            available: true,
            latestIncident: 'remote_mode_inactive',
            latestSeverity: 'warning',
            flappingLikely: false,
            repairedRuns: 1,
            totalRuns: 2,
          },
          text: 'Briefing do operador',
        })),
      }),
      productObservabilityService: asPartial({
        buildSnapshot: jest.fn().mockResolvedValue({
          generatedAt: new Date().toISOString(),
          windowHours: 168,
          totals: {
            tasks: 2,
            completed: 1,
            failed: 0,
            waitingApproval: 0,
            workflowRuns: 1,
            resumableWorkflowRuns: 1,
            artifacts: 1,
            approvals: 1,
          },
          routes: {
            strategies: [
              { label: 'workflow_memory', count: 1, last_seen_at: new Date().toISOString() },
            ],
            taskKinds: [
              { label: 'research', count: 1, last_seen_at: new Date().toISOString() },
            ],
            taskSubtypes: [
              { kind: 'research', label: 'competitive_analysis', count: 1, last_seen_at: new Date().toISOString() },
            ],
          },
          workflows: {
            active: 0,
            resumable: 1,
            completed: 0,
            failed: 0,
            recent: [
              {
                workflow_run_id: 'wf-ship-001',
                workflow: 'ship',
                status: 'approval_pending',
                completed_stages: 1,
                total_stages: 2,
                resume_stage_label: 'ExternalExecutor Reviewer',
                primary_artifact_name: 'briefing-final.md',
                updated_at: new Date().toISOString(),
              },
            ],
          },
          executors: {
            top: [
              {
                executor: 'codex',
                total: 1,
                completed: 1,
                failed: 0,
                waiting_approval: 0,
                approval_friction: 0,
                success_rate: 1,
                last_seen_at: new Date().toISOString(),
              },
            ],
            friction: [
              {
                executor: 'external_executor',
                pending: 1,
                rejected: 0,
                high_risk: 0,
                permissions: 1,
                last_seen_at: new Date().toISOString(),
              },
            ],
          },
          approvals: {
            pending: 1,
            approved: 0,
            rejected: 0,
            highRisk: 0,
            permissionPending: 1,
            permissionRejected: 0,
          },
          artifacts: {
            topKinds: [
              { label: 'doc', type: 'markdown', count: 1, last_seen_at: new Date().toISOString() },
            ],
            recent: [
              {
                name: 'briefing-final.md',
                kind: 'doc',
                type: 'markdown',
                task_id: 'telegram-task-1',
                created_at: new Date().toISOString(),
              },
            ],
          },
          insights: ['Workflow com retomada pronta: ship em ExternalExecutor Reviewer.'],
        }),
      }),
      taskManager: asPartial({
        getRecentTasks: jest.fn(() => continuityTasks),
        getRecentTasksByChat: jest.fn(() => []),
      }),
      webUserId: '1',
    });

    await service.start();
    const baseUrl = service.getUrl();
    const [
      rootResponse,
      classicResponse,
      { payload: stats },
      { payload: operations },
      { payload: brief },
      { payload: overview },
      { payload: trustOverview },
      { payload: productOverview },
      { payload: continuity },
      { payload: replay },
      { payload: lifecycle },
      { payload: handoff },
      { payload: capabilities },
      { payload: runtimeModes },
      { payload: nodes },
      { payload: teams },
      { payload: observability },
      { payload: accessManifest },
      { payload: health },
    ] = await Promise.all([
      fetchNoKeepAlive(`${baseUrl}/`, { redirect: 'manual' }),
      fetchNoKeepAlive(`${baseUrl}/classic`),
      fetchZavorthControlJson(baseUrl, '/api/stats'),
      fetchZavorthControlJson(baseUrl, '/api/operations/health'),
      fetchZavorthControlJson(baseUrl, '/api/operations/brief'),
      fetchZavorthControlJson(baseUrl, '/api/operations/overview'),
      fetchZavorthControlJson(baseUrl, '/api/operations/trust-overview'),
      fetchZavorthControlJson(baseUrl, '/api/operations/product-overview'),
      fetchZavorthControlJson(baseUrl, '/api/operations/continuity'),
      fetchZavorthControlJson(baseUrl, '/api/operations/replay'),
      fetchZavorthControlJson(baseUrl, '/api/operations/lifecycle'),
      fetchZavorthControlJson(baseUrl, '/api/operations/handoff'),
      fetchZavorthControlJson(baseUrl, '/api/operations/capabilities'),
      fetchZavorthControlJson(baseUrl, '/api/operations/runtime-modes'),
      fetchZavorthControlJson(baseUrl, '/api/operations/nodes'),
      fetchZavorthControlJson(baseUrl, '/api/operations/teams'),
      fetchZavorthControlJson(baseUrl, '/api/operations/product-observability'),
      fetchZavorthControlJson(baseUrl, '/api/operations/access-manifest'),
      fetchZavorthControlJson(baseUrl, '/healthz'),
    ]);
    const html = await classicResponse.text();
    await service.stopAsync();

    expect(rootResponse.status).toBe(302);
    expect(rootResponse.headers.get('location')).toBe('/control');
    expect(classicResponse.status).toBe(410);
    expect(html).toContain('/zavorthControl');
    expect(stats).toEqual(
      expect.objectContaining({
        cpuUsage: expect.any(String),
        memoryUsage: expect.stringContaining('MB RSS'),
        heapUsage: expect.stringContaining('MB heap'),
        uptime: expect.any(String),
      }),
    );
    expect(operations).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(String),
        security: expect.objectContaining({
          zavorthControlAuth: expect.any(Object),
          lastAudit: expect.any(Object),
          lastPreflight: expect.any(Object),
        }),
      }),
    );
    expect(brief).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(String),
        posture: 'watch',
        nextAction: expect.objectContaining({
          command: 'npm run zavorthBridge:remote:doctor',
          actionId: 'zavorth-bridge-remote-doctor',
        }),
      }),
    );
    expect(overview).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(String),
        summary: expect.objectContaining({
          posture: expect.any(String),
          readyChannels: expect.any(Number),
          lifecycleEvents: expect.any(Number),
        }),
        cards: expect.arrayContaining([
          expect.objectContaining({ id: 'distributed-runtime' }),
          expect.objectContaining({ id: 'runtime-stability' }),
          expect.objectContaining({ id: 'replay-learning' }),
        ]),
        actions: expect.arrayContaining([
          expect.objectContaining({ source: 'replay-learning' }),
        ]),
      }),
    );
    expect(trustOverview).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(String),
        summary: expect.objectContaining({
          posture: expect.any(String),
          tenants: expect.any(Number),
          pendingApprovals: expect.any(Number),
        }),
        cards: expect.arrayContaining([
          expect.objectContaining({ id: 'governance' }),
          expect.objectContaining({ id: 'trust-plane' }),
          expect.objectContaining({ id: 'tenant-governance' }),
        ]),
      }),
    );
    expect(productOverview).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(String),
        summary: expect.objectContaining({
          posture: expect.any(String),
          integrations: expect.any(Number),
          scorecards: expect.any(Number),
        }),
        cards: expect.arrayContaining([
          expect.objectContaining({ id: 'hub' }),
          expect.objectContaining({ id: 'ecosystem' }),
          expect.objectContaining({ id: 'evals' }),
          expect.objectContaining({ id: 'rollout' }),
        ]),
      }),
    );
    expect(continuity).toEqual(
      expect.objectContaining({
        available: true,
        sessionId: 'classic-zavorthControl',
        chatId: 'zavorthControl:classic',
        suggestedAction: expect.objectContaining({
          kind: 'resume-active',
          prompt: expect.stringContaining('Deploy final'),
        }),
        latestTelegramTask: expect.objectContaining({
          taskId: 'telegram-task-1',
        }),
        latestWebTask: expect.objectContaining({
          taskId: 'web-task-2',
        }),
      }),
    );
    expect(replay).toEqual(
      expect.objectContaining({
        available: true,
        headline: expect.stringContaining('Replay ready to resume web-task in web.'),
        recommendedEntry: expect.objectContaining({
          kind: 'task',
        }),
        focusTask: expect.objectContaining({
          taskId: 'web-task-2',
        }),
        timeline: expect.arrayContaining([
          expect.objectContaining({
            kind: 'focus',
          }),
        ]),
      }),
    );
    expect(lifecycle).toEqual(
      expect.objectContaining({
        available: true,
        summary: expect.objectContaining({
          approvals: 1,
          approvalRequired: 1,
        }),
        latest: expect.arrayContaining([
          expect.objectContaining({
            id: 'approval-zavorthControl-1',
            runId: 'run-zavorthControl-1',
          }),
          expect.objectContaining({
            id: 'host-action-zavorthControl-1',
            runId: 'host-run-zavorthControl-1',
            origin: 'host-action',
          }),
        ]),
      }),
    );
    expect(handoff).toEqual(
      expect.objectContaining({
        available: true,
        status: 'aligned',
        headline: expect.stringContaining('Shared session aligned in resume web-task.'),
        canonicalTarget: expect.objectContaining({
          kind: 'task',
        }),
        handoffPrompt: expect.stringContaining('Deploy final'),
        checkpoints: expect.objectContaining({
          tasks: expect.any(Number),
          linkedSurfaces: expect.any(Number),
        }),
        surfaces: expect.arrayContaining([
          expect.objectContaining({
            source: 'telegram',
            label: 'Telegram',
            activity: 'telegram · completed',
            linked: expect.any(Boolean),
          }),
          expect.objectContaining({
            source: 'web',
            label: 'Web',
            activity: 'web-task · running',
            linked: expect.any(Boolean),
          }),
        ]),
      }),
    );
    expect(capabilities).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(String),
        summary: expect.objectContaining({
          total: 12,
          commands: 6,
          readyPlatforms: 1,
        }),
        featuredCommands: expect.arrayContaining([
          expect.objectContaining({
            command: '/codex',
          }),
        ]),
      }),
    );
    expect(runtimeModes).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(String),
        summary: expect.objectContaining({
          total: 5,
          ready: 3,
          partial: 2,
        }),
        entries: expect.arrayContaining([
          expect.objectContaining({
            id: 'docker-hardened',
            readiness: 'ready',
          }),
        ]),
      }),
    );
    expect(nodes).toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({
          total: 2,
          paired: 1,
        }),
        selected: expect.objectContaining({
          id: 'oracle-node',
        }),
      }),
    );
    expect(teams).toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({
          total: 3,
          resumable: 1,
        }),
        teams: expect.arrayContaining([
          expect.objectContaining({
            id: 'ship',
            status: 'resumable',
          }),
        ]),
      }),
    );
    expect(observability).toEqual(
      expect.objectContaining({
        totals: expect.objectContaining({
          tasks: 2,
          workflowRuns: 1,
        }),
        routes: expect.objectContaining({
          strategies: expect.arrayContaining([
            expect.objectContaining({ label: 'workflow_memory' }),
          ]),
        }),
        workflows: expect.objectContaining({
          resumable: 1,
          recent: expect.arrayContaining([
            expect.objectContaining({
              workflow: 'ship',
            }),
          ]),
        }),
      }),
    );
    expect(accessManifest).toEqual(
      expect.objectContaining({
        summary: expect.any(String),
        local: expect.objectContaining({
          appUrl: expect.stringContaining('/zavorthControl'),
          apiBaseUrl: expect.stringContaining('/api/web'),
        }),
        commands: expect.objectContaining({
          bootstrap: 'npm run ops:bootstrap -- --repair',
          access: 'npm run ops:access',
          trust: '/hostauth trust',
        }),
      }),
    );
    expect(health).toEqual(
      expect.objectContaining({
        ok: true,
        service: 'zavorth-control',
      }),
    );
  });

});
