import { PersonaRoutineScheduler } from '../../../../../../src/domain/execution/application/services/automation/PersonaRoutineScheduler.js';
import { AutomationBlueprintService } from '../../../../../../src/domain/execution/application/services/automation/AutomationBlueprintService.js';
import type { Persona, PersonaRoutine } from '../../../../../../src/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import type { PersonaRegistryService } from '../../../../../../src/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { PersonaTaskRunner } from '../../../../../../src/domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';

describe('PersonaRoutineScheduler minute dedupe (U0.1)', () => {
  beforeEach(() => {
    AutomationBlueprintService.reset();
  });

  afterEach(() => {
    AutomationBlueprintService.reset();
  });

  const routine: PersonaRoutine = {
    id: 'every_minute_probe',
    name: 'Every Minute Probe',
    cronExpression: '*/1 * * * *',
    taskPrompt: 'probe',
    targetChannel: null,
    enabled: true,
  };

  const persona: Persona = {
    id: 'probe_agent',
    name: 'Probe Agent',
    role: 'Dedupe verification',
    avatar: 'clock',
    systemPrompt: 'You probe.',
    modelPreference: null,
    allowedTools: null,
    allowedDomains: null,
    isolationMode: 'direct',
    passiveInspectionEnabled: false,
    scheduleRoutines: [routine],
    posture: { caution: 0.5, directness: 0.8 },
    metadata: {},
    createdAt: '2026-09-01T00:00:00Z',
    updatedAt: '2026-09-01T00:00:00Z',
  };

  function makeScheduler(runCount: { count: number }): PersonaRoutineScheduler {
    const registry = {
      getPersona: () => persona,
      updatePersona: async () => persona,
    } as unknown as PersonaRegistryService;
    const runner = {
      runPersonaTask: async () => {
        runCount.count += 1;
        return { ok: true, output: 'done' };
      },
    } as unknown as PersonaTaskRunner;
    const scheduler = new PersonaRoutineScheduler({
      personaRegistry: registry,
      personaRunner: runner,
    });
    scheduler.syncPersonaRoutines(persona);
    return scheduler;
  }

  it('fires exactly once per matching cron minute even when the engine ticks twice', async () => {
    const runCount = { count: 0 };
    const scheduler = makeScheduler(runCount);

    const first = await scheduler.evaluateCronTick(new Date(2026, 8, 16, 9, 0, 5));
    expect(first).toHaveLength(1);

    const second = await scheduler.evaluateCronTick(new Date(2026, 8, 16, 9, 0, 35));
    expect(second).toHaveLength(0);
    expect(runCount.count).toBe(1);
  });

  it('fires again on the next matching minute', async () => {
    const runCount = { count: 0 };
    const scheduler = makeScheduler(runCount);

    await scheduler.evaluateCronTick(new Date(2026, 8, 16, 9, 0, 5));
    const next = await scheduler.evaluateCronTick(new Date(2026, 8, 16, 9, 1, 5));

    expect(next).toHaveLength(1);
    expect(runCount.count).toBe(2);
  });

  it('keeps deduping across consecutive ticks inside the same minute', async () => {
    const runCount = { count: 0 };
    const scheduler = makeScheduler(runCount);

    await scheduler.evaluateCronTick(new Date(2026, 8, 16, 9, 1, 10));
    await scheduler.evaluateCronTick(new Date(2026, 8, 16, 9, 1, 40));
    const third = await scheduler.evaluateCronTick(new Date(2026, 8, 16, 9, 1, 59));

    expect(third).toHaveLength(0);
    expect(runCount.count).toBe(1);
  });
});
