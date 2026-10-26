import { PersonaPipelineExecutor } from '../../../../src/domain/execution/infrastructure/agent/roster/PersonaPipelineExecutor.js';
import type { PersonaRegistryService } from '../../../../src/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { PersonaTaskRunner } from '../../../../src/domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import type { Persona } from '../../../../src/domain/execution/infrastructure/agent/roster/PersonaContract.js';

describe('PersonaPipelineExecutor', () => {
  const researcher: Persona = {
    id: 'researcher',
    name: 'Security Researcher',
    role: 'Auditor',
    avatar: 'microscope',
    systemPrompt: 'Find vulnerabilities.',
    isolationMode: 'direct',
    passiveInspectionEnabled: false,
    scheduleRoutines: [],
    createdAt: '2026-05-17T00:00:00.000Z',
    updatedAt: '2026-05-17T00:00:00.000Z',
  };

  const executor: Persona = {
    id: 'executor',
    name: 'Fix Implementer',
    role: 'Engineer',
    avatar: 'hammer',
    systemPrompt: 'Apply surgical fixes.',
    isolationMode: 'direct',
    passiveInspectionEnabled: false,
    scheduleRoutines: [],
    createdAt: '2026-05-17T00:00:00.000Z',
    updatedAt: '2026-05-17T00:00:00.000Z',
  };

  function createMockRegistry(personas: Record<string, Persona> = { researcher, executor }): PersonaRegistryService {
    return {
      getPersona: jest.fn((id: string) => personas[id.toLowerCase()] || undefined),
    } as unknown as PersonaRegistryService;
  }

  function createMockRunner(runFn?: jest.Mock): PersonaTaskRunner {
    return {
      runPersonaTask: runFn || jest.fn().mockImplementation(async (input) => ({
        ok: true,
        output: `Output for @${input.persona.id} on '${input.prompt}'`,
      })),
    };
  }

  it('executes sequential pipeline chain feeding stage N output into stage N+1 prompt', async () => {
    const runMock = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        output: 'Vulnerability found: unvalidated JWT signature in auth.ts',
      })
      .mockResolvedValueOnce({
        ok: true,
        output: 'Fix applied: verified JWT signature with secret key.',
      });

    const registry = createMockRegistry();
    const runner = createMockRunner(runMock);
    const executorService = new PersonaPipelineExecutor(registry, runner);

    const result = await executorService.executePipeline({
      chain: ['researcher', 'executor'],
      initialPrompt: 'Audit authentication in module X',
    });

    expect(result.ok).toBe(true);
    expect(result.finalOutput).toBe('Fix applied: verified JWT signature with secret key.');
    expect(result.chain).toEqual(['researcher', 'executor']);
    expect(result.receipts).toHaveLength(2);

    expect(result.receipts[0]).toMatchObject({
      stageIndex: 1,
      personaId: 'researcher',
      status: 'completed',
      output: 'Vulnerability found: unvalidated JWT signature in auth.ts',
    });
    expect(result.receipts[1]).toMatchObject({
      stageIndex: 2,
      personaId: 'executor',
      status: 'completed',
      inputPrompt: 'Vulnerability found: unvalidated JWT signature in auth.ts',
      output: 'Fix applied: verified JWT signature with secret key.',
    });

    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it('executes pipeline with per-stage prompts (@researcher find -> @executor fix)', async () => {
    const runMock = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        output: 'Missing index on tenant_id column in orders table.',
      })
      .mockResolvedValueOnce({
        ok: true,
        output: 'Added migration: CREATE INDEX idx_orders_tenant_id.',
      });

    const registry = createMockRegistry();
    const runner = createMockRunner(runMock);
    const executorService = new PersonaPipelineExecutor(registry, runner);

    const result = await executorService.executePipeline({
      chain: [
        { personaId: 'researcher', stagePrompt: 'Find missing database indexes' },
        { personaId: 'executor', stagePrompt: 'Generate SQL migration' },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.finalOutput).toBe('Added migration: CREATE INDEX idx_orders_tenant_id.');
    expect(runMock).toHaveBeenCalledTimes(2);

    const secondCallPrompt = runMock.mock.calls[1][0].prompt;
    expect(secondCallPrompt).toContain('Generate SQL migration');
    expect(secondCallPrompt).toContain('Missing index on tenant_id');
  });

  it('fails closed immediately when a stage fails and halts downstream stages', async () => {
    const runMock = jest.fn().mockResolvedValueOnce({
      ok: false,
      output: '',
      error: 'Disk read failed on target module',
    });

    const registry = createMockRegistry();
    const runner = createMockRunner(runMock);
    const executorService = new PersonaPipelineExecutor(registry, runner);

    const result = await executorService.executePipeline({
      chain: ['researcher', 'executor'],
      initialPrompt: 'Audit authentication',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Pipeline stage 1 (@researcher) failed: Disk read failed');
    expect(result.receipts).toHaveLength(1);
    expect(result.receipts[0]!.status).toBe('failed');
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it('rejects pipeline execution when any persona in chain is not registered', async () => {
    const registry = createMockRegistry();
    const runner = createMockRunner();
    const executorService = new PersonaPipelineExecutor(registry, runner);

    const result = await executorService.executePipeline({
      chain: ['researcher', 'unknown-bot'],
      initialPrompt: 'Audit authentication',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("Persona '@unknown-bot' not found in registry.");
    expect(runner.runPersonaTask).not.toHaveBeenCalled();
  });

  it('rejects pipeline execution when chain contains fewer than 2 stages', async () => {
    const registry = createMockRegistry();
    const runner = createMockRunner();
    const executorService = new PersonaPipelineExecutor(registry, runner);

    const result = await executorService.executePipeline({
      chain: ['researcher'],
      initialPrompt: 'Audit authentication',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Pipeline requires at least 2 persona stages');
    expect(runner.runPersonaTask).not.toHaveBeenCalled();
  });
});
