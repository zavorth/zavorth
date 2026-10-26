import * as http from 'http';
import { AutomationBlueprintService } from '../../execution/application/services/automation/AutomationBlueprintService.js';
import { globalResourceBudgetCoordinator } from '../../../application/resources/ResourceBudgetCoordinatorService.js';
import { resolveSchedulerEngineOnce } from '../../execution/infrastructure/composition/SchedulerEngineComposition.js';
import { createDefaultScheduledRunReplayService } from '../../workspace/application/ScheduledRunReplayService.js';
import { Database } from '../../../shared/infrastructure/storage/Database.js';
import { SchedulerRunRepository } from '../../../shared/infrastructure/storage/SchedulerRunRepository.js';
import type { ScheduledTask } from '../../../shared/infrastructure/storage/SchedulerRepository.js';
import type {
  ZavorthScheduledTaskRunRecord,
} from '../../../contracts/scheduler/ZavorthScheduledTaskContract.js';
import type { SchedulerService } from '../../execution/application/services/SchedulerService.js';
import type { ZavorthControlCoreRouteDeps } from './ZavorthControlCoreRouteService.js';
import type { ZavorthControlAuthService } from '../../security/application/ZavorthControlAuthService.js';

export type ZavorthControlRouteInput = {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  pathname: string;
  deps: ZavorthControlCoreRouteDeps;
};

type SchedulerEnginePort = Pick<
  SchedulerService,
  | 'listTasks'
  | 'getTask'
  | 'findTaskByPrefix'
  | 'scheduleTaskAsync'
  | 'updateTask'
  | 'pauseTask'
  | 'resumeTask'
  | 'removeTask'
  | 'manualTrigger'
  | 'parseSchedule'
  | 'describeSchedule'
>;

type SchedulerRunRepositoryPort = Pick<SchedulerRunRepository, 'listRuns' | 'listDeadLetterRuns'> & {
  getRunById?: (runId: string) => ZavorthScheduledTaskRunRecord | null;
};

type ReplayServicePort = {
  replayRun: (runId: string, input: { requestedBy?: string | null; mode?: 'replay' | 'requeue' }) => Promise<{
    ok: boolean;
    message: string;
    seededFromRunId: string;
    taskId: string | null;
    leaseId: string | null;
    runId: string | null;
    sessionId: string | null;
  }>;
};

type BlueprintCatalogPort = {
  listBlueprints: () => Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    prompt: string;
    defaultCron: string;
    fields: Array<{
      name: string;
      type: 'enum' | 'text' | 'time' | 'weekdays';
      label: string;
      default: string | null;
      options: string[];
      optional: boolean;
      strict: boolean;
      help: string;
    }>;
  }>;
  getBlueprint: (id: string) => {
    id: string;
    name: string;
    description: string;
    category: string;
    prompt: string;
    defaultCron: string;
    fields: Array<{
      name: string;
      type: 'enum' | 'text' | 'time' | 'weekdays';
      label: string;
      default: string | null;
      options: string[];
      optional: boolean;
      strict: boolean;
      help: string;
    }>;
  } | null;
  renderPrompt: (blueprint: { prompt: string; fields: Array<{ name: string; default: string | null }> }, values: Record<string, string>) => string;
};

type CronDeliveryTargetRow = {
  id: string;
  name: string;
  home_target_set: boolean;
  home_env_var: string | null;
};

type CronBudgetOverviewRow = {
  mode: string;
  frozen: boolean;
  dayKey: string;
  counters: Record<string, number>;
  limits: Record<string, number>;
  activeLeasesCount: number;
};

type SchedulerRouteContext = {
  engine: SchedulerEnginePort;
  runRepository: SchedulerRunRepositoryPort;
  blueprintService: BlueprintCatalogPort;
  listDeliveryTargets: () => CronDeliveryTargetRow[];
  budgetOverview: () => CronBudgetOverviewRow;
  replayService: ReplayServicePort;
};

const CRON_JOB_PATH_PATTERN = /^\/api\/cron\/jobs\/([^/]+)$/;
const CRON_JOB_ACTION_PATTERN = /^\/api\/cron\/jobs\/([^/]+)\/(pause|resume|trigger|runs)$/;
const CRON_RUN_REPLAY_PATTERN = /^\/api\/cron\/jobs\/([^/]+)\/runs\/([^/]+)\/replay$/;
const CRON_BLUEPRINTS_INSTANTIATE_PATH = '/api/cron/blueprints/instantiate';

/**
 * Serves the retired desktop cron REST contract from the unified scheduler
 * engine. The desktop keeps its client code byte-for-byte: same paths, same
 * snake_case job rows, same response envelopes — now backed by the governed
 * engine with real run records. Rows also carry the additive fields the
 * engine knows (run status, duration, delivery, dead-letter count, budget
 * overview) so newer clients color the timeline and meter the allowance
 * without a second surface.
 */
export class ZavorthControlSchedulerRoutes {
  private readonly context: SchedulerRouteContext;

  constructor(context: Partial<SchedulerRouteContext> = {}) {
    this.context = {
      engine: context.engine || resolveSchedulerEngineOnce(),
      runRepository: context.runRepository || new SchedulerRunRepository(Database.getInstanceSync()),
      blueprintService: context.blueprintService || adaptAutomationBlueprintService(),
      listDeliveryTargets: context.listDeliveryTargets || defaultDeliveryTargets,
      budgetOverview: context.budgetOverview || defaultBudgetOverview,
      replayService: context.replayService || createDefaultScheduledRunReplayService(),
    };
  }

  public async handleRequest(input: ZavorthControlRouteInput): Promise<boolean | null> {
    const { req, res, url, pathname, deps } = input;

    if (!pathname.startsWith('/api/cron')) {
      return null;
    }

    if (!this.isAuthorized(req, deps)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }

    if (pathname === '/api/cron/jobs' && req.method === 'GET') {
      const tasks = this.context.engine.listTasks(true);
      deps.writeJson(res, tasks.map((task) => this.toCronJobRow(task)), 200);
      return true;
    }

    if (pathname === '/api/cron/jobs' && req.method === 'POST') {
      const body = await deps.readJsonBody(req);
      const prompt = String(body.prompt || '').trim();
      const schedule = String(body.schedule || '').trim();
      if (!prompt || !schedule) {
        deps.writeJson(res, { ok: false, error: 'prompt and schedule are required.' }, 400);
        return true;
      }
      try {
        const task = await this.context.engine.scheduleTaskAsync(prompt, schedule, 'operator:cron-rest', {
          intentText: String(body.name || '').trim() || prompt,
          delivery: String(body.deliver || '').trim().toLowerCase() || 'app',
        });
        deps.writeJson(res, this.toCronJobRow(task), 201);
      } catch (error: unknown) {
        deps.writeJson(res, {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }, 400);
      }
      return true;
    }

    if (pathname === '/api/cron/delivery-targets' && req.method === 'GET') {
      deps.writeJson(res, { targets: this.context.listDeliveryTargets() }, 200);
      return true;
    }

    if (pathname === '/api/cron/budget' && req.method === 'GET') {
      deps.writeJson(res, this.context.budgetOverview(), 200);
      return true;
    }

    if (pathname === '/api/cron/blueprints' && req.method === 'GET') {
      deps.writeJson(res, {
        blueprints: this.context.blueprintService.listBlueprints().map((blueprint) => ({
          key: blueprint.id,
          title: blueprint.name,
          description: blueprint.description,
          category: blueprint.category,
          tags: [],
          fields: blueprint.fields,
          default_cron: blueprint.defaultCron,
        })),
      }, 200);
      return true;
    }

    if (pathname === CRON_BLUEPRINTS_INSTANTIATE_PATH && req.method === 'POST') {
      const body = await deps.readJsonBody(req);
      const blueprint = this.context.blueprintService.getBlueprint(String(body.blueprint || '').trim());
      if (!blueprint) {
        deps.writeJson(res, { ok: false, error: 'Unknown automation blueprint.' }, 404);
        return true;
      }
      const values = (body.values && typeof body.values === 'object' ? body.values : {}) as Record<string, string>;
      const prompt = this.context.blueprintService.renderPrompt(blueprint, values);
      const task = await this.context.engine.scheduleTaskAsync(
        prompt,
        blueprint.defaultCron,
        'operator:cron-rest',
        { intentText: blueprint.name },
      );
      deps.writeJson(res, this.toCronJobRow(task), 201);
      return true;
    }

    const replayMatch = CRON_RUN_REPLAY_PATTERN.exec(pathname);
    if (replayMatch && req.method === 'POST') {
      const [, requestedJobId, requestedRunId] = replayMatch;
      const run = this.context.runRepository.getRunById?.(decodeURIComponent(requestedRunId)) ?? null;
      if (!run || run.taskId !== decodeURIComponent(requestedJobId)) {
        deps.writeJson(res, { ok: false, error: `Run '${requestedRunId}' was not found.` }, 404);
        return true;
      }
      const replayed = await this.context.replayService.replayRun(run.id, {
        requestedBy: 'operator:cron-rest',
      });
      deps.writeJson(res, {
        ok: replayed.ok,
        message: replayed.message,
        seeded_from_run_id: replayed.seededFromRunId,
        run_id: replayed.runId,
        session_id: replayed.sessionId,
        lease_id: replayed.leaseId,
      }, replayed.ok ? 201 : 409);
      return true;
    }

    const actionMatch = CRON_JOB_ACTION_PATTERN.exec(pathname);
    if (actionMatch && req.method === 'POST') {
      const [, requestedId, action] = actionMatch;
      const task = this.resolveTask(requestedId);
      if (!task) {
        deps.writeJson(res, { ok: false, error: `Scheduled task '${requestedId}' not found.` }, 404);
        return true;
      }
      if (action === 'pause') {
        const paused = this.context.engine.pauseTask(task.id, 'paused from the cron surface');
        deps.writeJson(res, this.toCronJobRow(paused ?? task), 200);
        return true;
      }
      if (action === 'resume') {
        const resumed = this.context.engine.resumeTask(task.id);
        deps.writeJson(res, this.toCronJobRow(resumed ?? task), 200);
        return true;
      }
      const dispatch = await this.context.engine.manualTrigger(task.id);
      if (!dispatch.ok) {
        deps.writeJson(res, { ok: false, error: dispatch.message }, 409);
        return true;
      }
      deps.writeJson(res, this.toCronJobRow(this.resolveTask(task.id) ?? task), 200);
      return true;
    }

    if (actionMatch && actionMatch[2] === 'runs' && req.method === 'GET') {
      const [, requestedId] = actionMatch;
      const task = this.resolveTask(requestedId);
      if (!task) {
        deps.writeJson(res, { ok: false, error: `Scheduled task '${requestedId}' not found.` }, 404);
        return true;
      }
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 20)));
      const runs = this.context.runRepository.listRuns(task.id, limit);
      deps.writeJson(res, { runs: runs.map((run) => this.toSessionInfoRow(run, task)) }, 200);
      return true;
    }

    const jobMatch = CRON_JOB_PATH_PATTERN.exec(pathname);
    if (jobMatch) {
      const requestedId = decodeURIComponent(jobMatch[1]).trim();
      const task = this.resolveTask(requestedId);

      if (req.method === 'GET') {
        if (!task) {
          deps.writeJson(res, { ok: false, error: `Scheduled task '${requestedId}' not found.` }, 404);
          return true;
        }
        deps.writeJson(res, this.toCronJobRow(task), 200);
        return true;
      }

      if (req.method === 'PUT') {
        if (!task) {
          deps.writeJson(res, { ok: false, error: `Scheduled task '${requestedId}' not found.` }, 404);
          return true;
        }
        const body = await deps.readJsonBody(req);
        const updates = (body.updates && typeof body.updates === 'object' ? body.updates : body) as Record<string, unknown>;
        try {
          const updated = await this.context.engine.updateTask(task.id, {
            command: typeof updates.prompt === 'string' ? updates.prompt : null,
            intentText: typeof updates.name === 'string' ? updates.name : null,
            schedule: typeof updates.schedule === 'string' ? updates.schedule : null,
            delivery: typeof updates.deliver === 'string' ? updates.deliver : null,
          });
          if (typeof updates.enabled === 'boolean' && updated) {
            if (updates.enabled) {
              this.context.engine.resumeTask(updated.id);
            } else {
              this.context.engine.pauseTask(updated.id, 'disabled from the cron surface');
            }
          }
          deps.writeJson(res, this.toCronJobRow(this.resolveTask(task.id) ?? updated ?? task), 200);
        } catch (error: unknown) {
          deps.writeJson(res, {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          }, 400);
        }
        return true;
      }

      if (req.method === 'DELETE') {
        if (!task) {
          deps.writeJson(res, { ok: false, error: `Scheduled task '${requestedId}' not found.` }, 404);
          return true;
        }
        const removed = this.context.engine.removeTask(task.id);
        deps.writeJson(res, { ok: removed }, removed ? 200 : 404);
        return true;
      }
    }

    deps.writeJson(res, { ok: false, error: `Route ${req.method} ${pathname} not found` }, 404);
    return true;
  }

  private resolveTask(requestedId: string): ScheduledTask | null {
    return this.context.engine.getTask(requestedId)
      || this.context.engine.findTaskByPrefix(requestedId)
      || null;
  }

  private isAuthorized(req: http.IncomingMessage, deps: ZavorthControlCoreRouteDeps): boolean {
    const authService = deps.authService as Pick<ZavorthControlAuthService, 'validate'> | undefined;
    if (!authService) {
      return true;
    }
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (bearer && authService.validate(bearer)) {
      return true;
    }
    const headerToken = String(req.headers['x-zavorth-api-token'] || '').trim();
    return Boolean(headerToken) && authService.validate(headerToken);
  }

  private toCronJobRow(task: ScheduledTask): Record<string, unknown> {
    const parsed = this.context.engine.parseSchedule(task.schedule);
    const lastError = String(task.last_error || '').trim();
    const deadLetterCount = this.context.runRepository.listDeadLetterRuns(task.id, 500).length;

    return {
      id: task.id,
      name: task.intent_text || task.command,
      prompt: task.command,
      script: null,
      schedule: {
        kind: parsed?.kind ?? null,
        expr: parsed?.cron ?? (parsed?.normalized ?? task.schedule),
        display: this.context.engine.describeSchedule(task.schedule),
      },
      schedule_display: this.context.engine.describeSchedule(task.schedule),
      enabled: task.status === 'active',
      state: task.status,
      paused_reason: task.paused_reason ?? null,
      last_error: lastError || null,
      last_run_at: task.last_run,
      next_run_at: task.next_run,
      deliver: task.delivery ?? null,
      model: null,
      provider: null,
      no_agent: false,
      dead_letter_count: deadLetterCount,
    };
  }

  /**
   * Projects a scheduler run into the session-shaped row the desktop's run
   * timeline already renders. Sessions linked by the run keep their real
   * session id; runs without an agent session surface the run id so the row
   * stays deep-diveable once the session exists. The additive fields the
   * engine owns (status, duration, delivery, error) ride along so newer
   * clients can paint real outcomes without a second endpoint.
   */
  private toSessionInfoRow(run: ZavorthScheduledTaskRunRecord, task: ScheduledTask): Record<string, unknown> {
    const startedAtMs = Date.parse(run.startedAt);
    const lastActiveMs = run.completedAt ? Date.parse(run.completedAt) : startedAtMs;

    return {
      id: run.sessionId ?? run.id,
      archived: false,
      cwd: null,
      ended_at: run.completedAt ? lastActiveMs : null,
      git_branch: null,
      git_repo_root: null,
      input_tokens: 0,
      output_tokens: 0,
      is_active: run.status === 'running',
      last_active: lastActiveMs,
      message_count: 0,
      model: null,
      output_preview: run.output ?? run.error ?? null,
      parent_session_id: null,
      pinned: false,
      preview: run.output ?? run.error ?? null,
      source: 'scheduled',
      started_at: startedAtMs,
      title: task.intent_text || task.command,
      tool_call_count: 0,
      unread: false,
      run_id: run.id,
      run_status: run.status,
      duration_ms: run.durationMs,
      delivery_status: run.deliveryStatus,
      retry_attempt: run.retryAttempt,
      error: run.error,
    };
  }
}

function defaultDeliveryTargets(): CronDeliveryTargetRow[] {
  return [
    {
      id: 'local',
      name: 'Local',
      home_target_set: true,
      home_env_var: null,
    },
  ];
}

function defaultBudgetOverview(): CronBudgetOverviewRow {
  return globalResourceBudgetCoordinator.getUnifiedOverview();
}

/**
 * Adapts the static blueprint service to the route's structural port — the
 * service's renderPrompt takes its own blueprint type (contravariance-safe).
 */
function adaptAutomationBlueprintService(): BlueprintCatalogPort {
  return {
    listBlueprints: () => AutomationBlueprintService.listBlueprints(),
    getBlueprint: (id: string) => AutomationBlueprintService.getBlueprint(id),
    renderPrompt: (blueprint, values) =>
      AutomationBlueprintService.renderPrompt(blueprint as Parameters<typeof AutomationBlueprintService.renderPrompt>[0], values),
  };
}
