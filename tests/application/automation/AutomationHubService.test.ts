import { AutomationHubService } from '../../../src/application/automation/AutomationHubService.js';
import { AutomationBlueprintService } from '../../../src/domain/execution/application/services/automation/AutomationBlueprintService.js';
import type { SchedulerService } from '../../../src/domain/execution/application/services/SchedulerService.js';
import type { ScheduledTask } from '../../../src/shared/infrastructure/storage/SchedulerRepository.js';

type SchedulerServiceLike = Pick<SchedulerService, 'listTasks' | 'manualTrigger' | 'pauseTask' | 'resumeTask'>;

const cronTask: ScheduledTask = {
  id: 'cron-cleanup-1',
  intent_text: 'Database Vacuum Cron',
  command: 'vacuum',
  schedule: '0 2 * * *',
  status: 'active',
  last_run: '2026-09-23T02:00:00.000Z',
  created_at: '2026-09-20T00:00:00.000Z',
  next_run: null,
  created_by: 'system',
};

describe('AutomationHubService', () => {
  beforeEach(() => {
    AutomationBlueprintService.reset();
  });

  afterEach(() => {
    AutomationBlueprintService.reset();
  });

  const mockScheduler: SchedulerServiceLike = {
    listTasks: jest.fn(async () => [cronTask]),
    manualTrigger: jest.fn(async (id: string, options?: { dryRun?: boolean }) => ({
      ok: true,
      message: `Manually triggered cron task ${id}`,
      runId: null,
      sessionId: null,
      dryRun: options?.dryRun === true ? true : undefined,
    })),
    pauseTask: jest.fn(async (id: string) => cronTask.id === id ? cronTask : null),
    resumeTask: jest.fn(async (id: string) => cronTask.id === id ? cronTask : null),
  };

  const mockRoutineScheduler = {
    triggerRoutine: jest.fn(async (personaId: string, routineId: string) => ({
      routineId,
      personaId,
      ok: true,
      output: `Routine ${routineId} for persona ${personaId} ran successfully`,
      lastRunAt: '2026-09-23T14:30:00.000Z',
      delivered: true,
    })),
  };

  const mockPersonaRegistry = {
    listPersonas: jest.fn(() => [
      {
        id: 'analyst',
        name: 'Data Analyst',
        scheduleRoutines: [
          {
            id: 'daily-metrics',
            name: 'Daily Metrics Generation',
            cronExpression: '0 8 * * *',
            taskPrompt: 'Generate daily metrics dashboard',
            enabled: true,
            targetChannel: 'slack-ops',
          },
        ],
      },
    ]),
  };

  it('aggregates automations from blueprints, cron tasks, and persona routines with distinct prefixes', async () => {
    const hub = new AutomationHubService({
      schedulerService: mockScheduler,
      personaRegistry: mockPersonaRegistry as any,
    });

    const automations = await hub.listAllAutomations();
    expect(automations.length).toBeGreaterThanOrEqual(3);

    // Verify bp_ namespace
    const blueprints = automations.filter((a) => a.source === 'blueprint');
    expect(blueprints.length).toBeGreaterThan(0);
    expect(blueprints.every((b) => b.id.startsWith('bp_'))).toBe(true);
    expect(blueprints.some((b) => b.id === 'bp_git_hygiene')).toBe(true);

    // Verify cron_ namespace
    const cronTasks = automations.filter((a) => a.source === 'cron');
    expect(cronTasks).toHaveLength(1);
    expect(cronTasks[0].id).toBe('cron_cron-cleanup-1');
    expect(cronTasks[0].name).toBe('Database Vacuum Cron');

    // Verify rt_ namespace
    const routines = automations.filter((a) => a.source === 'persona-routine');
    expect(routines).toHaveLength(1);
    expect(routines[0].id).toBe('rt_analyst_daily-metrics');
    expect(routines[0].name).toBe('Data Analyst: Daily Metrics Generation');
  });

  it('triggers blueprint automations with simulation support', async () => {
    const hub = new AutomationHubService();

    // Dry-run execution
    const dryRun = await hub.triggerAutomation('bp_git_hygiene', { dryRun: true });
    expect(dryRun.ok).toBe(true);
    expect(dryRun.source).toBe('blueprint');
    expect(dryRun.output).toContain('[Dry-run] Simulated blueprint');

    // Live scheduling execution
    const live = await hub.triggerAutomation('bp_git_hygiene');
    expect(live.ok).toBe(true);
    expect(live.source).toBe('blueprint');
    expect(live.output).toContain('activated and scheduled as task_git_hygiene_');
  });

  it('routes cron task trigger to SchedulerService.manualTrigger', async () => {
    const hub = new AutomationHubService({
      schedulerService: mockScheduler,
    });

    const result = await hub.triggerAutomation('cron_cron-cleanup-1');
    expect(result.ok).toBe(true);
    expect(result.source).toBe('cron');
    expect(mockScheduler.manualTrigger).toHaveBeenCalledWith('cron-cleanup-1', { dryRun: false });
    expect(result.output).toBe('Manually triggered cron task cron-cleanup-1');
  });

  it('passes dry-run through to the engine manual trigger (brake honored end to end)', async () => {
    const hub = new AutomationHubService({
      schedulerService: mockScheduler,
    });

    const result = await hub.triggerAutomation('cron_cron-cleanup-1', { dryRun: true });
    expect(mockScheduler.manualTrigger).toHaveBeenCalledWith('cron-cleanup-1', { dryRun: true });
    expect(result.ok).toBe(true);
  });

  it('routes persona routine trigger to PersonaRoutineScheduler.triggerRoutine', async () => {
    const hub = new AutomationHubService({
      routineScheduler: mockRoutineScheduler as any,
    });

    const result = await hub.triggerAutomation('rt_analyst_daily-metrics');
    expect(result.ok).toBe(true);
    expect(result.source).toBe('persona-routine');
    expect(mockRoutineScheduler.triggerRoutine).toHaveBeenCalledWith('analyst', 'daily-metrics');
    expect(result.output).toContain('ran successfully');
  });

  it('honestly rejects unknown prefixes with informative diagnostic error', async () => {
    const hub = new AutomationHubService();
    const result = await hub.triggerAutomation('invalid_task_42');

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Unknown automation prefix for id "invalid_task_42"');
    expect(result.error).toContain('Supported prefixes: bp_, cron_, rt_.');
  });

  it('controls lifecycle via pause and resume routing', async () => {
    const hub = new AutomationHubService({
      schedulerService: mockScheduler,
    });

    // Schedule a blueprint task
    const scheduled = AutomationBlueprintService.scheduleBlueprint('git_hygiene');
    expect(await hub.pauseAutomation(`bp_${scheduled.id}`)).toBe(true);

    // Pause / resume cron task
    expect(await hub.pauseAutomation('cron_cron-cleanup-1')).toBe(true);
    expect(mockScheduler.pauseTask).toHaveBeenCalledWith('cron-cleanup-1');

    expect(await hub.resumeAutomation('cron_cron-cleanup-1')).toBe(true);
    expect(mockScheduler.resumeTask).toHaveBeenCalledWith('cron-cleanup-1');

    // Unknown prefix returns false
    expect(await hub.pauseAutomation('unknown_xyz')).toBe(false);
  });
});
