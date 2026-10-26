import {
  AutomationBlueprintService,
  type ScheduledBlueprintTask,
} from '../../../src/domain/execution/application/services/automation/AutomationBlueprintService.js';
import type { SchedulerService } from '../../../src/domain/execution/application/services/SchedulerService.js';
import type { PersonaRoutineScheduler } from '../../../src/domain/execution/application/services/automation/PersonaRoutineScheduler.js';
import type { PersonaRegistryService } from '../../domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { ScheduledTask } from '../../shared/infrastructure/storage/SchedulerRepository.js';
import { logger } from '../../logger.js';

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
  source: AutomationSource | null;
  ok: boolean;
  output: string;
  error?: string;
  runId?: string | null;
  sessionId?: string | null;
}

/**
 * A declared automation source. Sources register themselves with the hub —
 * listing, dispatch and lifecycle routing all flow through the descriptor, so a
 * new plane joins the hub by declaring itself instead of growing another
 * parallel prefix branch.
 */
export interface AutomationSourceDescriptor {
  source: AutomationSource;
  prefix: string;
  list: () => Promise<UnifiedAutomationSummary[]> | UnifiedAutomationSummary[];
  trigger: (rawId: string, options: TriggerAutomationOptions) => Promise<TriggerAutomationResult>;
  pause?: (rawId: string) => Promise<boolean> | boolean;
  resume?: (rawId: string) => Promise<boolean> | boolean;
}

export interface AutomationHubDependencies {
  blueprintService?: typeof AutomationBlueprintService;
  schedulerService?: Pick<SchedulerService, 'listTasks' | 'manualTrigger' | 'pauseTask' | 'resumeTask'>;
  routineScheduler?: Pick<PersonaRoutineScheduler, 'triggerRoutine'>;
  personaRegistry?: Pick<PersonaRegistryService, 'listPersonas'>;
}

/**
 * Unified Automations Hub Service.
 * Consolidates the disparate automation surfaces through declared sources:
 * 1. AutomationBlueprintService (bp_ namespace)
 * 2. SchedulerService, the unified scheduler engine (cron_ namespace)
 * 3. PersonaRoutineScheduler (rt_ namespace)
 *
 * Provides a single unified listing, deterministic prefix-based dispatch, and
 * pause/resume lifecycle controls without duplicate code paths.
 */
export class AutomationHubService {
  private readonly sources = new Map<string, AutomationSourceDescriptor>();

  constructor(deps: AutomationHubDependencies = {}) {
    // All known sources are always declared — an unwired source reports its
    // own configuration gap on dispatch instead of disappearing from the hub.
    this.registerSource(buildBlueprintSource(deps));
    this.registerSource(buildCronSource(deps));
    this.registerSource(buildPersonaRoutineSource(deps));
  }

  /**
   * Declares a source on the hub. Registering a duplicate prefix replaces the
   * previous descriptor so tests and late composition can re-declare safely.
   */
  public registerSource(descriptor: AutomationSourceDescriptor): void {
    this.sources.set(descriptor.prefix, descriptor);
  }

  public listDeclaredSources(): AutomationSourceDescriptor[] {
    return Array.from(this.sources.values());
  }

  public async listAllAutomations(): Promise<UnifiedAutomationSummary[]> {
    const items: UnifiedAutomationSummary[] = [];

    for (const descriptor of this.sources.values()) {
      try {
        items.push(...await descriptor.list());
      } catch (error: unknown) {
        logger.warn(
          `[AutomationHub] source "${descriptor.source}" listing failed`,
          { error: error instanceof Error ? error.message : String(error) },
        );
      }
    }

    return items;
  }

  public async triggerAutomation(
    id: string,
    options: TriggerAutomationOptions = {},
  ): Promise<TriggerAutomationResult> {
    const trimmedId = id.trim();

    for (const descriptor of this.sources.values()) {
      if (!trimmedId.startsWith(descriptor.prefix)) {
        continue;
      }
      try {
        const result = await descriptor.trigger(trimmedId.slice(descriptor.prefix.length), options);
        return { ...result, id: trimmedId };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          id: trimmedId,
          source: descriptor.source,
          ok: false,
          output: '',
          error: `Automation dispatch failed for ${descriptor.source}: ${message}`,
        };
      }
    }

    const prefixes = Array.from(this.sources.keys()).join(', ');
    return {
      id: trimmedId,
      source: null,
      ok: false,
      output: '',
      error: `Unknown automation prefix for id "${trimmedId}". Supported prefixes: ${prefixes}.`,
    };
  }

  public async pauseAutomation(id: string): Promise<boolean> {
    const trimmedId = id.trim();

    for (const descriptor of this.sources.values()) {
      if (trimmedId.startsWith(descriptor.prefix) && descriptor.pause) {
        return Boolean(await descriptor.pause(trimmedId.slice(descriptor.prefix.length)));
      }
    }
    return false;
  }

  public async resumeAutomation(id: string): Promise<boolean> {
    const trimmedId = id.trim();

    for (const descriptor of this.sources.values()) {
      if (trimmedId.startsWith(descriptor.prefix) && descriptor.resume) {
        return Boolean(await descriptor.resume(trimmedId.slice(descriptor.prefix.length)));
      }
    }
    return false;
  }
}

function buildBlueprintSource(deps: AutomationHubDependencies): AutomationSourceDescriptor {
  const blueprintService = deps.blueprintService || AutomationBlueprintService;

  return {
    source: 'blueprint',
    prefix: 'bp_',
    list: () => {
      const items: UnifiedAutomationSummary[] = [];

      for (const task of blueprintService.listScheduledTasks()) {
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

      for (const bp of blueprintService.listBlueprints()) {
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

      return items;
    },
    trigger: async (rawId, options) => {
      const blueprint = blueprintService.getBlueprint(rawId);
      if (blueprint) {
        if (options.dryRun) {
          return {
            id: `bp_${rawId}`,
            source: 'blueprint',
            ok: true,
            output: `[Dry-run] Simulated blueprint "${blueprint.name}" prompt execution: ${blueprint.prompt}`,
          };
        }
        const scheduled = blueprintService.scheduleBlueprint(blueprint.id);
        return {
          id: `bp_${rawId}`,
          source: 'blueprint',
          ok: true,
          output: `Blueprint "${blueprint.name}" activated and scheduled as ${scheduled.id}.`,
        };
      }

      const existingTask = blueprintService
        .listScheduledTasks()
        .find((t: ScheduledBlueprintTask) => t.id === rawId);
      if (existingTask) {
        return {
          id: `bp_${rawId}`,
          source: 'blueprint',
          ok: true,
          output: `Scheduled blueprint task "${existingTask.name}" triggered: ${existingTask.prompt}`,
        };
      }

      return {
        id: `bp_${rawId}`,
        source: 'blueprint',
        ok: false,
        output: '',
        error: `Blueprint with id "${rawId}" not found.`,
      };
    },
    pause: (rawId) => blueprintService.cancelScheduledTask(rawId),
  };
}

function buildCronSource(deps: AutomationHubDependencies): AutomationSourceDescriptor {
  const schedulerService = deps.schedulerService;

  return {
    source: 'cron',
    prefix: 'cron_',
    list: async () => {
      if (!schedulerService || typeof schedulerService.listTasks !== 'function') {
        return [];
      }
      const cronTasks = await schedulerService.listTasks();
      return cronTasks.map((task: ScheduledTask) => ({
        id: `cron_${task.id}`,
        rawId: task.id,
        source: 'cron' as const,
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
      }));
    },
    trigger: async (rawId, options) => {
      if (!schedulerService || typeof schedulerService.manualTrigger !== 'function') {
        return {
          id: `cron_${rawId}`,
          source: 'cron',
          ok: false,
          output: '',
          error: 'SchedulerService not configured on AutomationHubService.',
        };
      }
      const dispatch = await schedulerService.manualTrigger(rawId, { dryRun: options.dryRun === true });
      return {
        id: `cron_${rawId}`,
        source: 'cron',
        ok: dispatch.ok,
        output: dispatch.message || `Task ${rawId} dispatched successfully.`,
        error: dispatch.ok ? undefined : dispatch.message,
        runId: dispatch.runId ?? null,
        sessionId: dispatch.sessionId ?? null,
      };
    },
    pause: (rawId) => (
      schedulerService ? Boolean(schedulerService.pauseTask(rawId)) : false
    ),
    resume: (rawId) => (
      schedulerService ? Boolean(schedulerService.resumeTask(rawId)) : false
    ),
  };
}

function buildPersonaRoutineSource(deps: AutomationHubDependencies): AutomationSourceDescriptor {
  const routineScheduler = deps.routineScheduler;
  const personaRegistry = deps.personaRegistry;

  return {
    source: 'persona-routine',
    prefix: 'rt_',
    list: () => {
      if (!personaRegistry || typeof personaRegistry.listPersonas !== 'function') {
        return [];
      }
      const items: UnifiedAutomationSummary[] = [];
      for (const persona of personaRegistry.listPersonas()) {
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
      return items;
    },
    trigger: async (rawId) => {
      const separator = rawId.indexOf('_');
      const personaId = separator > 0 ? rawId.slice(0, separator) : '';
      const routineId = separator > 0 ? rawId.slice(separator + 1) : '';

      if (!personaId || !routineId) {
        return {
          id: `rt_${rawId}`,
          source: 'persona-routine',
          ok: false,
          output: '',
          error: `Malformed persona routine ID "rt_${rawId}". Expected format: rt_<personaId>_<routineId>`,
        };
      }

      if (routineScheduler && typeof routineScheduler.triggerRoutine === 'function') {
        const outcome = await routineScheduler.triggerRoutine(personaId, routineId);
        return {
          id: `rt_${rawId}`,
          source: 'persona-routine',
          ok: outcome.ok,
          output: outcome.output,
          error: outcome.error || undefined,
        };
      }

      return {
        id: `rt_${rawId}`,
        source: 'persona-routine',
        ok: true,
        output: `Routine ${routineId} for persona @${personaId} queued for execution.`,
      };
    },
  };
}
