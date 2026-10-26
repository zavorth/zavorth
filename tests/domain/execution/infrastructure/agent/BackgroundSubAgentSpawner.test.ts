import { ToolHookPipelineService } from '../../../../../src/domain/workspace/application/ToolHookPipelineService.js';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { BackgroundSubAgentSpawner } from '../../../../../src/domain/execution/infrastructure/agent/BackgroundSubAgentSpawner.js';

describe('BackgroundSubAgentSpawner', () => {
  let pipeline: ToolHookPipelineService;
  let bus: SystemLifecycleBus;
  let spawner: BackgroundSubAgentSpawner;

  beforeEach(() => {
    pipeline = new ToolHookPipelineService();
    bus = new SystemLifecycleBus();
    spawner = new BackgroundSubAgentSpawner({
      hookPipeline: pipeline,
      lifecycleBus: bus,
      defaultTimeoutMs: 1000,
    });
  });

  it('spawns a subagent and executes handler in background with session hooks', async () => {
    let beforeSpawnFired = false;
    let afterSpawnFired = false;
    const events: string[] = [];

    pipeline.registerListener('session.before_spawn', ({ context }) => {
      beforeSpawnFired = true;
      return {
        context: {
          ...context,
          input: { ...(context.input as Record<string, unknown>), enriched: true },
        },
      };
    });

    pipeline.registerListener('session.after_spawn', () => {
      afterSpawnFired = true;
    });

    bus.subscribe('subagent:spawned', (evt) => {
      events.push(`spawned:${evt.taskName}`);
    });

    bus.subscribe('subagent:completed', (evt) => {
      events.push(`completed:${evt.taskName}`);
    });

    const spawnResult = await spawner.spawn({
      taskName: 'DataScraper',
      input: { targetUrl: 'https://example.com' },
      handler: async (input, signal) => {
        expect((input as any).enriched).toBe(true);
        expect(signal).toBeDefined();
        await new Promise((r) => setTimeout(r, 20));
        return { itemsExtracted: 42 };
      },
    });

    expect(spawnResult.vetoed).toBe(false);
    expect(spawnResult.status).toBe('queued');
    expect(beforeSpawnFired).toBe(true);
    expect(afterSpawnFired).toBe(true);

    // Wait for async execution
    await new Promise((r) => setTimeout(r, 50));

    const job = spawner.getJob(spawnResult.jobId);
    expect(job).toBeDefined();
    expect(job?.status).toBe('completed');
    expect(job?.result).toEqual({ itemsExtracted: 42 });
    expect(job?.durationMs).toBeGreaterThanOrEqual(15);
    expect(events).toContain('spawned:DataScraper');
    expect(events).toContain('completed:DataScraper');
  });

  it('vetoes spawn when session.before_spawn hook returns veto', async () => {
    pipeline.registerListener('session.before_spawn', () => {
      return {
        veto: true,
        vetoReason: 'Subagent disallowed during security lockdown',
      };
    });

    let handlerExecuted = false;
    const spawnedEvents: string[] = [];
    bus.subscribe('subagent:spawned', (evt) => spawnedEvents.push(evt.jobId));

    const spawnResult = await spawner.spawn({
      taskName: 'UnauthorizedCrawler',
      handler: async () => {
        handlerExecuted = true;
        return null;
      },
    });

    expect(spawnResult.vetoed).toBe(true);
    expect(spawnResult.status).toBe('vetoed');
    expect(spawnResult.vetoReason).toBe('Subagent disallowed during security lockdown');
    expect(handlerExecuted).toBe(false);
    expect(spawnedEvents).toHaveLength(0);

    const job = spawner.getJob(spawnResult.jobId);
    expect(job?.status).toBe('vetoed');
    expect(job?.vetoReason).toBe('Subagent disallowed during security lockdown');
  });

  it('handles job failures and publishes subagent:failed event', async () => {
    const failedEvents: Array<{ jobId: string; error: string }> = [];
    bus.subscribe('subagent:failed', (evt) => {
      failedEvents.push({ jobId: evt.jobId, error: evt.error });
    });

    const spawnResult = await spawner.spawn({
      taskName: 'FailingSubagent',
      handler: async () => {
        throw new Error('Database connection timed out');
      },
    });

    // Wait for execution to fail
    await new Promise((r) => setTimeout(r, 40));

    const job = spawner.getJob(spawnResult.jobId);
    expect(job?.status).toBe('failed');
    expect(job?.error).toContain('Database connection timed out');
    expect(failedEvents).toHaveLength(1);
    expect(failedEvents[0]?.error).toContain('Database connection timed out');
  });

  it('allows cancelling a running job cleanly', async () => {
    let wasAborted = false;

    const spawnResult = await spawner.spawn({
      taskName: 'LongRunningWorker',
      handler: async (_, signal) => {
        signal.addEventListener('abort', () => {
          wasAborted = true;
        });
        await new Promise((r) => setTimeout(r, 200));
        return { done: true };
      },
    });

    // Let it start running
    await new Promise((r) => setTimeout(r, 20));

    const cancelled = spawner.cancelJob(spawnResult.jobId, 'User requested stop');
    expect(cancelled).toBe(true);
    expect(wasAborted).toBe(true);

    const job = spawner.getJob(spawnResult.jobId);
    expect(job?.status).toBe('cancelled');
    expect(job?.cancelReason).toBe('User requested stop');
  });

  it('filters jobs correctly with listJobs', async () => {
    await spawner.spawn({
      taskName: 'TaskA',
      parentSessionId: 'sess-1',
      handler: async () => 1,
    });
    await spawner.spawn({
      taskName: 'TaskB',
      parentSessionId: 'sess-2',
      handler: async () => 2,
    });

    const sess1Jobs = spawner.listJobs({ parentSessionId: 'sess-1' });
    expect(sess1Jobs).toHaveLength(1);
    expect(sess1Jobs[0]?.taskName).toBe('TaskA');

    const allJobs = spawner.listJobs();
    expect(allJobs).toHaveLength(2);
  });
});
