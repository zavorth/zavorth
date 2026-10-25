import { resolveSchedulerEngineOnce } from '../../../src/domain/execution/infrastructure/composition/SchedulerEngineComposition.js';
import type { ScheduledTask } from '../../storage/SchedulerRepository.js';
import type { SchedulerService } from '../../../src/domain/execution/application/services/SchedulerService.js';

type CronManageEngine = Pick<
  SchedulerService,
  | 'listTasks'
  | 'getTask'
  | 'findTaskByPrefix'
  | 'scheduleTaskAsync'
  | 'pauseTask'
  | 'resumeTask'
  | 'removeTask'
>;

/**
 * cron.manage — the declared RPC surface over the unified scheduler engine.
 * Tasks are addressed by name (or id), matching the legacy gateway contract
 * the desktop's RoutinesPane already speaks; the response keeps the
 * CronManageResult shape so no consumer changes form.
 */
export async function handleCronManage(
  params: Record<string, unknown>,
  deps: {
    getUserId: () => string;
    engine?: CronManageEngine;
  },
): Promise<Record<string, unknown>> {
  const engine = deps.engine || resolveSchedulerEngineOnce();
  const action = String(params.action || '').trim().toLowerCase();
  const name = String(params.name || '').trim();

  const includeDisabled = ['true', '1', 'yes'].includes(String(params.include_disabled || '').trim().toLowerCase());
  const scopedProfile = String(params.profile || '').trim() || null;

  try {
    if (action === 'list') {
      const tasks = engine.listTasks(true);
      const jobs = (includeDisabled ? tasks : tasks.filter((task) => task.status === 'active'))
        .map(taskToCronJobRow);
      return {
        success: true,
        jobs,
        count: jobs.length,
        ...(scopedProfile ? { scoped: scopedProfile } : {}),
      };
    }

    if (action === 'add') {
      const prompt = String(params.prompt || '').trim();
      const schedule = String(params.schedule || '').trim();
      if (!prompt || !schedule) {
        return { success: false, error: 'cron.manage add requires name, schedule, and prompt.' };
      }
      const deliver = String(params.deliver || '').trim().toLowerCase() || 'app';
      const task = await engine.scheduleTaskAsync(prompt, schedule, deps.getUserId(), {
        intentText: name || prompt,
        delivery: deliver,
      });
      const warnings: string[] = [];
      if (params.repeat !== undefined && String(params.repeat || '').trim() !== '' && String(params.repeat) !== '0') {
        warnings.push('repeat is not supported: tasks are recurring until paused or removed.');
      }
      return {
        success: true,
        job_id: task.id,
        name: task.intent_text || null,
        schedule: task.schedule,
        deliver: task.delivery || null,
        next_run_at: task.next_run,
        job: taskToCronJobRow(task),
        ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
      };
    }

    if (!['remove', 'pause', 'resume'].includes(action)) {
      return { success: false, error: `Unknown cron.manage action '${action}'. Use list, add, remove, pause, or resume.` };
    }

    if (!name) {
      return { success: false, error: `cron.manage ${action} requires a task name.` };
    }

    const task = findTaskByNameOrId(engine, name);
    if (!task) {
      return { success: false, error: `No scheduled task named '${name}' was found.` };
    }

    if (action === 'remove') {
      const removed = engine.removeTask(task.id);
      return removed
        ? {
          success: true,
          removed_job: {
            id: task.id,
            name: task.intent_text || task.command,
            schedule: task.schedule,
          },
        }
        : { success: false, error: `Task '${name}' could not be removed.` };
    }

    if (action === 'pause') {
      const paused = engine.pauseTask(task.id, 'paused via cron.manage');
      return paused ? { success: true, job: taskToCronJobRow(paused) } : { success: false, error: `Task '${name}' could not be paused.` };
    }

    if (action === 'resume') {
      const resumed = engine.resumeTask(task.id);
      return resumed ? { success: true, job: taskToCronJobRow(resumed) } : { success: false, error: `Task '${name}' could not be resumed.` };
    }

    return { success: false, error: `Unknown cron.manage action '${action}'. Use list, add, remove, pause, or resume.` };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function findTaskByNameOrId(
  engine: CronManageEngine,
  name: string,
): ScheduledTask | null {
  const byId = engine.getTask(name) || engine.findTaskByPrefix(name);
  if (byId) {
    return byId;
  }
  const normalized = name.trim().toLowerCase();
  return engine
    .listTasks(true)
    .find((task) => (String(task.intent_text || '').trim().toLowerCase() === normalized)
      || (String(task.command || '').trim().toLowerCase() === normalized)) || null;
}

function taskToCronJobRow(task: ScheduledTask): Record<string, unknown> {
  return {
    job_id: task.id,
    name: task.intent_text || task.command,
    prompt_preview: String(task.command || '').slice(0, 80),
    schedule: task.schedule,
    next_run_at: task.next_run,
    last_run_at: task.last_run,
    last_status: task.last_status ?? null,
    last_error: task.last_error ?? null,
    enabled: task.status === 'active',
    state: task.status,
    paused_reason: task.paused_reason ?? null,
    deliver: task.delivery ?? null,
    model: null,
    provider: null,
    no_agent: null,
  };
}
