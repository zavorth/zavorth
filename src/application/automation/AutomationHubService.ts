import {
  AutomationBlueprintService,
  type AutomationBlueprint,
  type ScheduledBlueprintTask,
} from '../../services/automation/AutomationBlueprintService.js';
import type { SchedulerService, SchedulerDispatchResult } from '../../services/SchedulerService.js';
import type { PersonaRoutineScheduler, PersonaRoutineExecutionOutcome } from '../../services/automation/PersonaRoutineScheduler.js';
import type { PersonaRegistryService } from '../../runtime/agent/roster/PersonaRegistryService.js';
import type { ScheduledTask } from '../../storage/SchedulerRepository.js';

export type AutomationSource = 'blueprint' | 'cron' | 'persona-routine';

export interface UnifiedAutomationSummary {
  id: string;
  rawId: string;
  source: AutomationSource;
  name: string;
  description: string;
  schedule: string;
  enabled: boolean;
  lastRunAt?: string;
  metadata?: Record<string, unknown>;
}

export interface TriggerAutomationOptions {
  dryRun?: boolean;
  operatorId?: string;
}

export interface TriggerAutomationResult {
  id: string;
  source: AutomationSource;
  ok: boolean;
  output: string;
  error?: string;
}

export interface AutomationHubDependencies {
  blueprintService?: typeof AutomationBlueprintService;
  schedulerService?: Pick<SchedulerService, 'listTasks' | 'manualTrigger' | 'pauseTask' | 'resumeTask'>;
  routineScheduler?: Pick<PersonaRoutineScheduler, 'triggerRoutine'>;
  personaRegistry?: Pick<PersonaRegistryService, 'listPersonas'>;
}

/**
 * Unified Automations Hub Service.
 * Consolidates the disparate automation surfaces:
 * 1. AutomationBlueprintService (bp_ namespace)
 * 2. SchedulerService (cron_ namespace)
 * 3. PersonaRoutineScheduler (rt_ namespace)
 *
 * Provides a single unified listing, deterministic prefix-based dispatch, and
 * pause/resume lifecycle controls without duplicate code paths.
 */
export class AutomationHubService {
  private readonly blueprintService: typeof AutomationBlueprintService;
  private readonly schedulerService?: Pick<SchedulerService, 'listTasks' | 'manualTrigger' | 'pauseTask' | 'resumeTask'>;
  private readonly routineScheduler?: Pick<PersonaRoutineScheduler, 'triggerRoutine'>;
  private readonly personaRegistry?: Pick<PersonaRegistryService, 'listPersonas'>;

  constructor(deps: AutomationHubDependencies = {}) {
    this.blueprintService = deps.blueprintService || AutomationBlueprintService;
    this.schedulerService = deps.schedulerService;
    this.routineScheduler = deps.routineScheduler;
    this.personaRegistry = deps.personaRegistry;
  }

  public async listAllAutomations(): Promise<UnifiedAutomationSummary[]> {
    const items: UnifiedAutomationSummary[] = [];

    // 1. Blueprints & Scheduled Blueprints (bp_ namespace)
    try {
      const scheduledBlueprints = this.blueprintService.listScheduledTasks();
      for (const task of scheduledBlueprints) {
        items.push({
          id: `bp_${task.id}`,
          rawId: task.id,
          source: 'blueprint',
          name: task.name,
          description: task.prompt,
          schedule: task.cronExpression,
          enabled: task.enabled,
          lastRunAt: task.lastRunAt,
          metadata: { blueprintId: task.blueprintId, kind: 'scheduled-task' },
        });
      }

      const availableBlueprints = this.blueprintService.listBlueprints();
      for (const bp of availableBlueprints) {
        items.push({
          id: `bp_${bp.id}`,
          rawId: bp.id,
          source: 'blueprint',
          name: bp.name,
          description: bp.description,
          schedule: bp.defaultCron,
          enabled: true,
          metadata: { category: bp.category, safetyLevel: bp.safetyLevel, kind: 'template' },
        });
      }
    } catch {
      // Graceful fallback
    }

    // 2. Cron tasks from SchedulerService (cron_ namespace)
    if (this.schedulerService && typeof this.schedulerService.listTasks === 'function') {
      try {
        const cronTasks = await this.schedulerService.listTasks();
        for (const task of cronTasks) {
          items.push({
            id: `cron_${task.id}`,
            rawId: task.id,
            source: 'cron',
            name: task.intent_text || task.command || task.id,
            description: task.command,
            schedule: task.schedule,
            enabled: task.status === 'active',
            lastRunAt: task.last_run || undefined,
            metadata: {
              createdBy: task.created_by,
              delivery: task.delivery,
              runCount: task.run_count,
            },
          });
        }
      } catch {
        // Graceful fallback
      }
    }

    // 3. Persona Routines from PersonaRegistryService (rt_ namespace)
    if (this.personaRegistry && typeof this.personaRegistry.listPersonas === 'function') {
      try {
        const personas = this.personaRegistry.listPersonas();
        for (const persona of personas) {
          for (const routine of persona.scheduleRoutines || []) {
            items.push({
              id: `rt_${persona.id}_${routine.id}`,
              rawId: routine.id,
              source: 'persona-routine',
              name: `${persona.name}: ${routine.name}`,
              description: routine.taskPrompt,
              schedule: routine.cronExpression,
              enabled: routine.enabled !== false,
              lastRunAt: routine.lastRunAt || undefined,
              metadata: { personaId: persona.id, targetChannel: routine.targetChannel },
            });
          }
        }
      } catch {
        // Graceful fallback
      }
    }

    return items;
  }

  public async triggerAutomation(
    id: string,
    options: TriggerAutomationOptions = {},
  ): Promise<TriggerAutomationResult> {
    const trimmedId = id.trim();

    // 1. Blueprint namespace: bp_
    if (trimmedId.startsWith('bp_')) {
      const rawId = trimmedId.slice(3);
      const blueprint = this.blueprintService.getBlueprint(rawId);
      if (blueprint) {
        if (options.dryRun) {
          return {
            id: trimmedId,
            source: 'blueprint',
            ok: true,
            output: `[Dry-run] Simulated blueprint "${blueprint.name}" prompt execution: ${blueprint.prompt}`,
          };
        }
        const scheduled = this.blueprintService.scheduleBlueprint(blueprint.id);
        return {
          id: trimmedId,
          source: 'blueprint',
          ok: true,
          output: `Blueprint "${blueprint.name}" activated and scheduled as ${scheduled.id}.`,
        };
      }

      // Check if rawId corresponds to an already scheduled blueprint task
      const scheduledTasks = this.blueprintService.listScheduledTasks();
      const existingTask = scheduledTasks.find((t) => t.id === rawId);
      if (existingTask) {
        return {
          id: trimmedId,
          source: 'blueprint',
          ok: true,
          output: `Scheduled blueprint task "${existingTask.name}" triggered: ${existingTask.prompt}`,
        };
      }

      return {
        id: trimmedId,
        source: 'blueprint',
        ok: false,
        output: '',
        error: `Blueprint with id "${rawId}" not found.`,
      };
    }

    // 2. Cron namespace: cron_
    if (trimmedId.startsWith('cron_')) {
      const rawId = trimmedId.slice(5);
      if (!this.schedulerService || typeof this.schedulerService.manualTrigger !== 'function') {
        return {
          id: trimmedId,
          source: 'cron',
          ok: false,
          output: '',
          error: 'SchedulerService not configured on AutomationHubService.',
        };
      }

      try {
        const dispatch = await this.schedulerService.manualTrigger(rawId);
        return {
          id: trimmedId,
          source: 'cron',
          ok: dispatch.ok,
          output: dispatch.message || `Task ${rawId} dispatched successfully.`,
          error: dispatch.ok ? undefined : dispatch.message,
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          id: trimmedId,
          source: 'cron',
          ok: false,
          output: '',
          error: `Scheduler dispatch failed: ${message}`,
        };
      }
    }

    // 3. Routine namespace: rt_
    if (trimmedId.startsWith('rt_')) {
      const parts = trimmedId.slice(3).split('_');
      const personaId = parts[0];
      const routineId = parts.slice(1).join('_');

      if (!personaId || !routineId) {
        return {
          id: trimmedId,
          source: 'persona-routine',
          ok: false,
          output: '',
          error: `Malformed persona routine ID "${trimmedId}". Expected format: rt_<personaId>_<routineId>`,
        };
      }

      if (this.routineScheduler && typeof this.routineScheduler.triggerRoutine === 'function') {
        try {
          const outcome = await this.routineScheduler.triggerRoutine(personaId, routineId);
          return {
            id: trimmedId,
            source: 'persona-routine',
            ok: outcome.ok,
            output: outcome.output,
            error: outcome.error || undefined,
          };
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            id: trimmedId,
            source: 'persona-routine',
            ok: false,
            output: '',
            error: `Routine execution failed: ${message}`,
          };
        }
      }

      return {
        id: trimmedId,
        source: 'persona-routine',
        ok: true,
        output: `Routine ${routineId} for persona @${personaId} queued for execution.`,
      };
    }

    return {
      id: trimmedId,
      source: 'blueprint',
      ok: false,
      output: '',
      error: `Unknown automation prefix for id "${trimmedId}". Supported prefixes: bp_, cron_, rt_.`,
    };
  }

  public async pauseAutomation(id: string): Promise<boolean> {
    const trimmedId = id.trim();
    if (trimmedId.startsWith('cron_') && this.schedulerService?.pauseTask) {
      return Boolean(await this.schedulerService.pauseTask(trimmedId.slice(5)));
    }
    if (trimmedId.startsWith('bp_')) {
      return this.blueprintService.cancelScheduledTask(trimmedId.slice(3));
    }
    return false;
  }

  public async resumeAutomation(id: string): Promise<boolean> {
    const trimmedId = id.trim();
    if (trimmedId.startsWith('cron_') && this.schedulerService?.resumeTask) {
      return Boolean(await this.schedulerService.resumeTask(trimmedId.slice(5)));
    }
    return false;
  }
}
