import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import { getI18nService } from '../../../../../i18n/ZavorthI18nService.js';
import { Database } from '../../../../../shared/infrastructure/storage/Database.js';
import { SchedulerRunRepository } from '../../../../../shared/infrastructure/storage/SchedulerRunRepository.js';
import { resolveSchedulerEngineOnce } from '../../../../../../src/domain/execution/infrastructure/composition/SchedulerEngineComposition.js';
import {
  createDefaultScheduledRunReplayService,
  ScheduledRunReplayService,
} from '../../../../workspace/application/ScheduledRunReplayService.js';
import type { SchedulerService } from '../../../../../../src/domain/execution/application/services/SchedulerService.js';
import { ServiceRegistry } from '../../../../../bootstrap/ServiceRegistry.js';
import { UnifiedSchedulerBrakeToken } from '../../../../../bootstrap/unifiedSchedulerBrakeToken.js';
import type { UnifiedSchedulerBrakeService } from '../../../../../../src/domain/execution/application/services/scheduler/UnifiedSchedulerBrakeService.js';

export interface AutomationSchedulerCommandArgs {
  readonly action?:
    | 'pause'
    | 'resume'
    | 'trigger'
    | 'dry_run'
    | 'replay'
    | 'requeue'
    | 'list'
    | 'dead_letter'
    | 'kill_switch'
    | 'clear_kill_switch'
    | 'freeze_scope'
    | 'unfreeze_scope';
  readonly jobId?: string;
  readonly runId?: string;
  readonly requestedBy?: string;
  readonly scopeTag?: string;
  readonly reason?: string;
  readonly [key: string]: unknown;
}

export type AutomationSchedulerCommandDeps = {
  readonly engine: Pick<
    SchedulerService,
    | 'listTasks'
    | 'pauseTask'
    | 'resumeTask'
    | 'manualTrigger'
    | 'activateKillSwitch'
    | 'clearKillSwitch'
    | 'freezeScope'
    | 'unfreezeScope'
    | 'listFrozenScopes'
  >;
  readonly runRepository: Pick<SchedulerRunRepository, 'listDeadLetterRuns'>;
  readonly replay: Pick<ScheduledRunReplayService, 'replayRun'>;
  readonly unifiedBrake?: Pick<UnifiedSchedulerBrakeService, 'engageAll' | 'releaseAll' | 'status'>;
};

let cachedDefaultDeps: AutomationSchedulerCommandDeps | null = null;

function buildDefaultDeps(): AutomationSchedulerCommandDeps {
  return {
    engine: resolveSchedulerEngineOnce(),
    runRepository: new SchedulerRunRepository(Database.getInstanceSync()),
    replay: createDefaultScheduledRunReplayService(),
    unifiedBrake: ServiceRegistry.has(UnifiedSchedulerBrakeToken)
      ? ServiceRegistry.get(UnifiedSchedulerBrakeToken)
      : undefined,
  };
}

/**
 * The universal scheduled-task command: the same pause/resume/trigger/replay/
 * requeue actions for humans and agents, over the same governed engine the
 * REST and RPC surfaces use. Dry-run previews without spending; replay and
 * requeue mint an approval lease before the dispatch and leave receipts in
 * the one proof ledger. Default wiring resolves lazily on first execution so
 * importing the descriptor never opens a database.
 */
export function createAutomationSchedulerCommandDescriptor(
  deps?: AutomationSchedulerCommandDeps,
): UniversalCommandDescriptor<AutomationSchedulerCommandArgs, unknown> {
  const resolveDeps = (): AutomationSchedulerCommandDeps =>
    deps ?? (cachedDefaultDeps ??= buildDefaultDeps());
  return {
    id: 'automation.scheduler',
    name: 'Scheduled Task Control',
    description: 'Pauses, resumes, triggers, previews, replays, or requeues recurring scheduled tasks on the governed engine.',
    toolName: 'manage_scheduled_tasks',
    slashAliases: ['/automation', '/sched', 'automation', 'sched'],
    group: 'general',
    riskLevel: 'safe_mutation',
    requiresApproval: false,
    policyTags: ['automation', 'scheduler', 'governance', 'leases'],
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: 'The scheduler action: pause, resume, trigger, dry_run (preview), replay, requeue (dead-letter only), list, dead_letter, kill_switch, clear_kill_switch, freeze_scope, or unfreeze_scope.',
          enum: [
            'pause',
            'resume',
            'trigger',
            'dry_run',
            'replay',
            'requeue',
            'list',
            'dead_letter',
            'kill_switch',
            'clear_kill_switch',
            'freeze_scope',
            'unfreeze_scope'
          ],
        },
        jobId: {
          type: 'string',
          description: 'Task id (or id prefix) for pause, resume, trigger, and dry_run.',
        },
        runId: {
          type: 'string',
          description: 'Run id to replay or requeue; the new run is seeded from it.',
        },
        requestedBy: {
          type: 'string',
          description: 'Operator identity recorded on replay leases and receipts.',
        },
        scopeTag: {
          type: 'string',
          description: 'Scope tag to freeze or unfreeze as a group brake.',
        },
        reason: {
          type: 'string',
          description: 'Reason recorded on the kill-switch receipt.',
        },
      },
      required: ['action'],
    },
    execute: async (
      args: AutomationSchedulerCommandArgs,
      context?: CommandExecutionContext,
    ): Promise<CommandExecutionResult<unknown>> => {
      const i18n = getI18nService();
      const d = resolveDeps();
      const action = args.action || 'list';
      const requestedBy = String(args.requestedBy || context?.userId || 'operator');

      if (action === 'pause' || action === 'resume') {
        const jobId = String(args.jobId || '').trim();
        if (!jobId) {
          return {
            success: false,
            message: i18n.t('commands.scheduler.job_required', {
              fallback: `A jobId is required to ${action} a scheduled task.`,
              vars: { action },
            }),
            error: 'MISSING_JOB_ID',
          };
        }
        const task = action === 'pause'
          ? d.engine.pauseTask(jobId, `paused via universal command by ${requestedBy}`)
          : d.engine.resumeTask(jobId);
        if (!task) {
          return {
            success: false,
            message: i18n.t('commands.scheduler.task_not_found', {
              fallback: `No scheduled task matching '${jobId}' was found.`,
              vars: { jobId },
            }),
            error: 'TASK_NOT_FOUND',
          };
        }
        return {
          success: true,
          message: i18n.t(`commands.scheduler.${action === 'pause' ? 'paused' : 'resumed'}`, {
            fallback: `Task ${task.intent_text || task.id} ${action === 'pause' ? 'paused' : 'resumed'}.`,
            vars: { task: String(task.intent_text || task.id) },
          }),
          data: { taskId: task.id, status: task.status },
        };
      }

      if (action === 'trigger' || action === 'dry_run') {
        const jobId = String(args.jobId || '').trim();
        if (!jobId) {
          return {
            success: false,
            message: i18n.t('commands.scheduler.job_required', {
              fallback: `A jobId is required to ${action} a scheduled task.`,
              vars: { action },
            }),
            error: 'MISSING_JOB_ID',
          };
        }
        const dispatch = await d.engine.manualTrigger(jobId, { dryRun: action === 'dry_run' });
        return {
          success: dispatch.ok,
          message: dispatch.message,
          data: {
            dryRun: action === 'dry_run' || undefined,
            runId: dispatch.runId,
            sessionId: dispatch.sessionId,
          },
        };
      }

      if (action === 'replay' || action === 'requeue') {
        const runId = String(args.runId || '').trim();
        if (!runId) {
          return {
            success: false,
            message: i18n.t('commands.scheduler.run_required', {
              fallback: `A runId is required to ${action} a scheduled run.`,
              vars: { action },
            }),
            error: 'MISSING_RUN_ID',
          };
        }
        const outcome = await d.replay.replayRun(runId, {
          requestedBy,
          mode: action === 'requeue' ? 'requeue' : 'replay',
        });
        return {
          success: outcome.ok,
          message: outcome.message,
          data: {
            seededFromRunId: outcome.seededFromRunId,
            newRunId: outcome.runId,
            sessionId: outcome.sessionId,
            leaseId: outcome.leaseId,
          },
        };
      }

      if (action === 'kill_switch') {
        if (d.unifiedBrake) {
          const outcome = d.unifiedBrake.engageAll(args.reason ?? null, requestedBy);
          const systems = outcome.targets.map((target) => target.system).join(', ');
          const failed = outcome.targets
            .filter((target) => !target.ok)
            .map((target) => target.system)
            .join(', ');
          return {
            success: outcome.allApplied,
            message: i18n.t('commands.scheduler.kill_switch_all_active', {
              fallback: `Kill switch active on every scheduling system: ${systems}.` + (outcome.allApplied ? '' : ` Failed to engage: ${failed}.`) + ` Reason: ${String(args.reason || 'not recorded')}.`,
              vars: { systems, failed, reason: String(args.reason || 'not recorded') },
            }),
            data: { killSwitchActive: outcome.allApplied, unifiedBrake: true, targets: outcome.targets },
          };
        }
        d.engine.activateKillSwitch(args.reason ?? null, requestedBy);
        return {
          success: true,
          message: i18n.t('commands.scheduler.kill_switch_active', {
            fallback: `Kill switch active: every scheduled dispatch is blocked. Reason: ${String(args.reason || 'not recorded')}.`,
            vars: { reason: String(args.reason || 'not recorded') },
          }),
          data: { killSwitchActive: true, reason: args.reason ?? null },
        };
      }

      if (action === 'clear_kill_switch') {
        if (d.unifiedBrake) {
          const outcome = d.unifiedBrake.releaseAll(requestedBy);
          const systems = outcome.targets.map((target) => target.system).join(', ');
          const failed = outcome.targets
            .filter((target) => !target.ok)
            .map((target) => target.system)
            .join(', ');
          return {
            success: outcome.allApplied,
            message: i18n.t('commands.scheduler.kill_switch_all_cleared', {
              fallback: `Kill switch cleared on every scheduling system: ${systems}.` + (outcome.allApplied ? '' : ` Failed to release: ${failed}.`),
              vars: { systems, failed },
            }),
            data: { killSwitchActive: false, unifiedBrake: true, targets: outcome.targets },
          };
        }
        d.engine.clearKillSwitch(requestedBy);
        return {
          success: true,
          message: i18n.t('commands.scheduler.kill_switch_cleared', {
            fallback: 'Kill switch cleared: scheduled dispatch resumes on the next tick.',
          }),
          data: { killSwitchActive: false },
        };
      }

      if (action === 'freeze_scope' || action === 'unfreeze_scope') {
        const scope = String(args.scopeTag || '').trim();
        if (!scope) {
          return {
            success: false,
            message: i18n.t('commands.scheduler.scope_required', {
              fallback: `A scopeTag is required to ${action}.`,
              vars: { action },
            }),
            error: 'MISSING_SCOPE_TAG',
          };
        }
        if (action === 'freeze_scope') {
          d.engine.freezeScope(scope, requestedBy);
        } else {
          d.engine.unfreezeScope(scope, requestedBy);
        }
        return {
          success: true,
          message: i18n.t(`commands.scheduler.${action}`, {
            fallback: `Scope '${scope}' ${action === 'freeze_scope' ? 'frozen' : 'unfrozen'}.`,
            vars: { scope },
          }),
          data: { scope, frozenScopes: d.engine.listFrozenScopes() },
        };
      }

      if (action === 'dead_letter') {
        const jobId = String(args.jobId || '').trim() || undefined;
        const runs = d.runRepository.listDeadLetterRuns(jobId, 25);
        return {
          success: true,
          message: i18n.t('commands.scheduler.dead_letter', {
            fallback: `${runs.length} dead-lettered run(s)${jobId ? ` for task '${jobId}'` : ''}.`,
            vars: { count: runs.length },
          }),
          data: { runs },
        };
      }

      const tasks = d.engine.listTasks(true);
      return {
        success: true,
        message: i18n.t('commands.scheduler.listed', {
          fallback: `${tasks.length} scheduled task(s).`,
          vars: { count: tasks.length },
        }),
        data: { tasks },
      };
    },
  };
}

export const defaultAutomationSchedulerCommandDescriptor = createAutomationSchedulerCommandDescriptor();
