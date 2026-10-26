/**
 * Zavorth Scheduler Tool.
 * The single agent-facing surface over the unified governed scheduler
 * engine: listing, lifecycle control, instant dispatch, run history, metrics,
 * and the one-shot legacy importer â€” human and agent share the same commands.
 */

import fs from 'node:fs';
import { BaseTool } from './BaseTool.js';
import { Database } from '../../../shared/infrastructure/storage/Database.js';
import { SchedulerRunRepository } from '../../../shared/infrastructure/storage/SchedulerRunRepository.js';
import { resolveSchedulerEngineOnce } from '../../../../src/domain/execution/infrastructure/composition/SchedulerEngineComposition.js';
import { ScheduledTaskImportService, type ScheduledTaskImportEngine } from '../../../../src/domain/execution/application/services/ScheduledTaskImportService.js';
import type { ScheduledTask } from '../../../shared/infrastructure/storage/SchedulerRepository.js';
import type {
  ZavorthScheduledTaskRunRecord,
  ZavorthScheduledTaskRunSummary,
} from '../../../contracts/scheduler/ZavorthScheduledTaskContract.js';
import type { SchedulerService } from '../../../../src/domain/execution/application/services/SchedulerService.js';

export interface ZavorthSchedulerInput {
  action:
    | 'create'
    | 'list'
    | 'update'
    | 'delete'
    | 'run_now'
    | 'get_history'
    | 'get_metrics'
    | 'pause'
    | 'resume'
    | 'status'
    | 'import'
    | 'kill_switch'
    | 'freeze_scope'
    | 'unfreeze_scope';
  jobId?: string;
  name?: string;
  description?: string;
  prompt?: string;
  /** Free-form schedule: canonical JSON, cron expression, or natural language resolved by the LLM schedule resolver. */
  schedule?: string;
  /** Legacy structured schedule parameters (kept for agent compatibility). */
  scheduleKind?: 'cron' | 'every' | 'at';
  scheduleExpr?: string;
  enabled?: boolean;
  deliver?: string;
  webhookUrl?: string;
  /** File holding legacy cron-jobs records, or a directory holding the retired JSON scheduler store. */
  sourcePath?: string;
  /** Risk class recorded on the task and consumed by the dispatch gate. */
  riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  /** Scope tags a scope freeze can brake as a group. */
  scopeTags?: string[];
  /** When true, run_now previews the dispatch (budget, delivery) without executing it. */
  dryRun?: boolean;
  /** With get_history: return only dead-lettered (failed/timed_out) runs. */
  deadLetterOnly?: boolean;
  /** Scope tag for freeze_scope/unfreeze_scope. */
  scopeTag?: string;
  /** kill_switch: activate (default) or clear the engine-wide emergency brake. */
  killSwitchValue?: 'activate' | 'clear';
  /** Reason recorded on the kill-switch receipt. */
  reason?: string;
}

type SchedulerEngineLike = Pick<
  SchedulerService,
  | 'listTasks'
  | 'scheduleTaskAsync'
  | 'updateTask'
  | 'pauseTask'
  | 'resumeTask'
  | 'removeTask'
  | 'manualTrigger'
  | 'getTask'
  | 'findTaskByPrefix'
  | 'describeTaskRuntime'
  | 'describeSchedule'
  | 'getLastTickAt'
  | 'activateKillSwitch'
  | 'clearKillSwitch'
  | 'freezeScope'
  | 'unfreezeScope'
  | 'listFrozenScopes'
  | 'isKillSwitchActive'
>;

type RunRepositoryLike = Pick<SchedulerRunRepository, 'listRuns' | 'listDeadLetterRuns' | 'summarizeRuns'>;

export class ZavorthSchedulerTool extends BaseTool {
  public static readonly name = 'zavorth_scheduler';
  public static readonly description =
    'Manages recurring scheduled tasks on the governed scheduler engine: create, list, update, delete, pause, resume, run now, execution history, metrics, and one-shot legacy store imports.';

  public static readonly schema = {
    type: 'object' as const,
    properties: {
      action: {
        type: 'string',
        enum: [
          'create',
          'list',
          'update',
          'delete',
          'run_now',
          'get_history',
          'get_metrics',
          'pause',
          'resume',
          'status',
          'import',
          'kill_switch',
          'freeze_scope',
          'unfreeze_scope',
        ],
        description: 'Action to perform on the unified scheduler engine.',
      },
      jobId: {
        type: 'string',
        description: 'Task id (required for update, delete, run_now, get_history, pause, resume, status).',
      },
      name: {
        type: 'string',
        description: 'Human-readable name of the scheduled task.',
      },
      description: {
        type: 'string',
        description: 'Detailed purpose of the task.',
      },
      prompt: {
        type: 'string',
        description: 'The task prompt the agent executes on schedule.',
      },
      schedule: {
        type: 'string',
        description: 'Schedule as canonical JSON, a cron expression, an interval in milliseconds, or natural language resolved by the schedule resolver.',
      },
      scheduleKind: {
        type: 'string',
        enum: ['cron', 'every', 'at'],
        description: 'Legacy structured schedule kind (alternative to a free-form schedule).',
      },
      scheduleExpr: {
        type: 'string',
        description: 'Legacy structured schedule value ("0 9 * * *", "2h", "30m").',
      },
      enabled: {
        type: 'boolean',
        description: 'Whether the task is active (create/update).',
      },
      deliver: {
        type: 'string',
        description: 'Delivery channel for results (app, email, webhook, or a configured chat channel id).',
      },
      webhookUrl: {
        type: 'string',
        description: 'Webhook destination URL used when deliver is "webhook".',
      },
      sourcePath: {
        type: 'string',
        description: 'Legacy jobs.json file or scheduler store directory to import (action "import").',
      },
      dryRun: {
        type: 'boolean',
        description: 'With run_now: preview the dispatch (budget, delivery) without executing it.',
      },
      riskLevel: {
        type: 'string',
        enum: ['low', 'medium', 'high', 'critical'],
        description: 'Risk class recorded on the task; high and critical require an approval envelope before dispatch.',
      },
      scopeTags: {
        type: 'array',
        items: { type: 'string' },
        description: 'Scope tags a scope freeze can brake as a group.',
      },
      killSwitchValue: {
        type: 'string',
        enum: ['activate', 'clear'],
        description: 'With kill_switch: activate (default) or clear the engine-wide emergency brake.',
      },
      reason: {
        type: 'string',
        description: 'Reason recorded on the kill-switch receipt.',
      },
    },
    required: ['action'] as string[],
  };

  public readonly name = ZavorthSchedulerTool.name;
  public readonly description = ZavorthSchedulerTool.description;
  public readonly parameters = ZavorthSchedulerTool.schema;

  private readonly engine: SchedulerEngineLike;
  private readonly runRepository: RunRepositoryLike;

  constructor(deps: { engine?: SchedulerEngineLike; runRepository?: RunRepositoryLike } = {}) {
    super();
    this.engine = deps.engine || resolveSchedulerEngineOnce();
    this.runRepository = deps.runRepository || new SchedulerRunRepository(Database.getInstanceSync());
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    return this.executeOnEngine(args as unknown as ZavorthSchedulerInput);
  }

  public static async execute(input: ZavorthSchedulerInput): Promise<string> {
    const engine = resolveSchedulerEngineOnce();
    const tool = new ZavorthSchedulerTool({
      engine,
      runRepository: new SchedulerRunRepository(Database.getInstanceSync()),
    });
    return tool.executeOnEngine(input);
  }

  public async executeOnEngine(input: ZavorthSchedulerInput): Promise<string> {
    switch (input.action) {
      case 'create':
        return this.createTask(input);
      case 'list':
        return this.listTasks(input);
      case 'update':
        return this.updateTask(input);
      case 'delete':
        return this.deleteTask(input);
      case 'run_now':
        return this.runNow(input);
      case 'get_history':
        return this.getHistory(input);
      case 'get_metrics':
        return this.getMetrics();
      case 'pause':
        return this.pauseTask(input);
      case 'resume':
        return this.resumeTask(input);
      case 'status':
        return this.taskStatus(input);
      case 'import':
        return this.importLegacy(input);
      case 'kill_switch':
        return this.killSwitch(input);
      case 'freeze_scope':
        return this.freezeScope(input);
      case 'unfreeze_scope':
        return this.unfreezeScope(input);
      default:
        return JSON.stringify({
          status: 'error',
          message: `Unknown action: ${String(input.action)}`,
        });
    }
  }

  private async resolveScheduleInput(input: ZavorthSchedulerInput): Promise<string | null> {
    const freeForm = String(input.schedule || '').trim();
    if (freeForm) {
      return freeForm;
    }
    const kind = String(input.scheduleKind || '').trim().toLowerCase();
    const expr = String(input.scheduleExpr || '').trim();
    if (kind === 'cron' || (!kind && expr)) {
      return JSON.stringify({ kind: 'cron', cron: expr });
    }
    if (kind === 'every') {
      const intervalMs = /^\d+$/.test(expr) ? Number(expr) : parseHumanIntervalMs(expr);
      return intervalMs && intervalMs > 0
        ? JSON.stringify({ kind: 'interval', intervalMs })
        : null;
    }
    return null;
  }

  private async createTask(input: ZavorthSchedulerInput): Promise<string> {
    if (!input.prompt) {
      return JSON.stringify({
        status: 'error',
        message: 'prompt is required to create a scheduled task.',
      });
    }
    const schedule = await this.resolveScheduleInput(input);
    if (!schedule) {
      return JSON.stringify({
        status: 'error',
        message: 'A schedule is required: pass a cron expression, canonical JSON, natural language, or scheduleKind/scheduleExpr.',
      });
    }

    try {
      const task = await this.engine.scheduleTaskAsync(input.prompt, schedule, 'agent:zavorth_scheduler', {
        intentText: String(input.name || '').trim() || input.prompt,
        delivery: String(input.deliver || '').trim().toLowerCase() || 'app',
        deliveryTarget: String(input.webhookUrl || '').trim() || null,
        riskLevel: input.riskLevel ?? null,
        scopeTags: input.scopeTags ?? null,
      });
      if (input.enabled === false) {
        this.engine.pauseTask(task.id, 'created disabled via zavorth_scheduler');
      }
      return JSON.stringify({
        status: 'success',
        action: 'create',
        job: task,
        message: `Scheduled task "${task.intent_text}" created with ID ${task.id}. Next run: ${task.next_run}.`,
      });
    } catch (error: unknown) {
      return JSON.stringify({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private listTasks(input: ZavorthSchedulerInput): string {
    const tasks = this.engine.listTasks(true);
    const jobs = input.enabled === undefined
      ? tasks
      : tasks.filter((task) => (task.status === 'active') === Boolean(input.enabled));
    return JSON.stringify({
      status: 'success',
      action: 'list',
      total: jobs.length,
      jobs,
    });
  }

  private async updateTask(input: ZavorthSchedulerInput): Promise<string> {
    if (!input.jobId) {
      return JSON.stringify({
        status: 'error',
        message: 'jobId is required to update a scheduled task.',
      });
    }

    try {
      const schedule = await this.resolveScheduleInput(input);
      const task = await this.engine.updateTask(input.jobId, {
        command: input.prompt,
        intentText: input.name,
        schedule: schedule ?? null,
        delivery: input.deliver,
        deliveryTarget: input.webhookUrl,
      });
      if (!task) {
        return JSON.stringify({
          status: 'not_found',
          message: `Task '${input.jobId}' was not found.`,
        });
      }
      if (input.enabled !== undefined) {
        if (input.enabled) {
          this.engine.resumeTask(task.id);
        } else {
          this.engine.pauseTask(task.id, 'paused via zavorth_scheduler');
        }
      }
      return JSON.stringify({
        status: 'success',
        action: 'update',
        job: this.engine.getTask(task.id),
        message: `Task "${task.intent_text}" updated successfully.`,
      });
    } catch (error: unknown) {
      return JSON.stringify({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private deleteTask(input: ZavorthSchedulerInput): string {
    if (!input.jobId) {
      return JSON.stringify({
        status: 'error',
        message: 'jobId is required to delete a scheduled task.',
      });
    }
    const task = this.engine.getTask(input.jobId) || this.engine.findTaskByPrefix(input.jobId);
    if (!task) {
      return JSON.stringify({
        status: 'not_found',
        message: `Task '${input.jobId}' was not found.`,
      });
    }
    const deleted = this.engine.removeTask(task.id);
    return JSON.stringify({
      status: deleted ? 'success' : 'not_found',
      action: 'delete',
      jobId: task.id,
      message: deleted ? `Task '${task.id}' deleted.` : `Task '${task.id}' not found.`,
    });
  }

  private async runNow(input: ZavorthSchedulerInput): Promise<string> {
    if (!input.jobId) {
      return JSON.stringify({
        status: 'error',
        message: 'jobId is required to run a task immediately.',
      });
    }
    const dispatch = await this.engine.manualTrigger(input.jobId, { dryRun: input.dryRun === true });
    return JSON.stringify({
      status: dispatch.ok ? 'success' : 'error',
      action: 'run_now',
      dryRun: dispatch.dryRun === true ? true : undefined,
      runId: dispatch.runId,
      sessionId: dispatch.sessionId,
      message: dispatch.message,
    });
  }

  private getHistory(input: ZavorthSchedulerInput): string {
    const taskId = input.jobId
      ? (this.engine.getTask(input.jobId)?.id ?? this.engine.findTaskByPrefix(input.jobId)?.id ?? input.jobId)
      : undefined;
    const runs: ZavorthScheduledTaskRunRecord[] = input.deadLetterOnly
      ? this.runRepository.listDeadLetterRuns(taskId, 25)
      : this.runRepository.listRuns(taskId, 25);
    return JSON.stringify({
      status: 'success',
      action: 'get_history',
      jobId: input.jobId || 'all',
      deadLetterOnly: input.deadLetterOnly === true ? true : undefined,
      totalRuns: runs.length,
      runs,
    });
  }

  private getMetrics(): string {
    const tasks: ScheduledTask[] = this.engine.listTasks(true);
    const runs: ZavorthScheduledTaskRunSummary = this.runRepository.summarizeRuns();
    return JSON.stringify({
      status: 'success',
      action: 'get_metrics',
      metrics: {
        totalJobs: tasks.length,
        activeJobs: tasks.filter((task) => task.status === 'active').length,
        totalRuns: runs.totalRuns,
        successfulRuns: runs.successfulRuns,
        failedRuns: runs.failedRuns,
        runningRuns: runs.runningRuns,
        lastTickAt: this.engine.getLastTickAt(),
      },
    });
  }

  private pauseTask(input: ZavorthSchedulerInput): string {
    if (!input.jobId) {
      return JSON.stringify({
        status: 'error',
        message: 'jobId is required to pause a scheduled task.',
      });
    }
    const task = this.engine.pauseTask(input.jobId, 'paused via zavorth_scheduler');
    if (!task) {
      return JSON.stringify({
        status: 'not_found',
        message: `Task '${input.jobId}' was not found.`,
      });
    }
    return JSON.stringify({
      status: 'success',
      action: 'pause',
      job: task,
      message: `Task "${task.intent_text}" paused.`,
    });
  }

  private resumeTask(input: ZavorthSchedulerInput): string {
    if (!input.jobId) {
      return JSON.stringify({
        status: 'error',
        message: 'jobId is required to resume a scheduled task.',
      });
    }
    const task = this.engine.resumeTask(input.jobId);
    if (!task) {
      return JSON.stringify({
        status: 'not_found',
        message: `Task '${input.jobId}' was not found.`,
      });
    }
    return JSON.stringify({
      status: 'success',
      action: 'resume',
      job: task,
      message: `Task "${task.intent_text}" resumed. Next run: ${task.next_run}.`,
    });
  }

  private taskStatus(input: ZavorthSchedulerInput): string {
    if (!input.jobId) {
      return JSON.stringify({
        status: 'error',
        message: 'jobId is required to inspect a scheduled task.',
      });
    }
    const task = this.engine.getTask(input.jobId) || this.engine.findTaskByPrefix(input.jobId);
    if (!task) {
      return JSON.stringify({
        status: 'not_found',
        message: `Task '${input.jobId}' was not found.`,
      });
    }
    return JSON.stringify({
      status: 'success',
      action: 'status',
      job: task,
      runtime: this.engine.describeTaskRuntime(task),
      scheduleLabel: this.engine.describeSchedule(task.schedule),
    });
  }

  private killSwitch(input: ZavorthSchedulerInput): string {
    if (input.killSwitchValue === 'clear') {
      this.engine.clearKillSwitch('agent:zavorth_scheduler');
      return JSON.stringify({
        status: 'success',
        action: 'kill_switch',
        killSwitchActive: false,
        message: 'Kill switch cleared: scheduled dispatch resumes on the next tick.',
      });
    }

    this.engine.activateKillSwitch(input.reason ?? null, 'agent:zavorth_scheduler');
    return JSON.stringify({
      status: 'success',
      action: 'kill_switch',
      killSwitchActive: true,
      message: `Kill switch active: every scheduled dispatch is blocked. Reason: ${input.reason || 'not recorded'}.`,
    });
  }

  private freezeScope(input: ZavorthSchedulerInput): string {
    const scope = String(input.scopeTag || input.jobId || '').trim();
    if (!scope) {
      return JSON.stringify({
        status: 'error',
        message: 'A scope tag is required (pass jobId or scopeTag).',
      });
    }

    try {
      this.engine.freezeScope(scope, 'agent:zavorth_scheduler');
      return JSON.stringify({
        status: 'success',
        action: 'freeze_scope',
        scope,
        frozenScopes: this.engine.listFrozenScopes(),
        message: `Scope '${scope}' frozen: tagged tasks stop dispatching until unfrozen.`,
      });
    } catch (error: unknown) {
      return JSON.stringify({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private unfreezeScope(input: ZavorthSchedulerInput): string {
    const scope = String(input.scopeTag || input.jobId || '').trim();
    if (!scope) {
      return JSON.stringify({
        status: 'error',
        message: 'A scope tag is required (pass jobId or scopeTag).',
      });
    }

    this.engine.unfreezeScope(scope, 'agent:zavorth_scheduler');
    return JSON.stringify({
      status: 'success',
      action: 'unfreeze_scope',
      scope,
      frozenScopes: this.engine.listFrozenScopes(),
      message: `Scope '${scope}' unfrozen: tagged tasks dispatch again.`,
    });
  }

  private buildImportEngine(): ScheduledTaskImportEngine {
    return {
      scheduleTask: (command, schedule, userId, options) =>
        this.engine.scheduleTaskAsync(command, schedule, userId, {
          intentText: options?.intentText ?? null,
          delivery: options?.delivery ?? null,
          deliveryTarget: options?.deliveryTarget ?? null,
          riskLevel: options?.riskLevel ?? null,
          scopeTags: options?.scopeTags ?? null,
        }),
      pauseTask: (id, reason) => this.engine.pauseTask(id, reason ?? null),
    };
  }

  private async importLegacy(input: ZavorthSchedulerInput): Promise<string> {
    const sourcePath = String(input.sourcePath || '').trim();
    if (!sourcePath) {
      return JSON.stringify({
        status: 'error',
        message: 'sourcePath is required: a legacy jobs.json file or a scheduler store directory.',
      });
    }

    try {
      const importService = new ScheduledTaskImportService({ engine: this.buildImportEngine() });
      if (fs.existsSync(sourcePath) && fs.statSync(sourcePath).isDirectory()) {
        const separator = sourcePath.endsWith('/') || sourcePath.endsWith('\\') ? '' : '/';
        const jobsFile = `${sourcePath}${separator}jobs.json`;
        const runsFile = `${sourcePath}${separator}runs.json`;

        if (fs.existsSync(jobsFile)) {
          const result = await importService.importSchedulerStore({
            jobs: readJsonFile(jobsFile),
            runs: fs.existsSync(runsFile) ? readJsonFile(runsFile) : undefined,
            sourceLabel: sourcePath,
          });
          return JSON.stringify({ status: 'success', action: 'import', ...result });
        }

        // Retired autonomy plane stores one routine per JSON file beside a
        // _control.json; import those through the same single path.
        const routineFiles = fs
          .readdirSync(sourcePath)
          .filter(file => file.endsWith('.json') && file !== '_control.json')
          .sort();
        if (routineFiles.length === 0) {
          return JSON.stringify({
            status: 'error',
            message: `No jobs.json or routine files found in directory '${sourcePath}'.`,
          });
        }
        const result = await importService.importRoutineRecords({
          records: routineFiles.map(file => readJsonFile(`${sourcePath}${separator}${file}`)),
          sourceLabel: sourcePath,
        });
        return JSON.stringify({ status: 'success', action: 'import', ...result });
      }

      if (!fs.existsSync(sourcePath)) {
        return JSON.stringify({
          status: 'error',
          message: `Legacy store '${sourcePath}' does not exist.`,
        });
      }
      const result = await importService.importLegacyCronJobs({
        jobs: readJsonFile(sourcePath),
        sourceLabel: sourcePath,
      });
      return JSON.stringify({ status: 'success', action: 'import', ...result });
    } catch (error: unknown) {
      return JSON.stringify({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

function readJsonFile(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;
}

function parseHumanIntervalMs(expr: string): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*(h|m|s)$/i.exec(expr.trim().toLowerCase());
  if (!match) {
    return null;
  }
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  const unitMs = match[2] === 'h' ? 3_600_000 : match[2] === 'm' ? 60_000 : 1_000;
  return Math.round(value * unitMs);
}
