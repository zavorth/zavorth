
import fs from 'fs';
import path from 'path';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import { DynamicSwarmPlanner } from '../../../domain/execution/agents/DynamicSwarmPlanner.js';
import { logger } from '../../../logger.js';
import { detectPromptInjectionIndicators } from '../../../domain/security/UntrustedContent.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import {
  isTaskRouteEffort,
  TASK_ROUTE_EFFORTS,
  type TaskRouteEffort,
} from '../../../contracts/runtime/TaskRouteContract.js';
import { TaskRouteService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteService.js';
import { ZavorthProviderFuzzyResolver } from '../../../domain/providers/catalog/ZavorthProviderFuzzyResolver.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { registerDynamicToken } from '../../../bootstrap/ServiceTokens.js';

export type SpawnBindingRequest = {
  provider: string | null;
  model: string | null;
  effort: string | null;
};

export type ResolvedSpawnBinding = {
  provider: string | null;
  model: string | null;
  effort: TaskRouteEffort | null;
  source: 'call' | 'persona' | 'task_route' | 'parent' | 'default';
  routeKey: string | null;
};

export type SpawnBindingReceipt = {
  requested: SpawnBindingRequest;
  resolved: ResolvedSpawnBinding;
};

// ---------------------------------------------------------------------------
// Swarm Scale Plane port (structural contract, declared locally in the domain).
//
// The concrete plane is a domain service (SwarmScalePlaneService); the
// companion port adapter narrows it further for the companion coordinator.
// This tool must not import infrastructure adapters, so the port below is a
// minimal structural interface satisfied by the real plane service and by
// test stubs. Follows the launch shape of SwarmScalePlanePortAdapter.
// ---------------------------------------------------------------------------

export type SwarmPlaneAgentStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type SwarmPlaneRunStatus = 'planned' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
export type SwarmPlaneLane = 'planner' | 'researcher' | 'builder' | 'critic' | 'verifier' | 'synthesizer' | 'operator';

export type SwarmPlaneAgentSpec = {
  agentId?: string | null;
  lane?: SwarmPlaneLane | null;
  title: string;
  instruction: string;
  providerName?: string | null;
  modelName?: string | null;
};

export type SwarmPlaneLaunchInput = {
  runId?: string | null;
  objective: string;
  agents?: SwarmPlaneAgentSpec[] | null;
  desiredAgents?: number | null;
  maxAgents?: number | null;
  maxSteps?: number | null;
  maxConcurrency?: number | null;
  /** Mission TTL in milliseconds; maps 1:1 to the tool's timeout_ms. */
  maxWallClockMs?: number | null;
  /** Per-agent output cap in bytes. */
  maxOutputBytes?: number | null;
  persistState?: boolean | null;
};

export type SwarmPlaneAgentView = {
  agentId: string;
  lane: string;
  title: string;
  status: SwarmPlaneAgentStatus;
  summary: string | null;
  error: string | null;
  output?: string | null;
};

export type SwarmPlaneRunView = {
  runId: string;
  objective: string;
  status: SwarmPlaneRunStatus;
  completedAt: string | null;
  agents: readonly SwarmPlaneAgentView[];
  ledger?: { usedSteps: number; maxSteps: number };
  reducer?: {
    completedAgents: number;
    failedAgents: number;
    conflictCount: number;
    synthesis: string;
    confidence: number;
  };
};

export interface SwarmPlanePortLike {
  launch(input: SwarmPlaneLaunchInput): Promise<SwarmPlaneRunView>;
  getRun(runId: string): SwarmPlaneRunView | null;
  cancelRun(runId: string): SwarmPlaneRunView | null;
}

/** Honest typed failure when a receipt points at a plane run the plane no longer tracks. */
export class SwarmPlaneRunNotFoundError extends Error {
  public readonly code = 'SWARM_PLANE_RUN_NOT_FOUND' as const;

  public constructor(runId: string) {
    super(`Swarm plane run "${runId}" is not registered in the Swarm Scale Plane (it may have been evicted or persisted under a different state file).`);
    this.name = 'SwarmPlaneRunNotFoundError';
  }
}

/**
 * The companion composition root registers the Swarm Scale Plane under this
 * dynamic token name ('companion.SwarmScalePlane'). registerDynamicToken is
 * idempotent per name and backed by Symbol.for, so re-declaring it here
 * resolves to the exact token object the composition uses — without importing
 * the composition module (or any infrastructure adapter) into the domain.
 */
const SWARM_SCALE_PLANE_TOKEN = registerDynamicToken<SwarmPlanePortLike>('companion.SwarmScalePlane');

/**
 * Optional read-model hook: the plugin composition root registers the swarm
 * board projector under this token so a delegation that launches a mission
 * can re-arm its polling. Absence is not an error — the projector is an
 * optional read model, never a dependency of delegation itself.
 */
const SWARM_BOARD_PROJECTOR_TOKEN = registerDynamicToken<{ startPolling(intervalMs?: number): void }>('workspace.SwarmBoardProjector');

/** Maps a delegation role onto a plane worker lane. */
const LANE_FOR_DELEGATE_ROLE: Record<string, SwarmPlaneLane> = {
  orchestrator: 'planner',
  leaf: 'operator',
  researcher: 'researcher',
  executor: 'builder',
  reviewer: 'critic',
  prosecutor: 'critic',
  council: 'planner',
};

type DelegatedTask = {
  id: string;
  task_description: string;
  role: 'orchestrator' | 'leaf' | 'researcher' | 'executor' | 'reviewer' | 'prosecutor' | 'council';
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  parent_id: string | null;
  children_ids: string[];
  result: string | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  timeout_ms: number;
  max_depth: number;
  current_depth: number;
  batch_id: string | null;
  context: Record<string, unknown>;
  spawn?: SpawnBindingReceipt;
  /** Swarm Scale Plane run backing this task (real missions only; legacy receipts carry null). */
  plane_run_id?: string | null;
  /** Plane worker agent ids bound to this task (one per task in a mission roster). */
  plane_agent_ids?: string[];
};

const VALID_DELEGATE_ROLES: readonly DelegatedTask['role'][] = [
  'orchestrator',
  'leaf',
  'researcher',
  'executor',
  'reviewer',
  'prosecutor',
  'council',
];

const ROLE_TASK_KIND: Record<DelegatedTask['role'], { kind: string; subtype?: string }> = {
  orchestrator: { kind: 'code' },
  leaf: { kind: 'code' },
  researcher: { kind: 'research' },
  executor: { kind: 'code' },
  reviewer: { kind: 'code', subtype: 'review' },
  prosecutor: { kind: 'code', subtype: 'review' },
  council: { kind: 'code', subtype: 'review' },
};

export class ZavorthDelegateTool extends BaseTool {
  public readonly name = 'zavorth_delegate';

  public readonly description =
    'Delegates tasks to governed subagents with support for parallel batch execution, hierarchical roles, maximum depth, and Zavorth approval integration.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'agent-runtime',
      requiredTrustLevel: 'workspace_write',
      tags: ['delegate', 'subagent'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: "Action: 'delegate', 'delegate_batch', 'list', 'status', 'cancel', 'result', 'cancel_batch'.",
      },
      task_id: {
        type: 'string',
        description: 'Delegated task ID (for status, cancel, result).',
      },
      batch_id: {
        type: 'string',
        description: 'Batch ID (for cancel_batch).',
      },
      task_description: {
        type: 'string',
        description: 'Task description for the subagent to execute.',
      },
      tasks: {
        type: 'string',
        description: "JSON array of tasks for batch: [{task_description, role?, context..., provider?, model?, effort?}].",
      },
      role: {
        type: 'string',
        description: "Subagent role: 'orchestrator', 'leaf', 'researcher', 'executor', 'reviewer', 'prosecutor', 'council'. Default: 'leaf'.",
      },
      parent_id: {
        type: 'string',
        description: 'Parent task ID (for hierarchical delegation).',
      },
      timeout_ms: {
        type: 'number',
        description: 'Timeout in milliseconds. Default: 300000 (5 min).',
      },
      max_depth: {
        type: 'number',
        description: 'Maximum delegation depth. Default: 3.',
      },
      context: {
        type: 'string',
        description: 'JSON with additional context for the subagent.',
      },
      background: {
        type: 'boolean',
        description: 'If true, executes the subagent swarm asynchronously in the background and returns immediately without blocking.',
      },
      provider: {
        type: 'string',
        description: 'Optional provider pin for this subagent spawn. Precedence over persona/task-route/parent defaults.',
      },
      model: {
        type: 'string',
        description: 'Optional model pin for this subagent spawn (with or without provider/ prefix).',
      },
      effort: {
        type: 'string',
        description: `Optional reasoning effort for this spawn: ${TASK_ROUTE_EFFORTS.join(', ')}.`,
      },
    },
    required: ['action'],
  };

  private readonly storageDir: string;
  private readonly fuzzyResolver = new ZavorthProviderFuzzyResolver();
  private readonly taskRouteService = new TaskRouteService();
  /** Constructor-injected plane port; when absent the ServiceRegistry is consulted lazily. */
  private readonly injectedSwarmPort: SwarmPlanePortLike | null;

  constructor(options?: { storageDir?: string; taskRouteService?: TaskRouteService; swarmPort?: SwarmPlanePortLike }) {
    super();
    this.storageDir = options?.storageDir || path.join(process.cwd(), 'data', 'runtime', 'delegation');
    if (options?.taskRouteService) {
      this.taskRouteService = options.taskRouteService;
    }
    this.injectedSwarmPort = options?.swarmPort ?? null;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '');
    if (!action) return 'Error: the "action" parameter is required.';

    const validActions = ['delegate', 'delegate_batch', 'list', 'status', 'cancel', 'result', 'cancel_batch'];
    if (!validActions.includes(action)) {
      return `Error: invalid action "${action}". Use: ${validActions.join(', ')}.`;
    }

    this.ensureStorageDir();

    try {
      switch (action) {
        case 'delegate': return await this.delegate(args);
        case 'delegate_batch': return await this.delegateBatch(args);
        case 'list': return this.listTasks();
        case 'status': return this.taskStatus(args);
        case 'cancel': return this.cancelTask(args);
        case 'result': return this.taskResult(args);
        case 'cancel_batch': return this.cancelBatch(args);
      }
      return 'Internal error.';
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Zavorth Delegate] filesystem check failed', error);
    const message = error instanceof Error ? err.message : String(error);
      return `Delegate error: ${message}`;
  }
  }

  private ensureStorageDir(): void {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  private taskPath(taskId: string): string {
    return path.join(this.storageDir, `${taskId}.json`);
  }

  private loadTask(taskId: string): DelegatedTask | null {
    const filePath = this.taskPath(taskId);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as DelegatedTask;
  }

  private saveTask(task: DelegatedTask): void {
    fs.writeFileSync(this.taskPath(task.id), JSON.stringify(task, null, 2), 'utf-8');
  }

  private listAllTaskIds(): string[] {
    if (!fs.existsSync(this.storageDir)) return [];
    return fs.readdirSync(this.storageDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace('.json', ''));
  }

  private generateTaskId(): string {
    return `del_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  /**
   * Resolves the Swarm Scale Plane port: the constructor-injected port wins;
   * otherwise the ServiceRegistry is consulted lazily on every call. No port
   * means the documented degradation path (legacy planning-only delegation),
   * which logs at warn every single time it is taken.
   */
  private resolveSwarmPort(): SwarmPlanePortLike | null {
    if (this.injectedSwarmPort) {
      return this.injectedSwarmPort;
    }
    if (ServiceRegistry.has(SWARM_SCALE_PLANE_TOKEN)) {
      try {
        return ServiceRegistry.get(SWARM_SCALE_PLANE_TOKEN);
      } catch (error: unknown) {
        logger.warn('[Zavorth Delegate] Swarm Scale Plane resolution from the registry failed; falling back to legacy planning-only delegation.', error);
        return null;
      }
    }
    return null;
  }

  /** Loud, single-purpose warn for the documented no-port degradation path. */
  private logNoPortDegradation(taskId: string, action: string): void {
    logger.warn('[Zavorth Delegate] no Swarm Scale Plane port configured; taking the documented degradation path (legacy planning-only delegation).', {
      taskId,
      action,
    });
  }

  /** Re-arms the swarm board projector read model after launching a live mission. */
  private pokeSwarmBoardProjector(): void {
    if (!ServiceRegistry.has(SWARM_BOARD_PROJECTOR_TOKEN)) {
      return;
    }
    try {
      ServiceRegistry.get(SWARM_BOARD_PROJECTOR_TOKEN).startPolling();
    } catch (error: unknown) {
      logger.warn('[Zavorth Delegate] Swarm board projector re-arm failed.', error);
    }
  }

  /** Reads a plane run; run-not-found and read failures are honest typed failures. */
  private fetchPlaneRun(port: SwarmPlanePortLike, runId: string): { ok: true; run: SwarmPlaneRunView } | { ok: false; failure: string } {
    try {
      const run = port.getRun(runId);
      if (!run) {
        const error = new SwarmPlaneRunNotFoundError(runId);
        return { ok: false, failure: `Error: ${error.name}: ${error.message}` };
      }
      return { ok: true, run };
    } catch (error: unknown) {
      logger.warn('[Zavorth Delegate] Swarm plane run read failed.', error);
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, failure: `Error: Swarm plane state read failed: ${message}` };
    }
  }

  /** Cancels a plane run; failures are surfaced loudly, never swallowed. */
  private cancelPlaneRun(port: SwarmPlanePortLike, runId: string): { ok: true; run: SwarmPlaneRunView } | { ok: false; failure: string } {
    try {
      const run = port.cancelRun(runId);
      if (!run) {
        const error = new SwarmPlaneRunNotFoundError(runId);
        return { ok: false, failure: `Error: ${error.name}: ${error.message}` };
      }
      return { ok: true, run };
    } catch (error: unknown) {
      logger.warn('[Zavorth Delegate] Swarm plane run cancel failed.', error);
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, failure: `Error: Swarm plane run cancel failed: ${message}` };
    }
  }

  private composeWorkerInstruction(taskDescription: string, context: Record<string, unknown>): string {
    if (Object.keys(context).length === 0) {
      return taskDescription;
    }
    return `${taskDescription}\n\nDelegation context (JSON):\n${JSON.stringify(context, null, 2)}`;
  }

  /**
   * Projects a settled (or live) plane snapshot back onto the delegation
   * receipt. The receipt remains the audit trail; the plane result enriches it.
   */
  private applyPlaneSnapshotToTask(taskId: string, snapshot: SwarmPlaneRunView): void {
    const task = this.loadTask(taskId);
    if (!task) return;
    const worker = snapshot.agents.find((agent) => agent.agentId === taskId) ?? null;
    const now = new Date().toISOString();

    if (worker && worker.status === 'completed') {
      task.status = 'completed';
      task.started_at = task.started_at ?? now;
      task.completed_at = snapshot.completedAt ?? now;
      task.result = worker.output ?? worker.summary ?? snapshot.reducer?.synthesis ?? 'Mission completed without a worker result.';
      task.error = null;
    } else if (worker && worker.status === 'failed') {
      task.status = 'failed';
      task.started_at = task.started_at ?? now;
      task.completed_at = snapshot.completedAt ?? now;
      task.error = worker.error ?? `Swarm plane mission failed (run status: ${snapshot.status}).`;
    } else if (worker && worker.status === 'cancelled') {
      task.status = 'cancelled';
      task.started_at = task.started_at ?? now;
      task.completed_at = snapshot.completedAt ?? now;
      task.error = task.error ?? 'Mission cancelled.';
    } else if (snapshot.status === 'completed') {
      task.status = 'completed';
      task.started_at = task.started_at ?? now;
      task.completed_at = snapshot.completedAt ?? now;
      task.result = snapshot.reducer?.synthesis ?? 'Mission completed.';
    } else if (snapshot.status === 'failed') {
      task.status = 'failed';
      task.started_at = task.started_at ?? now;
      task.completed_at = snapshot.completedAt ?? now;
      task.error = worker?.error ?? `Swarm plane mission failed (run status: failed).`;
    } else if (snapshot.status === 'cancelled') {
      task.status = 'cancelled';
      task.started_at = task.started_at ?? now;
      task.completed_at = snapshot.completedAt ?? now;
      task.error = task.error ?? 'Mission cancelled.';
    } else {
      task.status = 'running';
      task.started_at = task.started_at ?? now;
    }
    this.saveTask(task);
  }

  /** Marks a receipt failed when its mission promise rejects (launch-level failure). */
  private markTaskFailedFromMission(taskId: string, error: unknown): void {
    const task = this.loadTask(taskId);
    if (!task) return;
    const now = new Date().toISOString();
    task.status = 'failed';
    task.started_at = task.started_at ?? now;
    task.completed_at = now;
    task.error = `Swarm plane mission failed: ${error instanceof Error ? error.message : String(error)}`;
    this.saveTask(task);
  }

  private parseSpawnRequest(args: Record<string, unknown>): {
    ok: true;
    request: SpawnBindingRequest;
  } | {
    ok: false;
    error: string;
  } {
    let providerRaw = args.provider !== undefined ? String(args.provider || '').trim() : '';
    let modelRaw = args.model !== undefined ? String(args.model || '').trim() : '';
    const effortRaw = args.effort !== undefined && args.effort !== null && String(args.effort).trim() !== ''
      ? String(args.effort).trim().toLowerCase()
      : null;

    if (!providerRaw && modelRaw.includes('/')) {
      const slash = modelRaw.indexOf('/');
      providerRaw = modelRaw.slice(0, slash).trim();
      modelRaw = modelRaw.slice(slash + 1).trim();
    }

    if (effortRaw !== null && !isTaskRouteEffort(effortRaw)) {
      return {
        ok: false,
        error: `Error: invalid effort "${effortRaw}". Allowed: ${TASK_ROUTE_EFFORTS.join(', ')}.`,
      };
    }

    let provider: string | null = null;
    if (providerRaw) {
      const match = this.fuzzyResolver.resolveProviderInput(providerRaw);
      if (!match.provider) {
        const near = match.suggestions?.map((s) => s.id) || [];
        const nearText = near.length ? ` Nearest: ${near.join(', ')}.` : '';
        return {
          ok: false,
          error: `Error: provider "${providerRaw}" is not registered.${nearText}`,
        };
      }
      provider = match.provider.id;
    }

    return {
      ok: true,
      request: {
        provider,
        model: modelRaw || null,
        effort: effortRaw,
      },
    };
  }

  private resolveSpawnBinding(
    request: SpawnBindingRequest,
    role: DelegatedTask['role'],
    context: Record<string, unknown>,
    parent: DelegatedTask | null,
    routeScopeId?: string | null,
  ): ResolvedSpawnBinding {
    if (request.provider || request.model || request.effort) {
      return {
        provider: request.provider,
        model: request.model,
        effort: (request.effort as TaskRouteEffort | null) ?? null,
        source: 'call',
        routeKey: null,
      };
    }

    const personaPref = this.readPersonaModelPreference(context);
    if (personaPref) {
      return {
        provider: personaPref.provider,
        model: personaPref.model,
        effort: personaPref.effort,
        source: 'persona',
        routeKey: null,
      };
    }

    try {
      const kindInfo = ROLE_TASK_KIND[role];
      const scope = String(routeScopeId || 'global').trim() || 'global';
      const route = this.taskRouteService.resolveRoute(scope, kindInfo.kind, kindInfo.subtype);
      if (route) {
        return {
          provider: route.binding.provider || null,
          model: route.binding.model || null,
          effort: route.binding.effort,
          source: 'task_route',
          routeKey: route.key,
        };
      }
    } catch (error) { logger.debug('Routes optional if store unavailable.', error); }

    if (parent?.spawn?.resolved) {
      const parentBinding = parent.spawn.resolved;
      if (parentBinding.provider || parentBinding.model || parentBinding.effort) {
        return {
          provider: parentBinding.provider,
          model: parentBinding.model,
          effort: parentBinding.effort,
          source: 'parent',
          routeKey: parentBinding.routeKey,
        };
      }
    }

    return {
      provider: null,
      model: null,
      effort: null,
      source: 'default',
      routeKey: null,
    };
  }

  private readPersonaModelPreference(context: Record<string, unknown>): {
    provider: string | null;
    model: string | null;
    effort: TaskRouteEffort | null;
  } | null {
    const raw = context.modelPreference ?? context.personaModelPreference ?? context.persona_model_preference;
    if (typeof raw !== 'string' || !raw.trim()) return null;
    let text = raw.trim();
    let effort: TaskRouteEffort | null = null;
    const effortMatch = text.match(/\s+effort\s*[:=]?\s*(\w+)\s*$/i);
    if (effortMatch) {
      const candidate = effortMatch[1].toLowerCase();
      if (isTaskRouteEffort(candidate)) {
        effort = candidate;
      }
      text = text.slice(0, effortMatch.index).trim();
    }

    let provider: string | null = null;
    let model = text;
    if (text.includes('/')) {
      const [p, m] = text.split('/', 2);
      provider = String(p || '').trim().toLowerCase() || null;
      model = String(m || '').trim();
    } else if (text.includes(':')) {
      const [p, m] = text.split(':', 2);
      provider = String(p || '').trim().toLowerCase() || null;
      model = String(m || '').trim();
    }

    if (!provider && !model) return null;
    if (provider) {
      const match = this.fuzzyResolver.resolveProviderInput(provider);
      if (!match.provider) return null;
      provider = match.provider.id;
    }
    return { provider, model: model || null, effort };
  }

  private formatSpawnReceipt(receipt: SpawnBindingReceipt): string[] {
    const req = receipt.requested;
    const res = receipt.resolved;
    const requestedLabel = [
      req.provider || '(none)',
      req.model || '(none)',
      req.effort ? `effort=${req.effort}` : 'effort=(none)',
    ].join('/');
    const resolvedLabel = [
      res.provider || '(runtime default)',
      res.model || '(runtime default)',
      res.effort ? `effort=${res.effort}` : 'effort=(none)',
    ].join('/');
    return [
      `  - Spawn requested: ${requestedLabel}`,
      `  - Spawn resolved: ${resolvedLabel} (source: ${res.source}${res.routeKey ? `, route: ${res.routeKey}` : ''})`,
    ];
  }

  /**
   * Screens delegated prompts for instructions smuggled in from untrusted
   * context. The parent-to-child prompt is a trust boundary: model output
   * composed from tool results must not steer the child.
   */
  private blockInjectedDelegation(taskDescription: string): string | null {
    const findings = detectPromptInjectionIndicators(taskDescription.slice(0, 20000));
    if (findings.length === 0) {
      return null;
    }
    const rules = Array.from(new Set(findings.map((finding) => finding.rule))).sort().join(', ');
    return `Error: task_description carries injected instructions (${rules}). Rephrase as a plain task without override directives.`;
  }

  private async delegate(args: Record<string, unknown>): Promise<string> {
    const taskDescription = String(args.task_description || '');
    if (!taskDescription) return 'Error: "task_description" is required.';
    const injectionBlock = this.blockInjectedDelegation(taskDescription);
    if (injectionBlock) return injectionBlock;

    const role = String(args.role || 'leaf') as DelegatedTask['role'];
    if (!VALID_DELEGATE_ROLES.includes(role)) {
      return `Error: invalid role "${role}". Use: ${VALID_DELEGATE_ROLES.join(', ')}.`;
    }

    const spawnParse = this.parseSpawnRequest(args);
    if (!spawnParse.ok) {
      return (spawnParse as { ok: false; error: string }).error;
    }

    const parentId = typeof args.parent_id === 'string' ? args.parent_id : null;
    const maxDepth = typeof args.max_depth === 'number' ? args.max_depth : 3;
    const timeoutMs = typeof args.timeout_ms === 'number' ? args.timeout_ms : 300000;

    let currentDepth = 0;
    let parent: DelegatedTask | null = null;
    if (parentId) {
      parent = this.loadTask(parentId);
      if (!parent) return `Error: parent task "${parentId}" not found.`;
      currentDepth = parent.current_depth + 1;
      if (currentDepth > maxDepth) {
        return `Error: maximum depth (${maxDepth}) reached. Parent task: ${parentId} (depth ${parent.current_depth}).`;
      }
    }

    let context: Record<string, unknown> = {};
    if (typeof args.context === 'string') {
      try { context = JSON.parse(args.context); } catch (error: unknown) {/* ignore */ logger.warn('[Zavorth Delegate] JSON parse failed', error); }
    } else if (typeof args.context === 'object' && args.context !== null) {
      context = args.context as Record<string, unknown>;
    }

    const spawn = {
      requested: spawnParse.request,
      resolved: this.resolveSpawnBinding(
        spawnParse.request,
        role,
        context,
        parent,
        typeof context.routeScopeId === 'string' ? context.routeScopeId : null,
      ),
    };

    const port = this.resolveSwarmPort();
    const taskId = this.generateTaskId();
    const missionRunId = `swarm-scale:delegate-${taskId}`;
    const planeRunId = port ? missionRunId : null;
    const task: DelegatedTask = {
      id: taskId,
      task_description: taskDescription,
      role,
      status: 'pending',
      parent_id: parentId,
      children_ids: [],
      result: null,
      error: null,
      created_at: new Date().toISOString(),
      started_at: null,
      completed_at: null,
      timeout_ms: timeoutMs,
      max_depth: maxDepth,
      current_depth: currentDepth,
      batch_id: null,
      context,
      spawn,
      plane_run_id: planeRunId,
      plane_agent_ids: port ? [taskId] : undefined,
    };

    if (parentId && parent) {
      parent.children_ids.push(taskId);
      this.saveTask(parent);
    }

    this.saveTask(task);

    if (!port) {
      // Documented degradation path: legacy planning-only delegation. Taken
      // loudly — one warn per delegation — every time the plane is absent.
      this.logNoPortDegradation(taskId, 'delegate');

      if (args.background === true) {
        const plan = DynamicSwarmPlanner.buildExecutionPlan(taskDescription, 'session-delegation');
        task.status = 'completed';
        task.started_at = new Date().toISOString();
        task.completed_at = new Date().toISOString();
        task.result = plan.treeView;
        this.saveTask(task);

        return [
          `Delegated task created with execution plan.`,
          `  - ID: ${taskId}`,
          `  - Plan ID: ${plan.planId}`,
          `  - Status: planned (no background execution — planning only)`,
          `  - Specialists planned: ${plan.specialists.length}`,
          `  - Estimated tokens: ${plan.estimatedTokens}`,
          `  - Estimated cost: ${plan.estimatedCostUsd === null ? 'unknown' : `$${plan.estimatedCostUsd.toFixed(4)}`}`,
          `  - Description: ${taskDescription}`,
          ...this.formatSpawnReceipt(spawn),
          `  - Note: This is a planning output. No specialist work was executed.`,
        ].join('\n');
      }

      const lines: string[] = [
        `Delegated task created.`,
        `  - ID: ${taskId}`,
        `  - Role: ${role}`,
        `  - Description: ${taskDescription.slice(0, 80)}${taskDescription.length > 80 ? '...' : ''}`,
        `  - Depth: ${currentDepth}/${maxDepth}`,
        `  - Timeout: ${timeoutMs}ms`,
        parentId ? `  - Parent: ${parentId}` : `  - Root (no parent)`,
        ...this.formatSpawnReceipt(spawn),
      ];
      return lines.join('\n');
    }

    // Real mission path: one worker through the Swarm Scale Plane.
    const missionPromise = port.launch({
      runId: planeRunId,
      objective: taskDescription,
      desiredAgents: 1,
      maxAgents: 1,
      maxConcurrency: 1,
      maxWallClockMs: timeoutMs,
      persistState: true,
      agents: [{
        agentId: taskId,
        lane: LANE_FOR_DELEGATE_ROLE[role],
        title: taskDescription.slice(0, 80),
        instruction: this.composeWorkerInstruction(taskDescription, context),
        providerName: spawn.resolved.provider,
        modelName: spawn.resolved.model,
      }],
    })
      .then((snapshot) => {
        this.applyPlaneSnapshotToTask(taskId, snapshot);
        return snapshot;
      })
      .catch((error: unknown) => {
        logger.warn('[Zavorth Delegate] Swarm plane mission failed.', { taskId, planeRunId, error });
        this.markTaskFailedFromMission(taskId, error);
        return null;
      });

    if (args.background === true) {
      // The mission keeps running in the background; its settlement updates
      // the receipt asynchronously. Re-arm the board read model so the mission
      // is projected onto the kanban board while it runs.
      this.pokeSwarmBoardProjector();
      return [
        `Delegated task dispatched to the Swarm Scale Plane.`,
        `  - ID: ${taskId}`,
        `  - Plane run: ${planeRunId}`,
        `  - Mission: 1 worker, TTL ${timeoutMs}ms (running in background)`,
        `  - Description: ${taskDescription.slice(0, 80)}${taskDescription.length > 80 ? '...' : ''}`,
        ...this.formatSpawnReceipt(spawn),
        `  - Live state: zavorth_delegate action=status task_id=${taskId}`,
      ].join('\n');
    }

    // Foreground: await the mission bounded by a hard deadline = timeout_ms.
    // On the deadline the mission keeps running and the live state is
    // reported honestly; the result stays retrievable via the result action.
    const outcome = await Promise.race([
      missionPromise.then((snapshot) => ({ settled: true as const, snapshot })),
      sleepUnref(Math.max(0, timeoutMs)).then(() => ({ settled: false as const, snapshot: null })),
    ]);

    const baseLines: string[] = [
      `Delegated task created.`,
      `  - ID: ${taskId}`,
      `  - Role: ${role}`,
      `  - Description: ${taskDescription.slice(0, 80)}${taskDescription.length > 80 ? '...' : ''}`,
      `  - Depth: ${currentDepth}/${maxDepth}`,
      `  - Timeout (mission TTL): ${timeoutMs}ms`,
      parentId ? `  - Parent: ${parentId}` : `  - Root (no parent)`,
      ...this.formatSpawnReceipt(spawn),
    ];

    if (outcome.settled && outcome.snapshot) {
      const fresh = this.loadTask(taskId);
      baseLines.push(`  - Plane run: ${outcome.snapshot.runId} — status: ${outcome.snapshot.status}`);
      if (fresh?.status === 'completed' && fresh.result) {
        baseLines.push(`  - Mission result: ${fresh.result.slice(0, 400)}${fresh.result.length > 400 ? '...' : ''}`);
      } else if (fresh?.status === 'failed') {
        baseLines.push(`  - Mission failed: ${fresh.error ?? 'unknown error'}`);
      } else {
        baseLines.push(`  - Mission settled with plane status "${outcome.snapshot.status}"; receipt updated.`);
      }
      return baseLines.join('\n');
    }

    // Deadline reached: the mission is still running. Record the start and
    // report the live plane state honestly.
    const running = this.loadTask(taskId);
    if (running && running.status === 'pending') {
      running.status = 'running';
      running.started_at = running.started_at ?? new Date().toISOString();
      this.saveTask(running);
    }
    this.pokeSwarmBoardProjector();
    const fetched = this.fetchPlaneRun(port, missionRunId);
    baseLines.push(`  - Plane run: ${missionRunId} — still running (await deadline of ${timeoutMs}ms reached)`);
    if (fetched.ok) {
      baseLines.push(`  - Plane status: ${fetched.run.status} (workers: ${fetched.run.agents.map((agent) => `${agent.agentId}=${agent.status}`).join(', ')})`);
      if (fetched.run.ledger) {
        baseLines.push(`  - Mission steps: ${fetched.run.ledger.usedSteps}/${fetched.run.ledger.maxSteps}`);
      }
    }
    baseLines.push(`  - The mission keeps running in the background; retrieve it later with zavorth_delegate action=result task_id=${taskId}`);
    return baseLines.join('\n');
  }

  private async delegateBatch(args: Record<string, unknown>): Promise<string> {
    const tasksJson = String(args.tasks || '');
    if (!tasksJson) return 'Error: "tasks" is required (JSON array).';

    let tasks: Array<{
      task_description: string;
      role?: string;
      context?: Record<string, unknown>;
      provider?: string;
      model?: string;
      effort?: string;
    }>;
    try {
      tasks = JSON.parse(tasksJson);
    } catch (error: unknown) {logger.warn('[Zavorth Delegate] JSON parse failed', error); return 'Error: invalid JSON for "tasks".'; }

    if (!Array.isArray(tasks) || tasks.length === 0) {
      return 'Error: "tasks" must be a non-empty array.';
    }

    if (tasks.length > 20) {
      return 'Error: maximum of 20 tasks per batch.';
    }

    const batchId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const taskIds: string[] = [];
    let blockedInjections = 0;
    const spawnReceipts: string[] = [];
    const acceptedTasks: Array<{
      taskId: string;
      task_description: string;
      role: DelegatedTask['role'];
      context: Record<string, unknown>;
      provider: string | null;
      model: string | null;
    }> = [];

    for (const t of tasks) {
      if (!t.task_description) continue;
      if (this.blockInjectedDelegation(t.task_description)) {
        blockedInjections += 1;
        continue;
      }

      const taskRole = (t.role as DelegatedTask['role']) || 'leaf';
      if (!VALID_DELEGATE_ROLES.includes(taskRole)) continue;

      const spawnParse = this.parseSpawnRequest({
        provider: t.provider,
        model: t.model,
        effort: t.effort,
      });
      if (!spawnParse.ok) {
        return (spawnParse as { ok: false; error: string }).error;
      }

      const context = t.context || {};
      const spawn = {
        requested: spawnParse.request,
        resolved: this.resolveSpawnBinding(
          spawnParse.request,
          taskRole,
          context,
          null,
          typeof context.routeScopeId === 'string' ? context.routeScopeId : null,
        ),
      };

      const taskId = this.generateTaskId();
      const task: DelegatedTask = {
        id: taskId,
        task_description: t.task_description,
        role: taskRole,
        status: 'pending',
        parent_id: null,
        children_ids: [],
        result: null,
        error: null,
        created_at: new Date().toISOString(),
        started_at: null,
        completed_at: null,
        timeout_ms: typeof args.timeout_ms === 'number' ? args.timeout_ms : 300000,
        max_depth: typeof args.max_depth === 'number' ? args.max_depth : 3,
        current_depth: 0,
        batch_id: batchId,
        context,
        spawn,
      };
      acceptedTasks.push({
        taskId,
        task_description: t.task_description,
        role: taskRole,
        context,
        provider: spawn.resolved.provider,
        model: spawn.resolved.model,
      });
      this.saveTask(task);
      taskIds.push(taskId);
      spawnReceipts.push(`  - ${taskId}: ${spawn.resolved.provider || '(runtime default)'}/${spawn.resolved.model || '(runtime default)'} (source: ${spawn.resolved.source})`);
    }

    const port = this.resolveSwarmPort();
    const planeRunId = port && acceptedTasks.length > 0 ? `swarm-scale:batch-${batchId}` : null;

    if (!port || acceptedTasks.length === 0) {
      if (!port) {
        // Documented degradation path: legacy planning-only batch. Taken
        // loudly — one warn per batch — every time the plane is absent.
        this.logNoPortDegradation(batchId, 'delegate_batch');
      }

      const lines: string[] = [
        `Batch "${batchId}" created with ${taskIds.length} tasks.`,
        `  - IDs: ${taskIds.join(', ')}`,
        `  - Parallelism: ${taskIds.length} simultaneous subagents`,
      ];
      if (spawnReceipts.length) {
        lines.push('  - Spawn bindings:');
        lines.push(...spawnReceipts);
      }
      if (blockedInjections > 0) {
        lines.push(`  - Blocked ${blockedInjections} task(s) carrying injected instructions.`);
      }
      return lines.join('\n');
    }

    // Real mission path: ONE plane mission with one worker per accepted task.
    // The worker agent ids equal the delegation task ids so every receipt maps
    // 1:1 onto its plane worker. timeout_ms is the mission TTL.
    for (const accepted of acceptedTasks) {
      const task = this.loadTask(accepted.taskId);
      if (task) {
        task.plane_run_id = planeRunId;
        task.plane_agent_ids = [accepted.taskId];
        this.saveTask(task);
      }
    }

    const batchTimeoutMs = typeof args.timeout_ms === 'number' ? args.timeout_ms : 300000;
    const missionPromise = port.launch({
      runId: planeRunId,
      objective: `Execute delegated batch ${batchId} (${acceptedTasks.length} parallel task(s)).`,
      desiredAgents: acceptedTasks.length,
      maxAgents: acceptedTasks.length,
      maxWallClockMs: batchTimeoutMs,
      persistState: true,
      agents: acceptedTasks.map((accepted): SwarmPlaneAgentSpec => ({
        agentId: accepted.taskId,
        lane: LANE_FOR_DELEGATE_ROLE[accepted.role],
        title: accepted.task_description.slice(0, 80),
        instruction: this.composeWorkerInstruction(accepted.task_description, accepted.context),
        providerName: accepted.provider,
        modelName: accepted.model,
      })),
    })
      .then((snapshot) => {
        for (const accepted of acceptedTasks) {
          this.applyPlaneSnapshotToTask(accepted.taskId, snapshot);
        }
        return snapshot;
      })
      .catch((error: unknown) => {
        logger.warn('[Zavorth Delegate] Swarm plane batch mission failed.', { batchId, planeRunId, error });
        for (const accepted of acceptedTasks) {
          this.markTaskFailedFromMission(accepted.taskId, error);
        }
        return null;
      });

    // A batch is a background mission by definition: the mission keeps
    // running and each receipt settles when the mission settles.
    void missionPromise;
    this.pokeSwarmBoardProjector();

    const lines: string[] = [
      `Batch "${batchId}" created with ${taskIds.length} tasks.`,
      `  - IDs: ${taskIds.join(', ')}`,
      `  - Parallelism: ${taskIds.length} simultaneous subagents`,
      `  - Plane run: ${planeRunId} — one worker per task, mission TTL ${batchTimeoutMs}ms (running in background)`,
    ];
    if (spawnReceipts.length) {
      lines.push('  - Spawn bindings:');
      lines.push(...spawnReceipts);
    }
    if (blockedInjections > 0) {
      lines.push(`  - Blocked ${blockedInjections} task(s) carrying injected instructions.`);
    }
    lines.push(`  - Live state: zavorth_delegate action=status task_id=${taskIds[0] ?? ''}`);
    return lines.join('\n');
  }

  private listTasks(): string {
    const taskIds = this.listAllTaskIds();
    if (taskIds.length === 0) return 'No delegated tasks.';

    const tasks: DelegatedTask[] = [];
    for (const id of taskIds) {
      const t = this.loadTask(id);
      if (t) tasks.push(t);
    }

    const byStatus = {
      pending: tasks.filter((t) => t.status === 'pending'),
      running: tasks.filter((t) => t.status === 'running'),
      completed: tasks.filter((t) => t.status === 'completed'),
      failed: tasks.filter((t) => t.status === 'failed'),
      cancelled: tasks.filter((t) => t.status === 'cancelled'),
    };

    const lines: string[] = [`Delegated tasks (${tasks.length} total):`];
    if (byStatus.pending.length) lines.push(`  ⏳ Pending: ${byStatus.pending.length}`);
    if (byStatus.running.length) lines.push(`  🔄 Running: ${byStatus.running.length}`);
    if (byStatus.completed.length) lines.push(`  ✅ Completed: ${byStatus.completed.length}`);
    if (byStatus.failed.length) lines.push(`  ❌ Failed: ${byStatus.failed.length}`);
    if (byStatus.cancelled.length) lines.push(`  🚫 Cancelled: ${byStatus.cancelled.length}`);

    for (const t of tasks.slice(0, 20)) {
      const icon = { pending: '⏳', running: '🔄', completed: '✅', failed: '❌', cancelled: '🚫' }[t.status];
      const batch = t.batch_id ? ` [batch:${t.batch_id}]` : '';
      lines.push(`  ${icon} [${t.id}] ${t.role} — ${t.task_description.slice(0, 60)}${batch}`);
    }

    return lines.join('\n');
  }

  private taskStatus(args: Record<string, unknown>): string {
    const taskId = String(args.task_id || '');
    if (!taskId) return 'Error: "task_id" is required.';

    const task = this.loadTask(taskId);
    if (!task) return `Error: task "${taskId}" not found.`;

    const lines: string[] = [
      `Task: ${task.id}`,
      `  - Description: ${task.task_description}`,
      `  - Role: ${task.role}`,
      `  - Status: ${task.status}`,
      `  - Parent: ${task.parent_id || 'none'}`,
      `  ? Children: ${task.children_ids.length > 0 ? task.children_ids.join(', ') : 'none'}`,
      `  - Batch: ${task.batch_id || 'none'}`,
      `  - Depth: ${task.current_depth}/${task.max_depth}`,
      `  - Timeout: ${task.timeout_ms}ms`,
      `  - Created: ${task.created_at}`,
      `  - Started: ${task.started_at || 'no'}`,
      `  - Completed: ${task.completed_at || 'no'}`,
    ];
    if (task.spawn) {
      lines.push(...this.formatSpawnReceipt(task.spawn));
    }

    if (task.plane_run_id) {
      const port = this.resolveSwarmPort();
      if (!port) {
        logger.warn('[Zavorth Delegate] Swarm Scale Plane port unavailable; reporting receipt-only status for a plane-backed task.', {
          taskId: task.id,
          planeRunId: task.plane_run_id,
        });
        lines.push(`  - Plane run: ${task.plane_run_id} (plane unreachable — receipt state only)`);
      } else {
        const fetched = this.fetchPlaneRun(port, task.plane_run_id);
        if (!fetched.ok) {
          return (fetched as { ok: false; failure: string }).failure;
        }
        const run = fetched.run;
        lines.push(`  - Plane run: ${run.runId} — status: ${run.status}`);
        for (const worker of run.agents) {
          const detail = worker.error
            ? ` — error: ${worker.error.slice(0, 160)}`
            : worker.summary
              ? ` — ${worker.summary.slice(0, 120)}`
              : '';
          lines.push(`  - Worker ${worker.agentId} (${worker.lane}): ${worker.status}${detail}`);
        }
        if (run.ledger) {
          lines.push(`  - Mission steps so far: ${run.ledger.usedSteps}/${run.ledger.maxSteps}`);
        }
      }
    }

    if (task.result) lines.push(`  - Result: ${task.result.slice(0, 200)}`);
    if (task.error) lines.push(`  - Error: ${task.error}`);
    return lines.join('\n');
  }

  private cancelTask(args: Record<string, unknown>): string {
    const taskId = String(args.task_id || '');
    if (!taskId) return 'Error: "task_id" is required.';

    const task = this.loadTask(taskId);
    if (!task) return `Error: task "${taskId}" not found.`;

    if (task.status === 'completed' || task.status === 'cancelled') {
      return `Error: task "${taskId}" is already in status "${task.status}".`;
    }

    let missionNote = '';
    if (task.plane_run_id) {
      const port = this.resolveSwarmPort();
      if (!port) {
        logger.warn('[Zavorth Delegate] Swarm Scale Plane port unavailable; cancelling the receipt only — the mission may still be running.', {
          taskId: task.id,
          planeRunId: task.plane_run_id,
        });
        missionNote = ' Swarm Scale plane unreachable: the mission may still be running.';
      } else {
        const cancelled = this.cancelPlaneRun(port, task.plane_run_id);
        if (!cancelled.ok) {
          return (cancelled as { ok: false; failure: string }).failure;
        }
        missionNote = ` Swarm plane mission ${cancelled.run.runId} cancelled (${cancelled.run.status}).`;
      }
    }

    task.status = 'cancelled';
    task.completed_at = new Date().toISOString();
    task.error = 'Cancelled by user.';
    this.saveTask(task);

    let cancelledChildren = 0;
    for (const childId of task.children_ids) {
      const child = this.loadTask(childId);
      if (child && child.status !== 'completed' && child.status !== 'cancelled') {
        child.status = 'cancelled';
        child.completed_at = new Date().toISOString();
        child.error = 'Cancelled (parent task cancelled).';
        this.saveTask(child);
        cancelledChildren++;
      }
    }

    return `Task "${taskId}" cancelled.${cancelledChildren > 0 ? ` ${cancelledChildren} child task(s) also cancelled.` : ''}${missionNote}`;
  }

  private cancelBatch(args: Record<string, unknown>): string {
    const batchId = String(args.batch_id || '');
    if (!batchId) return 'Error: "batch_id" is required.';

    const taskIds = this.listAllTaskIds();
    const planeRunIds = new Set<string>();
    let cancelled = 0;

    for (const id of taskIds) {
      const task = this.loadTask(id);
      if (task && task.batch_id === batchId && task.status !== 'completed' && task.status !== 'cancelled') {
        if (task.plane_run_id) {
          planeRunIds.add(task.plane_run_id);
        }
        task.status = 'cancelled';
        task.completed_at = new Date().toISOString();
        task.error = 'Cancelled (batch cancelled).';
        this.saveTask(task);
        cancelled++;
      }
    }

    let missionNote = '';
    if (planeRunIds.size > 0) {
      const port = this.resolveSwarmPort();
      if (!port) {
        logger.warn('[Zavorth Delegate] Swarm Scale Plane port unavailable; cancelling batch receipts only — the mission(s) may still be running.', {
          batchId,
          planeRunIds: Array.from(planeRunIds),
        });
        missionNote = ` Swarm Scale plane unreachable: ${planeRunIds.size} mission(s) may still be running.`;
      } else {
        const cancelledRuns: string[] = [];
        const failedRuns: string[] = [];
        for (const runId of planeRunIds) {
          const result = this.cancelPlaneRun(port, runId);
          if (result.ok) {
            cancelledRuns.push(result.run.runId);
          } else {
            logger.warn('[Zavorth Delegate] Batch mission cancel failed.', { batchId, runId, failure: (result as { ok: false; failure: string }).failure });
            failedRuns.push(runId);
          }
        }
        missionNote = ` ${cancelledRuns.length} plane mission(s) cancelled.`;
        if (failedRuns.length > 0) {
          missionNote += ` ${failedRuns.length} plane mission cancel(s) failed: ${failedRuns.join(', ')}.`;
        }
      }
    }

    return `Batch "${batchId}": ${cancelled} task(s) cancelled.${missionNote}`;
  }

  private taskResult(args: Record<string, unknown>): string {
    const taskId = String(args.task_id || '');
    if (!taskId) return 'Error: "task_id" is required.';

    const task = this.loadTask(taskId);
    if (!task) return `Error: task "${taskId}" not found.`;

    // Plane-backed tasks consult the live mission first: a background mission
    // may already carry a worker result even while the receipt still reads
    // 'pending'. Missing runs and read failures are honest typed failures.
    if (task.plane_run_id) {
      const port = this.resolveSwarmPort();
      if (!port) {
        logger.warn('[Zavorth Delegate] Swarm Scale Plane port unavailable; reporting receipt-only result for a plane-backed task.', {
          taskId: task.id,
          planeRunId: task.plane_run_id,
        });
      } else {
        const fetched = this.fetchPlaneRun(port, task.plane_run_id);
        if (!fetched.ok) {
          return (fetched as { ok: false; failure: string }).failure;
        }
        const run = fetched.run;
        const worker = run.agents.find((agent) => agent.agentId === taskId) ?? null;
        if (worker && worker.status === 'completed') {
          const liveResult = worker.output ?? worker.summary ?? null;
          if (liveResult) return liveResult;
        }
        if (worker && worker.status === 'failed') {
          return `Error: mission worker failed: ${worker.error ?? 'unknown error'}`;
        }
        if (worker && worker.status === 'cancelled') {
          return `Task "${taskId}" was cancelled.`;
        }
        return `Task "${taskId}" is still running (plane run ${run.runId}, status ${run.status}).`;
      }
    }

    if (task.status === 'pending') return `Task "${taskId}" is still pending.`;
    if (task.status === 'running') return `Task "${taskId}" is still running.`;
    if (task.status === 'failed') return `Task "${taskId}" failed: ${task.error}`;
    if (task.status === 'cancelled') return `Task "${taskId}" was cancelled.`;

    return task.result || 'Task completed but no result recorded.';
  }
}

/** Sleeps for the given milliseconds without keeping the process alive. */
function sleepUnref(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const unref = (timer as unknown as { unref?: () => void }).unref;
    if (typeof unref === 'function') {
      unref.call(timer as unknown as { unref: () => void });
    }
  });
}
