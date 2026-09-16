import type { Persona, PersonaRoutine } from '../../runtime/agent/roster/PersonaContract.js';
import type { PersonaRegistryService } from '../../runtime/agent/roster/PersonaRegistryService.js';
import type { PersonaTaskRunner } from '../../runtime/agent/roster/PersonaTaskRunnerContract.js';
import type { PersonaPipelineExecutor } from '../../runtime/agent/roster/PersonaPipelineExecutor.js';
import type { CentralChannelRuntimeService } from '../../runtime/channel-core/CentralChannelRuntimeService.js';
import { AutomationBlueprintService, type ScheduledBlueprintTask } from './AutomationBlueprintService.js';
import { logger } from '../../logger.js';

export interface PersonaRoutineSchedulerDeps {
  personaRegistry: PersonaRegistryService;
  personaRunner: PersonaTaskRunner;
  pipelineExecutor?: PersonaPipelineExecutor | null;
  centralChannelRuntime?: Pick<CentralChannelRuntimeService, 'deliverOutbound'> | null;
  clock?: () => Date;
}

export interface PersonaRoutineExecutionOutcome {
  routineId: string;
  personaId: string;
  ok: boolean;
  output: string;
  lastRunAt: string;
  targetChannel?: string | null;
  delivered: boolean;
  error?: string | null;
}

/**
 * Checks whether a given Date matches a standard 5-part cron expression:
 * "minute hour day-of-month month day-of-week"
 */
export function matchesCron(cron: string, date: Date): boolean {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) {
    return false;
  }

  const [minRule, hourRule, domRule, monthRule, dowRule] = parts;
  const minute = date.getMinutes();
  const hour = date.getHours();
  const dom = date.getDate();
  const month = date.getMonth() + 1; // 1-12
  const dow = date.getDay(); // 0-6 (Sunday is 0)

  return (
    matchCronField(minRule!, minute, 0, 59) &&
    matchCronField(hourRule!, hour, 0, 23) &&
    matchCronField(domRule!, dom, 1, 31) &&
    matchCronField(monthRule!, month, 1, 12) &&
    matchCronField(dowRule!, dow, 0, 7) // 7 can also be Sunday
  );
}

function matchCronField(rule: string, value: number, min: number, max: number): boolean {
  if (rule === '*') {
    return true;
  }

  // Handle step values like */5
  if (rule.startsWith('*/')) {
    const step = parseInt(rule.slice(2), 10);
    if (isNaN(step) || step <= 0) return false;
    return value % step === 0;
  }

  // Handle lists like 1,2,5
  if (rule.includes(',')) {
    return rule.split(',').some((sub) => matchCronField(sub.trim(), value, min, max));
  }

  // Handle ranges like 1-5
  if (rule.includes('-')) {
    const [startStr, endStr] = rule.split('-');
    const start = parseInt(startStr!, 10);
    const end = parseInt(endStr!, 10);
    if (isNaN(start) || isNaN(end)) return false;
    return value >= start && value <= end;
  }

  const target = parseInt(rule, 10);
  if (isNaN(target)) return false;

  // For day-of-week, 7 is also treated as 0 (Sunday)
  if (max === 7 && (target === 7 || target === 0)) {
    return value === 0 || value === 7;
  }

  return value === target;
}

/**
 * Persona Routine Scheduler (C2).
 * Bridges persona scheduled routines to cron execution and AutomationBlueprintService.
 * When routines trigger:
 * 1. Invokes the persona runner or pipeline executor
 * 2. Emits outbound delivery via CentralChannelRuntimeService to targetChannel
 * 3. Updates routine lastRunAt and persists back to persona.json
 * Supports deterministic testing with injected clock.
 */
export class PersonaRoutineScheduler {
  private readonly registry: PersonaRegistryService;
  private readonly runner: PersonaTaskRunner;
  private readonly pipelineExecutor: PersonaPipelineExecutor | null;
  private readonly channelRuntime: Pick<CentralChannelRuntimeService, 'deliverOutbound'> | null;
  private readonly clock: () => Date;
  private readonly activeRoutines = new Map<string, { personaId: string; routine: PersonaRoutine }>();

  constructor(deps: PersonaRoutineSchedulerDeps) {
    this.registry = deps.personaRegistry;
    this.runner = deps.personaRunner;
    this.pipelineExecutor = deps.pipelineExecutor || null;
    this.channelRuntime = deps.centralChannelRuntime || null;
    this.clock = deps.clock || (() => new Date());
  }

  /**
   * Synchronizes a persona's routines into the scheduler and AutomationBlueprintService.
   * Consumes persona.scheduleRoutines directly (outside of roster).
   */
  public syncPersonaRoutines(persona: Persona): void {
    // Unregister any previous routines for this persona
    this.unregisterPersonaRoutines(persona.id);

    const routines = Array.isArray(persona.scheduleRoutines) ? persona.scheduleRoutines : [];
    for (const routine of routines) {
      const routineKey = `${persona.id}:${routine.id}`;
      if (routine.enabled) {
        this.activeRoutines.set(routineKey, { personaId: persona.id, routine });

        // Mirror task registration into AutomationBlueprintService
        const taskId = `routine_${persona.id}_${routine.id}`;
        AutomationBlueprintService.cancelScheduledTask(taskId);
        const blueprintTask: ScheduledBlueprintTask = {
          id: taskId,
          blueprintId: `persona:${persona.id}`,
          name: `[Persona @${persona.id}] ${routine.name}`,
          cronExpression: routine.cronExpression,
          prompt: routine.taskPrompt,
          enabled: true,
          createdAt: this.clock().toISOString(),
          lastRunAt: routine.lastRunAt || undefined,
        };
        (AutomationBlueprintService as any).scheduledTasks?.set(taskId, blueprintTask);
      }
    }
  }

  /**
   * Unregisters all scheduled routines for a given persona.
   */
  public unregisterPersonaRoutines(personaId: string): void {
    for (const [key, entry] of this.activeRoutines.entries()) {
      if (entry.personaId.toLowerCase() === personaId.toLowerCase()) {
        this.activeRoutines.delete(key);
        AutomationBlueprintService.cancelScheduledTask(`routine_${personaId}_${entry.routine.id}`);
      }
    }
  }

  /**
   * Triggers a specific persona routine immediately with deterministic execution.
   */
  public async triggerRoutine(
    personaId: string,
    routineId: string,
  ): Promise<PersonaRoutineExecutionOutcome> {
    const persona = this.registry.getPersona(personaId);
    if (!persona) {
      throw new Error(`Persona '@${personaId}' not found for routine trigger.`);
    }

    const routines = persona.scheduleRoutines || [];
    const routine = routines.find((r) => r.id === routineId);
    if (!routine) {
      throw new Error(`Routine '${routineId}' not found on persona '@${personaId}'.`);
    }

    return this.executeRoutine(persona, routine);
  }

  /**
   * Evaluates a cron tick against all registered persona routines.
   * Matches routines whose cronExpression matches the given or injected clock time.
   */
  public async evaluateCronTick(
    tickDate?: Date,
  ): Promise<PersonaRoutineExecutionOutcome[]> {
    const now = tickDate || this.clock();
    const outcomes: PersonaRoutineExecutionOutcome[] = [];

    for (const entry of this.activeRoutines.values()) {
      const { personaId, routine } = entry;
      if (!routine.enabled) {
        continue;
      }

      if (matchesCron(routine.cronExpression, now)) {
        const persona = this.registry.getPersona(personaId);
        if (persona) {
          try {
            const outcome = await this.executeRoutine(persona, routine);
            outcomes.push(outcome);
          } catch (err: unknown) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            logger.error(`[PersonaRoutineScheduler] Error executing routine ${routine.id}`, { error: errorMsg });
            outcomes.push({
              routineId: routine.id,
              personaId,
              ok: false,
              output: '',
              lastRunAt: this.clock().toISOString(),
              targetChannel: routine.targetChannel,
              delivered: false,
              error: errorMsg,
            });
          }
        }
      }
    }

    return outcomes;
  }

  private async executeRoutine(
    persona: Persona,
    routine: PersonaRoutine,
  ): Promise<PersonaRoutineExecutionOutcome> {
    const taskPrompt = String(routine.taskPrompt || '').trim();
    let ok = false;
    let output = '';
    let error: string | null = null;

    // If prompt contains pipeline arrows and executor is attached, route through pipeline
    if (taskPrompt.includes('->') && this.pipelineExecutor) {
      const pipelineResult = await this.pipelineExecutor.executePipeline({
        chain: [persona.id],
        initialPrompt: taskPrompt,
      });
      ok = pipelineResult.ok;
      output = pipelineResult.finalOutput;
      error = pipelineResult.error ?? null;
    } else {
      const runResult = await this.runner.runPersonaTask({
        persona,
        prompt: taskPrompt,
      });
      ok = runResult.ok;
      output = runResult.output;
      error = runResult.error ?? null;
    }

    const runTimestamp = this.clock().toISOString();
    let delivered = false;

    // Outbound delivery to targetChannel via CentralChannelRuntimeService
    if (ok && routine.targetChannel && this.channelRuntime) {
      try {
        const deliveryResult = await this.channelRuntime.deliverOutbound({
          channelId: routine.targetChannel,
          target: 'general',
          message: `⏰ **[Routine @${persona.id}: ${routine.name}]**\n\n${output}`,
        });
        delivered = deliveryResult.ok;
      } catch (err: unknown) {
        logger.warn(`[PersonaRoutineScheduler] Outbound delivery failed for ${routine.targetChannel}`, { error: err });
      }
    }

    // Physical effect: update lastRunAt on routine and persist to persona.json
    routine.lastRunAt = runTimestamp;
    const currentRoutines = persona.scheduleRoutines || [];
    const updatedRoutines = currentRoutines.map((r) => (r.id === routine.id ? { ...r, lastRunAt: runTimestamp } : r));

    await this.registry.updatePersona(persona.id, {
      scheduleRoutines: updatedRoutines,
    });

    return {
      routineId: routine.id,
      personaId: persona.id,
      ok,
      output,
      lastRunAt: runTimestamp,
      targetChannel: routine.targetChannel,
      delivered,
      error,
    };
  }
}
