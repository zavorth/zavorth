type Persona = import('../../../infrastructure/agent/roster/PersonaContract.js').Persona;
type PersonaRoutine = import('../../../infrastructure/agent/roster/PersonaContract.js').PersonaRoutine;
type PersonaRegistryService = import('../../../infrastructure/agent/roster/PersonaRegistryService.js').PersonaRegistryService;
type PersonaTaskRunner = import('../../../infrastructure/agent/roster/PersonaTaskRunnerContract.js').PersonaTaskRunner;
type PersonaPipelineExecutor = import('../../../infrastructure/agent/roster/PersonaPipelineExecutor.js').PersonaPipelineExecutor;
/**
 * Outbound delivery port owned by execution. The composition root binds the
 * channels runtime; this context never imports channels directly.
 */
export interface PersonaOutboundDeliveryInput {
  readonly channelId: string;
  readonly target?: string | null;
  readonly message: string;
  readonly profileId?: string | null;
  readonly threadId?: string | null;
  readonly replyTo?: string | null;
}

export interface PersonaOutboundDeliveryReceipt {
  readonly ok: boolean;
  readonly status: string;
  readonly error?: string | null;
}

export type ChannelOutboundDeliveryRuntime = {
  deliverOutbound(input: PersonaOutboundDeliveryInput): Promise<PersonaOutboundDeliveryReceipt>;
};
import { cronMatches } from '../scheduling/CronScheduleEngine.js';
import { AutomationBlueprintService, type ScheduledBlueprintTask } from './AutomationBlueprintService.js';
import { logger } from '../../../../../logger.js';

export interface PersonaRoutineSchedulerDeps {
  personaRegistry: PersonaRegistryService;
  personaRunner: PersonaTaskRunner;
  pipelineExecutor?: PersonaPipelineExecutor | null;
  centralChannelRuntime?: ChannelOutboundDeliveryRuntime | null;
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
  return cronMatches(cron, date);
}

/**
 * Persona Routine Scheduler.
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
  private readonly channelRuntime: ChannelOutboundDeliveryRuntime | null;
  private readonly clock: () => Date;
  private readonly activeRoutines = new Map<string, { personaId: string; routine: PersonaRoutine }>();
  private readonly firedMinuteByKey = new Map<string, number>();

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
        // One fire per cron minute: the governed engine ticks every 30s, so a
        // matching minute would otherwise execute twice. The minute bucket is
        // claimed before the await so concurrent ticks cannot double-fire.
        const minuteBucket = Math.floor(now.getTime() / 60_000);
        const dedupeKey = `${personaId.toLowerCase()}:${routine.id}`;
        if (this.firedMinuteByKey.get(dedupeKey) === minuteBucket) {
          continue;
        }
        this.firedMinuteByKey.set(dedupeKey, minuteBucket);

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
