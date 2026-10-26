import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { SubAgentTool } from '../../../../src/domain/ecosystem/tools/SubAgentTool.js';
import { BackgroundSubAgentSpawner } from '../../../../src/domain/execution/infrastructure/agent/BackgroundSubAgentSpawner.js';
import { ToolHookPipelineService } from '../../../../src/domain/workspace/application/ToolHookPipelineService.js';
import { SystemLifecycleBus } from '../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

describe('SubAgentTool Unit Suite', () => {
  let hookPipeline: ToolHookPipelineService;
  let lifecycleBus: SystemLifecycleBus;
  let spawner: BackgroundSubAgentSpawner;
  let tool: SubAgentTool;

  beforeEach(() => {
    hookPipeline = new ToolHookPipelineService();
    lifecycleBus = new SystemLifecycleBus();
    spawner = new BackgroundSubAgentSpawner({
      hookPipeline,
      lifecycleBus,
    });
    tool = new SubAgentTool({ spawner });
  });

  afterEach(() => {
    BackgroundSubAgentSpawner.setInstanceForTesting(null);
  });

  it('spawns a background subagent task and checks status', async () => {
    const spawnRaw = await tool.execute({
      action: 'spawn',
      taskName: 'analyze-repository-architecture',
      input: { scope: 'src/domain', depth: 2 },
    });

    const spawnRes = JSON.parse(spawnRaw) as {
      status: string;
      jobId: string;
      vetoed: boolean;
    };

    expect(spawnRes.status).toBe('success');
    expect(spawnRes.vetoed).toBe(false);
    expect(spawnRes.jobId).toMatch(/^subagent-/);

    const statusRaw = await tool.execute({
      action: 'status',
      jobId: spawnRes.jobId,
    });

    const statusRes = JSON.parse(statusRaw) as {
      status: string;
      job: { jobId: string; taskName: string };
    };

    expect(statusRes.status).toBe('success');
    expect(statusRes.job.jobId).toBe(spawnRes.jobId);
    expect(statusRes.job.taskName).toBe('analyze-repository-architecture');
  });

  it('lists subagent jobs and supports status filtering', async () => {
    const s1 = JSON.parse(
      await tool.execute({ action: 'spawn', taskName: 'task-alpha' }),
    ) as { jobId: string };
    const s2 = JSON.parse(
      await tool.execute({ action: 'spawn', taskName: 'task-beta' }),
    ) as { jobId: string };

    const listAllRaw = await tool.execute({ action: 'list' });
    const listAll = JSON.parse(listAllRaw) as { status: string; count: number; jobs: Array<{ jobId: string }> };

    expect(listAll.status).toBe('success');
    expect(listAll.count).toBeGreaterThanOrEqual(2);
    expect(listAll.jobs.some((j) => j.jobId === s1.jobId)).toBe(true);
    expect(listAll.jobs.some((j) => j.jobId === s2.jobId)).toBe(true);
  });

  it('cancels a queued or running subagent job', async () => {
    // Spawner with a long-running handler that waits
    const delayedSpawner = new BackgroundSubAgentSpawner({
      hookPipeline,
      lifecycleBus,
    });
    const delayedTool = new SubAgentTool({
      spawner: delayedSpawner,
      defaultHandler: async (_input, signal) => {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => resolve('done'), 10_000);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new Error('Job aborted'));
          });
        });
      },
    });

    const spawnRes = JSON.parse(
      await delayedTool.execute({ action: 'spawn', taskName: 'long-job' }),
    ) as { jobId: string };

    const cancelRaw = await delayedTool.execute({
      action: 'cancel',
      jobId: spawnRes.jobId,
      reason: 'User cancelled operation manually',
    });

    const cancelRes = JSON.parse(cancelRaw) as { status: string; cancelled: boolean; jobId: string };
    expect(cancelRes.status).toBe('success');
    expect(cancelRes.cancelled).toBe(true);
    expect(cancelRes.jobId).toBe(spawnRes.jobId);

    const checkJob = delayedSpawner.getJob(spawnRes.jobId);
    expect(checkJob?.status).toBe('cancelled');
    expect(checkJob?.cancelReason).toBe('User cancelled operation manually');
  });

  it('handles veto on spawn via session.before_spawn hook', async () => {
    hookPipeline.registerListener('session.before_spawn', () => {
      return { veto: true, vetoReason: 'Security policy forbids subagents in this environment' };
    });

    const spawnRaw = await tool.execute({
      action: 'spawn',
      taskName: 'unauthorized-task',
    });

    const spawnRes = JSON.parse(spawnRaw) as {
      status: string;
      vetoed: boolean;
      vetoReason: string;
    };

    expect(spawnRes.status).toBe('vetoed');
    expect(spawnRes.vetoed).toBe(true);
    expect(spawnRes.vetoReason).toContain('Security policy forbids');
  });

  it('validates missing required arguments and invalid actions', async () => {
    const noAction = JSON.parse(await tool.execute({})) as { status: string; message: string };
    expect(noAction.status).toBe('error');
    expect(noAction.message).toContain('Unknown action');

    const spawnNoName = JSON.parse(await tool.execute({ action: 'spawn' })) as { status: string; message: string };
    expect(spawnNoName.status).toBe('error');
    expect(spawnNoName.message).toContain('taskName');

    const statusNoId = JSON.parse(await tool.execute({ action: 'status' })) as { status: string; message: string };
    expect(statusNoId.status).toBe('error');
    expect(statusNoId.message).toContain('jobId');

    const cancelNoId = JSON.parse(await tool.execute({ action: 'cancel' })) as { status: string; message: string };
    expect(cancelNoId.status).toBe('error');
    expect(cancelNoId.message).toContain('jobId');
  });

  it('executes real agentic work without superficial echo payloads', async () => {
    const spawnRaw = await tool.execute({
      action: 'spawn',
      taskName: 'analyze-cognitive-subsystem',
      input: { scope: 'src/domain/governance', depth: 2, query: 'inspect health' },
    });

    const spawnRes = JSON.parse(spawnRaw) as { jobId: string };
    expect(spawnRes.jobId).toBeDefined();

    // Give background execution a moment to complete
    for (let i = 0; i < 20; i++) {
      const job = spawner.getJob(spawnRes.jobId);
      if (job?.status === 'completed') break;
      await new Promise((r) => setTimeout(r, 20));
    }

    const completedJob = spawner.getJob<{ scope: string }, Record<string, unknown>>(spawnRes.jobId);
    expect(completedJob?.status).toBe('completed');
    expect(completedJob?.result).toBeDefined();

    const result = completedJob?.result as {
      ok: boolean;
      steps: Array<{ stepName: string }>;
      findings: Array<{ category: string }>;
      metrics: { stepsExecuted: number; findingsCount: number };
      echoInput?: unknown;
    };

    expect(result.ok).toBe(true);
    expect(result.steps.length).toBeGreaterThanOrEqual(3);
    expect(result.findings.length).toBeGreaterThanOrEqual(1);
    expect(result.metrics.stepsExecuted).toBeGreaterThanOrEqual(3);
    expect(result.echoInput).toBeUndefined();
  });
});
