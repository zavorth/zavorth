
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

type DelegatedTask = {
  id: string;
  task_description: string;
  role: 'orchestrator' | 'leaf' | 'researcher' | 'executor' | 'reviewer';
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
};

const ROLE_TASK_KIND: Record<DelegatedTask['role'], { kind: string; subtype?: string }> = {
  orchestrator: { kind: 'code' },
  leaf: { kind: 'code' },
  researcher: { kind: 'research' },
  executor: { kind: 'code' },
  reviewer: { kind: 'code', subtype: 'review' },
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
        description: "Subagent role: 'orchestrator', 'leaf', 'researcher', 'executor', 'reviewer'. Default: 'leaf'.",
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

  constructor(options?: { storageDir?: string; taskRouteService?: TaskRouteService }) {
    super();
    this.storageDir = options?.storageDir || path.join(process.cwd(), 'data', 'runtime', 'delegation');
    if (options?.taskRouteService) {
      this.taskRouteService = options.taskRouteService;
    }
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
        case 'delegate': return this.delegate(args);
        case 'delegate_batch': return this.delegateBatch(args);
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
    } catch {
      // Routes optional if store unavailable.
    }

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

  private delegate(args: Record<string, unknown>): string {
    const taskDescription = String(args.task_description || '');
    if (!taskDescription) return 'Error: "task_description" is required.';
    const injectionBlock = this.blockInjectedDelegation(taskDescription);
    if (injectionBlock) return injectionBlock;

    const role = String(args.role || 'leaf') as DelegatedTask['role'];
    const validRoles = ['orchestrator', 'leaf', 'researcher', 'executor', 'reviewer'];
    if (!validRoles.includes(role)) {
      return `Error: invalid role "${role}". Use: ${validRoles.join(', ')}.`;
    }

    const spawnParse = this.parseSpawnRequest(args);
    if (!spawnParse.ok) {
      return spawnParse.error;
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

    const taskId = this.generateTaskId();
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
    };

    if (parentId && parent) {
      parent.children_ids.push(taskId);
      this.saveTask(parent);
    }

    this.saveTask(task);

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
        `  - Estimated cost: $${plan.estimatedCostUsd.toFixed(4)}`,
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

  private delegateBatch(args: Record<string, unknown>): string {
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

    for (const t of tasks) {
      if (!t.task_description) continue;
      if (this.blockInjectedDelegation(t.task_description)) {
        blockedInjections += 1;
        continue;
      }

      const validRoles = ['orchestrator', 'leaf', 'researcher', 'executor', 'reviewer'];
      const taskRole = (t.role as DelegatedTask['role']) || 'leaf';
      if (!validRoles.includes(taskRole)) continue;

      const spawnParse = this.parseSpawnRequest({
        provider: t.provider,
        model: t.model,
        effort: t.effort,
      });
      if (!spawnParse.ok) {
        return spawnParse.error;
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
      this.saveTask(task);
      taskIds.push(taskId);
      spawnReceipts.push(`  - ${taskId}: ${spawn.resolved.provider || '(runtime default)'}/${spawn.resolved.model || '(runtime default)'} (source: ${spawn.resolved.source})`);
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

    return `Task "${taskId}" cancelled.${cancelledChildren > 0 ? ` ${cancelledChildren} child task(s) also cancelled.` : ''}`;
  }

  private cancelBatch(args: Record<string, unknown>): string {
    const batchId = String(args.batch_id || '');
    if (!batchId) return 'Error: "batch_id" is required.';

    const taskIds = this.listAllTaskIds();
    let cancelled = 0;

    for (const id of taskIds) {
      const task = this.loadTask(id);
      if (task && task.batch_id === batchId && task.status !== 'completed' && task.status !== 'cancelled') {
        task.status = 'cancelled';
        task.completed_at = new Date().toISOString();
        task.error = 'Cancelled (batch cancelled).';
        this.saveTask(task);
        cancelled++;
      }
    }

    return `Batch "${batchId}": ${cancelled} task(s) cancelled.`;
  }

  private taskResult(args: Record<string, unknown>): string {
    const taskId = String(args.task_id || '');
    if (!taskId) return 'Error: "task_id" is required.';

    const task = this.loadTask(taskId);
    if (!task) return `Error: task "${taskId}" not found.`;

    if (task.status === 'pending') return `Task "${taskId}" is still pending.`;
    if (task.status === 'running') return `Task "${taskId}" is still running.`;
    if (task.status === 'failed') return `Task "${taskId}" failed: ${task.error}`;
    if (task.status === 'cancelled') return `Task "${taskId}" was cancelled.`;

    return task.result || 'Task completed but no result recorded.';
  }
}
