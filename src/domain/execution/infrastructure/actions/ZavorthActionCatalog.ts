export type { ZavorthActionDefinition } from './ZavorthActionContracts.js';
import { logger } from '../../../../logger.js';
import { ZavorthCapabilityActionExposureService } from '../../../ecosystem/application/ZavorthCapabilityActionExposureService.js';
import { type GoalLoopLlmRuntime } from '../../../../../src/domain/execution/application/services/GoalLoopService.js';
import { type GoalLoopAgentRunner } from '../../../../../src/domain/execution/application/services/GoalLoopWorkerService.js';
import {
  type ZavorthActionDefinition,
  type ZavorthActionLookupResult,
} from './ZavorthActionContracts.js';
import { createCapabilitySpineActionModule, createGovernedOpsActionModule, createNativeExtendedToolsActionModule, createNativePowerPacksActionModule, createPowerFabricActionModule, createProductFabricActionModule, createProductizationPacksActionModule, createReachFabricActionModule, createWebBrowserActionModule, createWorkspaceFilesActionModule } from './modules/index.js';

import {
  normalizeSearch,
  simpleStatusHandler,
  skillGovernanceHandler,
  providerStatusHandler,
  homeStatusHandler,
  homeMigrationPreviewHandler,
  echoWakeStatusHandler,
  tasksStatusHandler,
  backgroundTaskHandler,
  goalsHandler,
  sessionRecallHandler,
} from './ZavorthActionHandlersCore.js';
import {
  goalLoopHandler,
  goalLoopWorkerHandler,
} from './ZavorthActionHandlersGoals.js';
import {
  xaiHandler,
  taskBoardHandler,
  memorySearchHandler,
  memoryForgetHandler,
  approvalsStatusHandler,
  channelsReadinessHandler,
  channelProgressHandler,
  integrationConnectorsHandler,
} from './ZavorthActionHandlersOperations.js';
import {
  riskPolicyResetHandler,
  riskPolicySetHandler,
  riskPolicyStatusHandler,
  riskPolicyAuditHandler,
} from './ZavorthActionHandlersRiskPolicy.js';
import {
  configIsolationSetHandler,
  configIsolationStatusHandler,
} from './ZavorthActionHandlersConfigIsolation.js';
import { configAuditHandler } from './ZavorthActionHandlersConfigAudit.js';
import {
  configSettingsListHandler,
  configSettingsSetHandler,
} from './ZavorthActionHandlersConfigSettings.js';
import { appScriptExecutionHandler } from './ZavorthActionHandlersAppScript.js';
import { effortRouteHandler } from './ZavorthActionHandlersEffortRouter.js';
import { voiceSensitiveAuthorizationHandler } from './ZavorthActionHandlersVoiceAuthorization.js';
import { createResidentStatusHandler, type ZavorthResidentActionRuntime } from './ZavorthActionHandlersResident.js';
import {
  sandboxStatusHandler,
  capabilityAtlasHandler,
  dailyProductHandler,
  gitReviewHandler,
  setupStatusHandler,
  configStatusHandler,
  operationalStateStatusHandler,
  capabilityExposureHandler,
  generatedCapabilityCandidateHandler,
} from './ZavorthActionHandlersCapabilities.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';
const actionSchema = {
  type: 'object' as const,
  properties: {
    mode: { type: 'string', enum: ['casual', 'governed'] },
    query: { type: 'string' },
  },
};

const outputSchema = {
  type: 'object' as const,
  properties: {
    ok: { type: 'boolean' },
    status: { type: 'string' },
    summary: { type: 'string' },
  },
};

export class ZavorthActionCatalog {
  private readonly actions: ZavorthActionDefinition[];

  constructor(actionsOrRuntime?: ZavorthActionDefinition[] | ZavorthActionCatalogRuntime) {
    this.actions = Array.isArray(actionsOrRuntime)
      ? actionsOrRuntime
      : buildDefaultActions(actionsOrRuntime || {});
    this.assertUniqueIds();
  }

  public list(): ZavorthActionDefinition[] {
    return this.actions.map((action) => ({
      ...action,
      aliases: [...action.aliases],
      domains: [...action.domains],
      surface: [...action.surface],
      effects: action.effects ? [...action.effects] : undefined,
      testRefs: action.testRefs ? [...action.testRefs] : undefined,
    }));
  }

  public get(actionId: string): ZavorthActionDefinition | null {
    const normalized = normalizeSearch(actionId);
    return this.actions.find((action) => normalizeSearch(action.id) === normalized) || null;
  }

  public lookup(input: { query?: string | null; domain?: string | null; limit?: number }): ZavorthActionLookupResult[] {
    const query = normalizeSearch(input.query);
    const domain = normalizeSearch(input.domain);
    const terms = query.split(/\s+/u).filter(Boolean);
    const limit = Math.max(1, Math.min(input.limit || 8, 20));
    return this.actions
      .map((action) => {
        const haystack = normalizeSearch([
          action.id,
          action.title,
          action.description,
          ...action.aliases,
          ...action.domains,
        ].join(' '));
        let score = 0;
        if (domain && action.domains.some((entry) => normalizeSearch(entry) === domain)) score += 12;
        if (query && normalizeSearch(action.id) === query) score += 30;
        if (query && action.aliases.some((alias) => normalizeSearch(alias) === query)) score += 24;
        for (const term of terms) {
          if (action.domains.some((entry) => normalizeSearch(entry) === term)) score += term.length > 3 ? term.length : 1;
          if (haystack.includes(term)) score += term.length > 3 ? 4 : 1;
        }
        return { action, score };
      })
      .filter((entry) => entry.score > 0 || (!query && !domain))
      .sort((a, b) => b.score - a.score || a.action.id.localeCompare(b.action.id))
      .slice(0, limit)
      .map(({ action, score }) => ({
        actionId: action.id,
        title: action.title,
        description: action.description,
        risk: action.risk,
        requiresPreview: action.requiresPreview,
        requiresApproval: action.requiresApproval,
        capabilityId: action.capabilityId,
        verificationStatus: action.verificationStatus,
        effects: action.effects ? [...action.effects] : undefined,
        scope: action.scope,
        receiptPolicy: action.receiptPolicy,
        domains: [...action.domains],
        aliases: [...action.aliases],
        score,
      }));
  }

  private assertUniqueIds(): void {
    const seen = new Set<string>();
    for (const action of this.actions) {
      const normalized = normalizeSearch(action.id);
      if (seen.has(normalized)) {
        throw new Error(`Duplicate Zavorth action id: ${action.id}`);
      }
      seen.add(normalized);
    }
  }
}

export type ZavorthActionCatalogRuntime = {
  root?: string | null;
  goalLoopLlmRuntime?: GoalLoopLlmRuntime | null;
  goalLoopAgentRunner?: GoalLoopAgentRunner | null;
  /** Injectable resident-status dependencies (deterministic clock/services for tests). */
  residentStatusRuntime?: ZavorthResidentActionRuntime | null;
};

function buildDefaultActions(runtime: ZavorthActionCatalogRuntime = {}): ZavorthActionDefinition[] {
  const status = simpleStatusHandler('Zavorth action is registered.', 'This action is available through the governed Action Harness.');
  const previewActions = new Set([
    'home.migrate.preview',
    'memory.forget',
    'background.run',
    'goals.create',
    'goals.loop.step',
    'goals.loop.worker',
    'providers.xai.search',
    'tasks.board.triage',
    'tasks.board.decompose',
    'channels.progress.publish',
    'integration.connectors.execute',
    'capabilities.verified.expose',
    'policy.risk.set',
    'policy.risk.reset',
  ]);
  const approvalActions = new Set([
    'memory.forget',
    'background.run',
    'goals.create',
    'goals.loop.worker',
    'providers.xai.search',
    'tasks.board.triage',
    'tasks.board.decompose',
    'channels.progress.publish',
    'integration.connectors.execute',
    'capabilities.verified.expose',
    'policy.risk.set',
    'policy.risk.reset',
  ]);
  const actionModules = [
    createCapabilitySpineActionModule(),
    createReachFabricActionModule(),
    createPowerFabricActionModule(),
    createProductFabricActionModule(),
    createNativeExtendedToolsActionModule(),
    createNativePowerPacksActionModule(),
    createProductizationPacksActionModule(),
    createWorkspaceFilesActionModule(),
    createWebBrowserActionModule(),
    createGovernedOpsActionModule(),
  ];
  const actions: ZavorthActionDefinition[] = [
    ...actionModules.flatMap((module) => module.actions),
    {
      id: 'skills.governance.set',
      title: 'Set skill governance mode',
      description: 'Switch imported skill governance between casual and governed.',
      aliases: [
        'mude o skill governance para governed',
        'skill governance governed',
        'skills governance',
        'governance mode',
        'modo governed',
        'modo casual',
      ],
      domains: ['skills', 'governance', 'configuration'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'attention',
      mutationDomain: 'capability',
      mutationRisk: 'medium',
      requiresPreview: true,
      requiresApproval: true,
      inputSchema: actionSchema,
      outputSchema,
      handler: skillGovernanceHandler,
    },
    {
      id: 'skills.governance.status',
      title: 'Read skill governance mode',
      description: 'Read current imported skill governance mode.',
      aliases: ['skill governance status', 'status skill governance'],
      domains: ['skills', 'governance', 'configuration'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'safe',
      requiresPreview: false,
      requiresApproval: false,
      inputSchema: { type: 'object', properties: {} },
      outputSchema,
      handler: skillGovernanceHandler,
    },
    {
      id: 'config.isolation.status',
      title: 'Isolation preferences status',
      description: 'Read the operator isolation preferences: workspace rehearsal mode and command-execution sandbox.',
      aliases: [
        'isolation status',
        'status do sandbox',
        'sandbox atual',
        'modo de sandbox',
        'worktree ativo',
        'sandbox settings',
        'isolation settings',
      ],
      domains: ['config', 'sandbox', 'isolation', 'worktree', 'security'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'safe',
      requiresPreview: false,
      requiresApproval: false,
      inputSchema: { type: 'object', properties: {} },
      outputSchema,
      handler: configIsolationStatusHandler,
    },
    {
      id: 'config.isolation.set',
      title: 'Set isolation preference',
      description: 'Change the operator isolation preferences: how workspace rehearsals are provisioned (workspace scope) and where potentially risky commands execute (execution scope). Persists on this machine until changed. Translate the operator\'s natural language into canonical enum arguments — never pass raw phrases. Scope "workspace" controls rehearsal provisioning: mode "copy" duplicates the project folder (safe default), "worktree" uses an instant git worktree, "auto" lets the runtime decide per run. Scope "execution" controls command execution: mode "local-copy" runs on the host inside an isolated folder copy, "container" runs inside an isolated Docker container, "microvm" runs inside a Firecracker microVM (maximum isolation), "auto" decides per risk. If the operator mentions both scopes, ask which one. Ask instead of guessing when the request is ambiguous.',
      aliases: [
        'config.isolation.set',
        'set isolation preference',
        'isolation',
        'sandbox',
        'sandbox mode',
        'isolation mode',
        'worktree',
        'docker',
        'container',
        'microvm',
      ],
      domains: ['config', 'sandbox', 'isolation', 'worktree', 'security', 'docker', 'container'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'attention',
      mutationDomain: 'policy',
      mutationRisk: 'medium',
      requiresPreview: true,
      requiresApproval: true,
      inputSchema: {
        type: 'object',
        properties: {
          scope: {
            type: 'string',
            enum: ['workspace', 'execution'],
            description: 'Which isolation to change. "workspace" = how rehearsal copies of the project are provisioned. "execution" = where potentially risky commands run.',
          },
          mode: {
            type: 'string',
            enum: ['copy', 'worktree', 'auto', 'local-copy', 'container', 'microvm'],
            description: 'Requested mode. For scope "workspace": "copy" (duplicate folder, safe default), "worktree" (instant git worktree), "auto" (runtime decides). For scope "execution": "local-copy" (host, isolated folder), "container" (Docker), "microvm" (Firecracker), "auto" (per risk).',
          },
        },
        required: ['scope', 'mode'],
      },
      outputSchema,
      handler: configIsolationSetHandler,
    },
    {
      id: 'config.audit',
      title: 'Config change audit',
      description: 'Verify the tamper-evident config audit ledger and list the latest configuration changes with channel, origin and approval evidence.',
      aliases: [
        'config audit',
        'auditoria de config',
        'quem mudou a config',
        'config history',
        'verify config ledger',
        'config changes',
      ],
      domains: ['config', 'audit', 'security', 'governance'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'safe',
      requiresPreview: false,
      requiresApproval: false,
      inputSchema: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'How many entries to list (default 25, max 200).' },
        },
      },
      outputSchema,
      handler: configAuditHandler,
    },
    {
      id: 'config.settings.list',
      title: 'List manageable settings',
      description: 'List every conversationally-manageable setting with its accepted values, sensitivity and semantics. Use this to discover what can be changed by request.',
      aliases: ['config.settings.list', 'settings list', 'listar settings', 'what settings', 'configuracoes disponiveis'],
      domains: ['config', 'settings', 'governance'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'safe',
      requiresPreview: false,
      requiresApproval: false,
      inputSchema: { type: 'object', properties: {} },
      outputSchema,
      handler: configSettingsListHandler,
    },
    {
      id: 'config.settings.set',
      title: 'Set a managed setting',
      description: 'Change one registered setting. Translate the operator\'s natural language into canonical { setting, value } using the setting descriptions from config.settings.list — never pass raw phrases. Sensitive settings require out-of-band authorization: issue a ticket with requestApprovalTicket:true (operator supplies confirmationToken) or the operator enables a time-boxed autonomy window. Ask instead of guessing when the request is ambiguous.',
      aliases: ['config.settings.set', 'set setting', 'mudar setting', 'mudar configuracao', 'change setting', 'preferencia'],
      domains: ['config', 'settings', 'governance', 'security'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'attention',
      mutationDomain: 'policy',
      mutationRisk: 'medium',
      requiresPreview: true,
      requiresApproval: true,
      inputSchema: {
        type: 'object',
        properties: {
          setting: { type: 'string', description: 'Registered setting id (see config.settings.list).' },
          value: { type: 'string', description: 'Canonical value validated against the setting schema.' },
          requestApprovalTicket: { type: 'boolean', description: 'For sensitive settings: issue an out-of-band approval ticket instead of applying.' },
          confirmationToken: { type: 'string', description: 'Operator-supplied out-of-band approval token for sensitive settings.' },
        },
        required: ['setting', 'value'],
      },
      outputSchema,
      handler: configSettingsSetHandler,
    },
    {
      id: 'policy.risk.status',
      title: 'Risk policy status',
      description: 'Read the current risk posture for every sensitive category (banking, terminal, wallet, MFA and more).',
      aliases: [
        'risk policy status',
        'status de politica de risco',
        'politica de risco',
        'risk postures',
        'posturas de risco',
        'which categories are blocked',
      ],
      domains: ['policy', 'risk', 'security', 'configuration'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'safe',
      requiresPreview: false,
      requiresApproval: false,
      inputSchema: { type: 'object', properties: {} },
      outputSchema,
      handler: riskPolicyStatusHandler,
    },
    {
      id: 'policy.risk.set',
      title: 'Set risk posture',
      description: 'Change the operator posture for a sensitive category: blocked, approval or allowed.',
      aliases: [
        'set risk posture',
        'mudar politica de risco',
        'permitir banco',
        'allow banking',
        'liberar pagamento',
        'deixar o zavorth usar o banco',
        'pode acessar meu banco',
      ],
      domains: ['policy', 'risk', 'security', 'configuration'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'attention',
      mutationDomain: 'policy',
      mutationRisk: 'high',
      requiresPreview: true,
      requiresApproval: true,
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Risk category id or human spelling (e.g. banking-or-payment, terminal, wallet).' },
          posture: { type: 'string', enum: ['blocked', 'approval', 'allowed'] },
          durationMs: { type: 'string', description: 'Optional concession window ("10 minutes", "1h", "90m"). Omit to apply until changed again.' },
        },
        required: ['category', 'posture'],
      },
      outputSchema,
      handler: riskPolicySetHandler,
    },
    {
      id: 'policy.risk.reset',
      title: 'Reset risk posture',
      description: 'Restore one sensitive category (or all) back to the factory risk posture.',
      aliases: [
        'reset risk posture',
        'resetar politica de risco',
        'restaurar politica de risco',
        'voltar politica padrao',
        'reset all risk postures',
      ],
      domains: ['policy', 'risk', 'security', 'configuration'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'attention',
      mutationDomain: 'policy',
      mutationRisk: 'medium',
      requiresPreview: true,
      requiresApproval: true,
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Risk category id, or "all" to reset every category.' },
        },
      },
      outputSchema,
      handler: riskPolicyResetHandler,
    },
    {
      id: 'policy.risk.audit',
      title: 'Risk policy audit ledger',
      description: 'Verify the tamper-evident audit ledger and list the latest risk posture and concession changes.',
      aliases: [
        'risk policy audit',
        'auditoria de politica de risco',
        'quem mudou a politica',
        'risk policy history',
        'verify risk ledger',
      ],
      domains: ['policy', 'risk', 'security', 'audit'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'safe',
      requiresPreview: false,
      requiresApproval: false,
      inputSchema: {
        type: 'object',
        properties: {
          limit: { type: 'string', description: 'How many entries to list (default 25, max 200).' },
        },
      },
      outputSchema,
      handler: riskPolicyAuditHandler,
    },
    {
      id: 'execution.app-script',
      title: 'Run registered app script',
      description: 'Preview or execute a user-selected application/site/CLI script through a registered capability adapter.',
      aliases: ['app script', 'run app script', 'headless app automation', 'script application', 'script site'],
      domains: ['execution', 'app-script', 'automation', 'application', 'website', 'cli'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'attention',
      mutationDomain: 'execution',
      mutationRisk: 'high',
      requiresPreview: true,
      requiresApproval: true,
      inputSchema: {
        type: 'object',
        properties: {
          adapterId: { type: 'string', description: 'Registered capability adapter id. Nothing is guessed automatically.' },
          script: { type: 'string', description: 'Script or command payload accepted by the selected adapter.' },
          args: { type: 'array', items: { type: 'string' } },
          cwd: { type: 'string' },
          target: { type: 'string' },
          timeoutMs: { type: 'number' },
        },
        required: ['adapterId', 'script'],
      },
      outputSchema,
      handler: appScriptExecutionHandler,
    },
    {
      id: 'execution.effort-route',
      title: 'Choose lowest-effort execution route',
      description: 'Compare registered API, script, browser and desktop capabilities using confidence, latency, cost and policy.',
      aliases: ['effort router', 'best route', 'cheapest route', 'lowest effort', 'melhor rota'],
      domains: ['execution', 'routing', 'capabilities', 'effort', 'automation'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'safe',
      requiresPreview: false,
      requiresApproval: false,
      inputSchema: {
        type: 'object',
        properties: {
          candidates: { type: 'array', description: 'Registered route candidates with id, kind, confidence, latency and cost.' },
          preferredKind: { type: 'string', enum: ['api', 'script', 'browser', 'desktop', 'manual'] },
          riskCategory: { type: 'string' },
          mutationRequested: { type: 'boolean' },
          payload: { type: 'object', description: 'Route action payload consumed by the executor on action.apply (e.g. browser action/url or script adapter args).' },
          instanceProfile: { type: 'string', description: 'Browser instance profile for isolated session state (personal/work).' },
        },
        required: ['candidates'],
      },
      outputSchema,
      handler: effortRouteHandler,
    },
    {
      id: 'voice.sensitive-authorization',
      title: 'Voice sensitive-action authorization',
      description: 'Prepare and confirm an exact sensitive action by voice, using the unified posture and audit ledger.',
      aliases: ['voice authorization', 'autorizar por voz', 'confirm sensitive action', 'confirmar compra por voz'],
      domains: ['voice', 'approval', 'policy', 'security', 'transaction'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'attention',
      mutationDomain: 'approval',
      mutationRisk: 'high',
      requiresPreview: true,
      requiresApproval: true,
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          actionSummary: { type: 'string' },
          target: { type: 'string' },
          amount: { type: 'string' },
          challengeId: { type: 'string' },
          confirmationText: { type: 'string' },
        },
      },
      outputSchema,
      handler: voiceSensitiveAuthorizationHandler,
    },
    {
      id: 'resident.status',
      title: 'Resident mode status',
      description: 'Read the 24/7 resident daemon status: active, hibernated (sleeping) or offline, with process pid, uptime, active personas and the out-of-process sentinel supervisor attachment. Use for natural questions like "how is the daemon", "status of the resident mode", "is the bot sleeping?", "como esta o daemon", "status do modo residente", "o robo esta dormindo?".',
      aliases: [
        'resident.status',
        'resident status',
        'resident daemon status',
        'daemon status',
        'status do daemon',
        'status do modo residente',
        'como esta o daemon',
        'como esta o modo residente',
        'modo residente',
        'o robo esta dormindo',
        'o robo ta dormindo',
        'robo dormindo',
        'is the daemon running',
        'is the resident mode running',
        'is the bot sleeping',
        'daemon alive',
        'resident mode',
        'daemon uptime',
        'wake status',
        '24/7 status',
      ],
      domains: ['resident', 'daemon', 'runtime', 'status', 'modes', 'sleep'],
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'],
      risk: 'safe',
      effects: ['read'],
      scope: 'resident',
      receiptPolicy: 'none',
      requiresPreview: false,
      requiresApproval: false,
      inputSchema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['resident', 'daemon'],
            description: 'Status category. "resident" is canonical; "daemon" is an accepted alias.',
          },
          query: { type: 'string' },
        },
      },
      outputSchema,
      handler: createResidentStatusHandler(runtime.residentStatusRuntime),
    },
    ...([
      ['providers.status', 'Provider readiness status', 'Read provider readiness and connection state.', ['providers', 'models', 'configuration'], providerStatusHandler],
      ['providers.xai.doctor', 'xAI provider doctor', 'Read xAI provider readiness, model, native search and credential state.', ['providers', 'xai', 'doctor'], xaiHandler],
      ['providers.xai.search', 'xAI native search', 'Preview or run xAI native search through the provider route.', ['providers', 'xai', 'search'], xaiHandler],
      ['home.status', 'ZAVORTH_HOME status', 'Read active Zavorth home and path isolation state.', ['home', 'paths', 'configuration'], homeStatusHandler],
      ['home.migrate.preview', 'ZAVORTH_HOME migration preview', 'Preview migration into an isolated Zavorth home.', ['home', 'paths', 'migration'], homeMigrationPreviewHandler],
      ['echo.wake.status', 'Echo wake status', 'Read wake-word privacy state.', ['echo', 'voice', 'wake'], echoWakeStatusHandler],
      ['tasks.status', 'Task plane status', 'Read task plane and cron bridge state.', ['tasks', 'cron'], tasksStatusHandler],
      ['tasks.board.status', 'TaskBoard status', 'Read TaskBoard lanes backed by Task Plane.', ['tasks', 'board', 'kanban'], taskBoardHandler],
      ['tasks.board.triage', 'TaskBoard triage', 'Create a board card backed by Task Plane.', ['tasks', 'board', 'kanban'], taskBoardHandler],
      ['tasks.board.decompose', 'TaskBoard decompose', 'Break an objective into planner, worker and verifier cards backed by Task Plane.', ['tasks', 'board', 'kanban'], taskBoardHandler],
      ['background.status', 'Background tasks status', 'Read background agent tasks backed by Task Plane.', ['tasks', 'background'], backgroundTaskHandler],
      ['background.run', 'Background task', 'Create a worker-separated background task backed by Task Plane.', ['tasks', 'background'], backgroundTaskHandler],
      ['goals.status', 'Goal Plane status', 'Read persistent goals and their Task Plane backing.', ['goals', 'goal-plane'], goalsHandler],
      ['goals.create', 'Create persistent goal', 'Create a persistent goal with visible status and Task Plane backing.', ['goals', 'goal-plane'], goalsHandler],
      ['goals.loop.step', 'Goal Loop step', 'Evaluate a persistent goal with an optional LLM judge and queue a safe continuation task.', ['goals', 'goal-loop', 'tasks'], (input) => goalLoopHandler(input, runtime)],
      ['goals.loop.worker', 'Goal Loop worker', 'Claim queued Goal Loop continuations, run AgentRun, then re-judge the goal.', ['goals', 'goal-loop', 'tasks', 'agent-run'], (input) => goalLoopWorkerHandler(input, runtime)],
      ['memory.search', 'Memory recall search', 'Search governed memory recall surfaces.', ['memory', 'mnemos'], memorySearchHandler],
      ['mnemos.session_recall', 'Mnemos session recall', 'Recall previous session context with local indexed browse, discovery and scroll modes.', ['memory', 'mnemos', 'sessions'], sessionRecallHandler],
      ['memory.forget', 'Memory forget', 'Forget a memory item through the governed memory contract.', ['memory', 'mnemos', 'forget'], memoryForgetHandler],
      ['approvals.status', 'Approvals status', 'Read pending approval status.', ['approval', 'policy'], approvalsStatusHandler],
      ['channels.readiness', 'Channel readiness', 'Read governed channel mesh readiness.', ['channels', CHANNEL_IDS.telegram, CHANNEL_IDS.discord, 'slack'], channelsReadinessHandler],
      ['channels.progress.status', 'Channel progress status', 'Read live channel progress projection sessions and receipts.', ['channels', 'progress', CHANNEL_IDS.telegram], channelProgressHandler],
      ['channels.progress.publish', 'Channel progress publish', 'Preview or publish a governed live progress update to a channel.', ['channels', 'progress', CHANNEL_IDS.telegram], channelProgressHandler],
      ['integration.connectors.status', 'Integration connector mesh status', 'Read Composio, Nango, n8n, Pipedream, Zapier and Workato connector readiness.', ['integrations', 'connectors', 'composio', 'nango', 'n8n', 'pipedream', 'zapier', 'workato'], integrationConnectorsHandler],
      ['integration.connectors.doctor', 'Integration connector doctor', 'Run a safe doctor for a connector broker without exposing secrets.', ['integrations', 'connectors', 'doctor', 'composio', 'nango', 'n8n', 'pipedream', 'zapier', 'workato'], integrationConnectorsHandler],
      ['integration.connectors.execute', 'Integration connector tool execution', 'Preview or execute an external connector tool or workflow through approval-gated Action Harness.', ['integrations', 'connectors', 'tools', 'workflows', 'composio', 'nango', 'n8n', 'pipedream', 'zapier', 'workato'], integrationConnectorsHandler],
      ['capabilities.atlas', 'Capability Atlas', 'Read the canonical Zavorth ability map: Echo, Mnemos, Nexus, providers, channels, skills, tasks, swarm, sandbox, TUI and extension surfaces.', ['capabilities', 'atlas', 'echo', 'mnemos', 'nexus', 'what-can-zavorth-do'], capabilityAtlasHandler],
      ['daily.product.status', 'Daily Product and Quiet Autonomy', 'Read the daily product surface and profile-based quiet autonomy policy.', [
        'daily',
        'product',
        'quiet-autonomy',
        'autonomy',
        'profiles',
        'diario',
        'autonomia',
      ], dailyProductHandler],
      ['capabilities.verified.status', 'Verified capability action exposure status', 'Read verified capability candidates exposed through the Action Harness.', ['capabilities', 'innovation', 'adapter', 'verification'], capabilityExposureHandler],
      ['capabilities.verified.expose', 'Expose verified capability actions', 'Expose verified adapter candidates through the Action Harness without enabling live execution.', ['capabilities', 'innovation', 'adapter', 'verification'], capabilityExposureHandler],
      ['sandbox.status', 'Sandbox status', 'Read sandbox backend readiness.', ['sandbox', 'execution'], sandboxStatusHandler],
      ['git.review', 'Governed review', 'Run or preview governed code review.', ['git', 'review'], gitReviewHandler],
      ['setup.status', 'Setup status', 'Read setup/onboarding status and receipts.', ['setup', 'configuration'], setupStatusHandler],
      ['config.status', 'Configuration status', 'Read safe configuration status.', ['config', 'configuration'], configStatusHandler],
      ['state.status', 'Operational StateDB status', 'Read the unified operational SQLite state for sessions, events, receipts, tasks, goals and boards.', ['state', 'sessions', 'tasks', 'goals'], operationalStateStatusHandler],
    ] satisfies Array<[string, string, string, string[], ZavorthActionDefinition['handler']]>).map(([id, title, description, domains, handler]) => ({
      id,
      title,
      description,
      aliases: [id, title],
      domains,
      surface: ['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm'] as ZavorthActionDefinition['surface'],
      risk: previewActions.has(id) ? 'attention' as const : 'safe' as const,
      requiresPreview: previewActions.has(id),
      requiresApproval: approvalActions.has(id),
      inputSchema: { type: 'object' as const, properties: { query: { type: 'string' } } },
      outputSchema,
      handler: handler || status,
    })),
  ];
  if (runtime.root) {
    actions.push(...loadGeneratedCapabilityActions(runtime.root));
  }
  return actions;
}

function loadGeneratedCapabilityActions(root: string): ZavorthActionDefinition[] {
  try {
    const snapshot = new ZavorthCapabilityActionExposureService({
      projectRoot: root,
      env: process.env,
    }).snapshot();
    return snapshot.exposures
      .filter((exposure) => exposure.status === 'exposed')
      .map((exposure): ZavorthActionDefinition => ({
        id: exposure.actionId,
        title: exposure.manifest.title,
        description: exposure.manifest.description,
        aliases: exposure.manifest.aliases,
        domains: exposure.manifest.domains,
        surface: exposure.manifest.surface,
        risk: 'attention',
        mutationDomain: 'capability',
        mutationRisk: 'medium',
        requiresPreview: true,
        requiresApproval: true,
        inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
        outputSchema,
        handler: generatedCapabilityCandidateHandler(exposure.actionId),
      }));
  } catch (error: unknown) {
    logger.debug('[ZavorthActionCatalog] Failed loading generated capability candidates', error);
    return [];
  }
}
