import { EnsemblePersonaTaskRunner } from '../../../../src/domain/execution/infrastructure/agent/roster/EnsemblePersonaTaskRunner.js';
import type { ZavorthEnsembleService } from '../../../../src/domain/execution/agents/ZavorthEnsembleService.js';
import type { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { Persona } from '../../../../src/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import { z } from 'zod';

describe('EnsemblePersonaTaskRunner', () => {
  const basePersona: Persona = {
    id: 'sql-guru',
    name: 'SQL Guru',
    role: 'Database Specialist',
    avatar: 'database',
    systemPrompt: 'You are the SQL GURU. Optimize queries strictly.',
    isolationMode: 'direct',
    passiveInspectionEnabled: false,
    scheduleRoutines: [],
    createdAt: '2026-05-17T00:00:00.000Z',
    updatedAt: '2026-05-17T00:00:00.000Z',
  };

  function createMockEnsemble(overrides: Partial<ZavorthEnsembleService> = {}): ZavorthEnsembleService {
    return {
      launchSwarm: jest.fn(() => ({
        swarmId: 'swarm-test-1',
        status: 'running',
        objective: 'task prompt',
        roles: [],
        startedAt: new Date().toISOString(),
        finishedAt: null,
        synthesizedOutput: null,
      })),
      ...overrides,
    } as unknown as ZavorthEnsembleService;
  }

  it('delegates a persona task to the ensemble with the persona system prompt', async () => {
    const ensemble = createMockEnsemble();
    const runner = new EnsemblePersonaTaskRunner(ensemble);
    const result = await runner.runPersonaTask({
      persona: basePersona,
      prompt: 'Optimize the slow join in users table',
    });

    expect(result.ok).toBe(true);
    expect(result.output).toContain('swarm-test-1');
    const launch = (ensemble.launchSwarm as jest.Mock).mock.calls[0][0];
    expect(launch.objective).toBe('Optimize the slow join in users table');
    expect(launch.roles[0].id).toBe('sql-guru');
    expect(launch.roles[0].systemPrompt).toContain('SQL GURU');
  });

  it('honors isolated persona modes by forwarding isolation to the swarm role when certified', async () => {
    const ensemble = createMockEnsemble();
    const runner = new EnsemblePersonaTaskRunner(ensemble, null, null, {
      backendCertifier: () => true,
    });
    await runner.runPersonaTask({
      persona: { ...basePersona, isolationMode: 'docker' },
      prompt: 'Scrape pricing pages',
    });

    const launch = (ensemble.launchSwarm as jest.Mock).mock.calls[0][0];
    expect(launch.isolationMode).toBe('docker');
    expect(launch.roles[0].isolation.mode).toBe('docker');
  });

  it('honestly refuses execution when isolated backend is not certified on this host', async () => {
    const ensemble = createMockEnsemble();
    const runner = new EnsemblePersonaTaskRunner(ensemble, null, null, {
      backendCertifier: () => false,
    });
    const result = await runner.runPersonaTask({
      persona: { ...basePersona, isolationMode: 'docker' },
      prompt: 'Scrape pricing pages',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBe('isolated backend not certified on this host');
    expect(ensemble.launchSwarm).not.toHaveBeenCalled();
  });

  it('falls back to direct isolation for trusted persona modes', async () => {
    const ensemble = createMockEnsemble();
    const runner = new EnsemblePersonaTaskRunner(ensemble);
    await runner.runPersonaTask({
      persona: basePersona,
      prompt: 'Write tests',
    });

    const launch = (ensemble.launchSwarm as jest.Mock).mock.calls[0][0];
    expect(launch.roles[0].isolation.mode).toBe('direct');
  });

  it('returns a typed failure when the prompt is empty', async () => {
    const ensemble = createMockEnsemble();
    const runner = new EnsemblePersonaTaskRunner(ensemble);
    const result = await runner.runPersonaTask({
      persona: basePersona,
      prompt: '   ',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/cannot be empty/);
    expect(ensemble.launchSwarm).not.toHaveBeenCalled();
  });

  it('returns a typed failure when the ensemble launch throws', async () => {
    const ensemble = createMockEnsemble({
      launchSwarm: jest.fn(() => { throw new Error('no roles'); }),
    });
    const runner = new EnsemblePersonaTaskRunner(ensemble);
    const result = await runner.runPersonaTask({
      persona: basePersona,
      prompt: 'Run heavy migration',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/no roles/);
  });

  describe('llm runtime path', () => {
    function createMockLlmRuntime(overrides: Partial<Pick<LlmRuntimeService, 'chatDetailed'>> = {}): Pick<LlmRuntimeService, 'chatDetailed'> {
      return {
        chatDetailed: jest.fn().mockResolvedValue({
          providerName: 'test-provider',
          modelName: 'test-model',
          response: { content: 'Optimized query plan delivered.', toolCalls: [], finishReason: 'stop' },
          route: { source: 'LlmRuntimeService' },
        }),
        ...overrides,
      };
    }

    it('dispatches through chatDetailed with the persona system prompt and telemetry', async () => {
      const llmRuntime = createMockLlmRuntime();
      const ensemble = createMockEnsemble();
      const runner = new EnsemblePersonaTaskRunner(ensemble, llmRuntime);
      const result = await runner.runPersonaTask({
        persona: basePersona,
        prompt: 'Optimize the slow join in users table',
        sessionId: 'session-1',
      });

      expect(result.ok).toBe(true);
      expect(result.output).toBe('Optimized query plan delivered.');
      expect(ensemble.launchSwarm).not.toHaveBeenCalled();
      const [messages, tools, options] = (llmRuntime.chatDetailed as jest.Mock).mock.calls[0];
      expect(messages[0]).toEqual({ role: 'system', content: basePersona.systemPrompt });
      expect(messages[1]).toEqual({ role: 'user', content: 'Optimize the slow join in users table' });
      expect(tools).toEqual([]);
      expect(options.telemetry).toMatchObject({
        surface: 'persona-task-runner',
        runId: 'persona:sql-guru',
        sessionId: 'session-1',
      });
    });

    it('materializes persona.allowedTools via ToolRegistry when provided', async () => {
      const llmRuntime = createMockLlmRuntime();
      const mockToolRegistry = {
        getToolDefinitions: jest.fn(() => [
          { name: 'read_file', description: 'Read a file', parameters: {} },
          { name: 'write_file', description: 'Write a file', parameters: {} },
          { name: 'search', description: 'Search the web', parameters: {} },
        ]),
      };
      const runner = new EnsemblePersonaTaskRunner({
        llmRuntime,
        toolRegistry: mockToolRegistry,
      });

      const result = await runner.runPersonaTask({
        persona: {
          ...basePersona,
          allowedTools: ['read_file', 'search'],
        },
        prompt: 'Search the codebase',
      });

      expect(result.ok).toBe(true);
      const [, tools] = (llmRuntime.chatDetailed as jest.Mock).mock.calls[0];
      expect(tools).toHaveLength(2);
      expect(tools.map((t: { name: string }) => t.name)).toEqual(['read_file', 'search']);
    });

    it('registers a delegation card and keeps unprovable persona tools unexposed (real lineage, fail-closed)', async () => {
      const llmRuntime = createMockLlmRuntime();
      const mockToolRegistry = {
        getToolDefinitions: jest.fn(() => [
          { name: 'read_file', description: 'Read a file', parameters: {} },
        ]),
      };
      const runner = new EnsemblePersonaTaskRunner({
        llmRuntime,
        toolRegistry: mockToolRegistry,
      });

      const result = await runner.runPersonaTask({
        persona: {
          ...basePersona,
          allowedTools: ['read_file', 'shell.exec'],
        },
        prompt: 'Inspect and run the suite',
        sessionId: 'session-lineage',
      });

      // Dispatch proceeds with the provable subset only...
      expect(result.ok).toBe(true);
      const [, tools] = (llmRuntime.chatDetailed as jest.Mock).mock.calls[0];
      expect(tools.map((t: { name: string }) => t.name)).toEqual(['read_file']);
      // ...and the amplification request produced an operator-resolvable card.
      const { getUnifiedApprovalHarness } = await import(
        '../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js'
      );
      const pending = getUnifiedApprovalHarness()
        .getQueueService()
        .getPendingItems({ sessionId: 'session-lineage' });
      expect(pending).toHaveLength(1);
      expect(pending[0]?.actionName).toBe('delegation:mandate:persona:sql-guru');
      expect(pending[0]?.riskLevel).toBe('high');
    });

    it('wires the governed tool proxy through the typed manifest port when getTool is provided', async () => {
      const llmRuntime = createMockLlmRuntime();
      const manifestEntry = {
        name: 'read_file',
        description: 'Read a file',
        schema: z.record(z.string(), z.unknown()),
        execute: jest.fn().mockResolvedValue('file-contents'),
      };
      const mockToolRegistry = {
        getToolDefinitions: jest.fn(() => [
          { name: 'read_file', description: 'Read a file', parameters: {} },
        ]),
        getTool: jest.fn((name: string) => (name === 'read_file' ? manifestEntry : undefined)),
      };
      const runner = new EnsemblePersonaTaskRunner({
        llmRuntime,
        toolRegistry: mockToolRegistry,
      });

      const result = await runner.runPersonaTask({
        persona: {
          ...basePersona,
          allowedTools: ['read_file'],
        },
        prompt: 'Search the codebase',
      });

      expect(result.ok).toBe(true);
      expect(mockToolRegistry.getTool).toHaveBeenCalledTimes(0);
      const [, tools] = (llmRuntime.chatDetailed as jest.Mock).mock.calls[0];
      expect(tools.map((t: { name: string }) => t.name)).toEqual(['read_file']);
    });

    it('blocks egress when prompt targets a domain outside persona.allowedDomains', async () => {
      const llmRuntime = createMockLlmRuntime();
      const runner = new EnsemblePersonaTaskRunner({
        llmRuntime,
      });

      const result = await runner.runPersonaTask({
        persona: {
          ...basePersona,
          allowedDomains: ['github.com'],
        },
        prompt: 'Check the release on https://malicious-site.com/payload',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('egress domain denied');
      expect(llmRuntime.chatDetailed).not.toHaveBeenCalled();
    });

    it('permits egress when prompt targets an allowlisted domain', async () => {
      const llmRuntime = createMockLlmRuntime();
      const runner = new EnsemblePersonaTaskRunner({
        llmRuntime,
      });

      const result = await runner.runPersonaTask({
        persona: {
          ...basePersona,
          allowedDomains: ['github.com'],
        },
        prompt: 'Check the repository at https://github.com/org/repo',
      });

      expect(result.ok).toBe(true);
      expect(llmRuntime.chatDetailed).toHaveBeenCalled();
    });

    it('returns honest error when persona modelPreference cannot be resolved without credentials', async () => {
      const llmRuntime = createMockLlmRuntime();
      const runner = new EnsemblePersonaTaskRunner({
        llmRuntime,
      });

      const result = await runner.runPersonaTask({
        persona: {
          ...basePersona,
          modelPreference: 'nonexistent-exotic-provider/model-x',
        },
        prompt: 'Translate query',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('provider resolution failed');
      expect(llmRuntime.chatDetailed).not.toHaveBeenCalled();
    });

    it('returns an honest typed error when the LLM dispatch fails without falling back to the swarm', async () => {
      const llmRuntime = createMockLlmRuntime({
        chatDetailed: jest.fn().mockRejectedValue(new Error('No provider selected.')),
      });
      const ensemble = createMockEnsemble();
      const runner = new EnsemblePersonaTaskRunner(ensemble, llmRuntime);
      const result = await runner.runPersonaTask({
        persona: basePersona,
        prompt: 'Optimize the slow join',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('LLM dispatch failed');
      expect(result.error).toContain('No provider selected.');
      expect(ensemble.launchSwarm).not.toHaveBeenCalled();
    });

    it('returns a typed failure when the LLM returns an empty response', async () => {
      const llmRuntime = createMockLlmRuntime({
        chatDetailed: jest.fn().mockResolvedValue({
          providerName: 'test-provider',
          modelName: 'test-model',
          response: { content: null, toolCalls: [], finishReason: 'stop' },
          route: { source: 'LlmRuntimeService' },
        }),
      });
      const runner = new EnsemblePersonaTaskRunner(createMockEnsemble(), llmRuntime);
      const result = await runner.runPersonaTask({
        persona: basePersona,
        prompt: 'Optimize the slow join',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toMatch(/empty LLM response/);
    });
  });

  describe('retrySubagentTask', () => {
    it('retries upon transient failure and succeeds on subsequent attempt', async () => {
      let callCount = 0;
      const runner = new EnsemblePersonaTaskRunner(createMockEnsemble());
      jest.spyOn(runner, 'runPersonaTask').mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          return { ok: false, output: '', error: 'Temporary timeout' };
        }
        return { ok: true, output: 'Success after retry', error: null };
      });

      const result = await runner.retrySubagentTask('task-123', {
        persona: basePersona,
        prompt: 'Retryable operation',
      }, { maxRetries: 3, delayMs: 1 });

      expect(result.ok).toBe(true);
      expect(result.output).toBe('Success after retry');
      expect(callCount).toBe(2);
    });

    it('returns typed failure when retries are exhausted', async () => {
      const runner = new EnsemblePersonaTaskRunner(createMockEnsemble());
      jest.spyOn(runner, 'runPersonaTask').mockResolvedValue({
        ok: false,
        output: '',
        error: 'Persistent downstream failure',
      });

      const result = await runner.retrySubagentTask('task-999', {
        persona: basePersona,
        prompt: 'Failing operation',
      }, { maxRetries: 2, delayMs: 1 });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Task "task-999" failed after 2 attempt(s)');
      expect(result.error).toContain('Persistent downstream failure');
    });
  });
});
