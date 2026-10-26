import { matchesCron, PersonaRoutineScheduler } from '../../../../../../src/domain/execution/application/services/automation/PersonaRoutineScheduler.js';
import { AutomationBlueprintService } from '../../../../../../src/domain/execution/application/services/automation/AutomationBlueprintService.js';
import type { Persona, PersonaRoutine } from '../../../../../../src/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import type { PersonaRegistryService } from '../../../../../../src/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { PersonaTaskRunner } from '../../../../../../src/domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import type { PersonaPipelineExecutor } from '../../../../../../src/domain/execution/infrastructure/agent/roster/PersonaPipelineExecutor.js';

describe('PersonaRoutineScheduler', () => {
  beforeEach(() => {
    AutomationBlueprintService.reset();
  });

  afterEach(() => {
    AutomationBlueprintService.reset();
  });

  describe('matchesCron', () => {
    it('evaluates minute, hour, day, month, and day-of-week correctly', () => {
      // 2026-09-16 is a Wednesday (dow = 3)
      const date = new Date(2026, 8, 16, 9, 0, 0); // Month is 0-indexed in JS (8 = Sept), 9:00

      expect(matchesCron('0 9 * * *', date)).toBe(true);
      expect(matchesCron('1 9 * * *', date)).toBe(false);
      expect(matchesCron('0 10 * * *', date)).toBe(false);
      expect(matchesCron('0 9 16 9 3', date)).toBe(true);
      expect(matchesCron('0 9 16 9 4', date)).toBe(false);
    });

    it('evaluates step expressions correctly', () => {
      const date15 = new Date(2026, 8, 16, 9, 15, 0);
      const date20 = new Date(2026, 8, 16, 9, 20, 0);

      expect(matchesCron('*/15 * * * *', date15)).toBe(true);
      expect(matchesCron('*/15 * * * *', date20)).toBe(false);
    });

    it('evaluates ranges and list expressions correctly', () => {
      const date = new Date(2026, 8, 16, 9, 0, 0); // day 16, dow 3

      expect(matchesCron('0 9 10-20 * *', date)).toBe(true);
      expect(matchesCron('0 9 1-5 * *', date)).toBe(false);
      expect(matchesCron('0 9 * * 1,3,5', date)).toBe(true);
      expect(matchesCron('0 9 * * 0,6', date)).toBe(false);
    });

    it('returns false for invalid cron expressions', () => {
      const date = new Date(2026, 8, 16, 9, 0, 0);
      expect(matchesCron('invalid', date)).toBe(false);
      expect(matchesCron('0 9 * *', date)).toBe(false);
      expect(matchesCron('0 9 * * * *', date)).toBe(false);
    });
  });

  describe('syncPersonaRoutines & AutomationBlueprintService mirror', () => {
    it('mirrors persona scheduled routines into AutomationBlueprintService', () => {
      const routine: PersonaRoutine = {
        id: 'daily_briefing',
        name: 'Daily Morning Briefing',
        cronExpression: '0 9 * * *',
        taskPrompt: 'Synthesize unread emails and priority tasks',
        targetChannel: 'telegram',
        enabled: true,
      };

      const mockPersona: Persona = {
        id: 'analyst',
        name: 'Market Analyst',
        role: 'Market Analysis & Digest',
        avatar: 'chart',
        systemPrompt: 'You are an analyst.',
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

      const mockRegistry = {
        getPersona: jest.fn().mockReturnValue(mockPersona),
        updatePersona: jest.fn().mockResolvedValue(mockPersona),
      } as unknown as PersonaRegistryService;

      const mockRunner = {
        runPersonaTask: jest.fn(),
      } as unknown as PersonaTaskRunner;

      const scheduler = new PersonaRoutineScheduler({
        personaRegistry: mockRegistry,
        personaRunner: mockRunner,
      });

      scheduler.syncPersonaRoutines(mockPersona);

      const tasks = AutomationBlueprintService.listScheduledTasks();
      expect(tasks).toHaveLength(1);
      expect(tasks[0]?.id).toBe('routine_analyst_daily_briefing');
      expect(tasks[0]?.blueprintId).toBe('persona:analyst');
      expect(tasks[0]?.name).toBe('[Persona @analyst] Daily Morning Briefing');
      expect(tasks[0]?.cronExpression).toBe('0 9 * * *');

      // Unregister
      scheduler.unregisterPersonaRoutines('analyst');
      expect(AutomationBlueprintService.listScheduledTasks()).toHaveLength(0);
    });
  });

  describe('evaluateCronTick & execution', () => {
    it('executes matching routines, delivers to targetChannel, and updates lastRunAt', async () => {
      const routine: PersonaRoutine = {
        id: 'nightly_sweep',
        name: 'Nightly Security Sweep',
        cronExpression: '0 23 * * *',
        taskPrompt: 'Scan logs for security anomalies',
        targetChannel: 'discord',
        enabled: true,
      };

      const mockPersona: Persona = {
        id: 'sentinel_bot',
        name: 'Sentinel Bot',
        role: 'Security Specialist',
        avatar: 'shield',
        systemPrompt: 'You are a security sentinel.',
        modelPreference: null,
        allowedTools: null,
        allowedDomains: null,
        isolationMode: 'direct',
        passiveInspectionEnabled: false,
        scheduleRoutines: [routine],
        posture: { caution: 0.9, directness: 0.9 },
        metadata: {},
        createdAt: '2026-09-01T00:00:00Z',
        updatedAt: '2026-09-01T00:00:00Z',
      };

      const mockRegistry = {
        getPersona: jest.fn().mockReturnValue(mockPersona),
        updatePersona: jest.fn().mockResolvedValue(mockPersona),
      } as unknown as PersonaRegistryService;

      const mockRunner = {
        runPersonaTask: jest.fn().mockResolvedValue({
          ok: true,
          output: 'All 42 services clean. Zero anomalies.',
          error: null,
        }),
      } as unknown as PersonaTaskRunner;

      const mockChannelRuntime = {
        deliverOutbound: jest.fn().mockResolvedValue({
          ok: true,
          messageId: 'msg_123',
        }),
      };

      const testDate = new Date(2026, 8, 16, 23, 0, 0); // 23:00

      const scheduler = new PersonaRoutineScheduler({
        personaRegistry: mockRegistry,
        personaRunner: mockRunner,
        centralChannelRuntime: mockChannelRuntime,
        clock: () => testDate,
      });

      scheduler.syncPersonaRoutines(mockPersona);

      // Trigger cron tick matching 23:00
      const outcomes = await scheduler.evaluateCronTick(testDate);
      expect(outcomes).toHaveLength(1);
      expect(outcomes[0]?.ok).toBe(true);
      expect(outcomes[0]?.routineId).toBe('nightly_sweep');
      expect(outcomes[0]?.delivered).toBe(true);
      expect(outcomes[0]?.output).toContain('All 42 services clean');

      // Outbound delivery verified
      expect(mockChannelRuntime.deliverOutbound).toHaveBeenCalledWith(
        expect.objectContaining({
          channelId: 'discord',
          message: expect.stringContaining('[Routine @sentinel_bot: Nightly Security Sweep]'),
        }),
      );

      // Verified persistence back to persona registry
      expect(mockRegistry.updatePersona).toHaveBeenCalledWith(
        'sentinel_bot',
        expect.objectContaining({
          scheduleRoutines: expect.arrayContaining([
            expect.objectContaining({
              id: 'nightly_sweep',
              lastRunAt: testDate.toISOString(),
            }),
          ]),
        }),
      );
    });

    it('routes through pipeline executor if task prompt contains ->', async () => {
      const routine: PersonaRoutine = {
        id: 'chained_brief',
        name: 'Chained Brief',
        cronExpression: '0 9 * * *',
        taskPrompt: '@researcher gather stats -> @writer draft brief',
        targetChannel: null,
        enabled: true,
      };

      const mockPersona: Persona = {
        id: 'coordinator',
        name: 'Coordinator',
        role: 'Pipeline Coordinator',
        avatar: 'gear',
        systemPrompt: 'Coordinates pipelines.',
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

      const mockRegistry = {
        getPersona: jest.fn().mockReturnValue(mockPersona),
        updatePersona: jest.fn().mockResolvedValue(mockPersona),
      } as unknown as PersonaRegistryService;

      const mockRunner = {
        runPersonaTask: jest.fn(),
      } as unknown as PersonaTaskRunner;

      const mockPipelineExecutor = {
        executePipeline: jest.fn().mockResolvedValue({
          ok: true,
          finalOutput: 'Chained pipeline completed successfully.',
          stageReceipts: [],
        }),
      } as unknown as PersonaPipelineExecutor;

      const scheduler = new PersonaRoutineScheduler({
        personaRegistry: mockRegistry,
        personaRunner: mockRunner,
        pipelineExecutor: mockPipelineExecutor,
      });

      const outcome = await scheduler.triggerRoutine('coordinator', 'chained_brief');
      expect(outcome.ok).toBe(true);
      expect(outcome.output).toBe('Chained pipeline completed successfully.');
      expect(mockPipelineExecutor.executePipeline).toHaveBeenCalledWith({
        chain: ['coordinator'],
        initialPrompt: '@researcher gather stats -> @writer draft brief',
      });
      expect(mockRunner.runPersonaTask).not.toHaveBeenCalled();
    });
  });
});
