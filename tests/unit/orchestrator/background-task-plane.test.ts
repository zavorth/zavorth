import {
  UniversalBackgroundTaskPlane,
  ICompletionNotifier,
  OriginMetadata,
  BackgroundTaskDefinition,
} from '../../../src/domain/execution/orchestrator/UniversalBackgroundTaskPlane.js';
import { TaskManager } from '../../../src/domain/execution/orchestrator/TaskManager.js';
import { Task } from '../../../src/contracts/core/TaskContract.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('Pillar 4: Universal Decoupled Background Task Plane', () => {
  let plane: UniversalBackgroundTaskPlane;

  beforeEach(() => {
    plane = new UniversalBackgroundTaskPlane();
  });

  afterEach(() => {
    plane.dispose();
  });

  it('enforces idempotencyKey deduplication across background submissions', async () => {
    let callCount = 0;
    const def: BackgroundTaskDefinition<string> = {
      name: 'idempotent-work',
      idempotencyKey: 'idem-42',
      execute: async () => {
        callCount++;
        await new Promise((r) => setTimeout(r, 10));
        return 'success';
      },
    };

    const first = await plane.submitTask(def);
    const second = await plane.submitTask(def);

    expect(first.id).toBe(second.id);

    const res = await plane.waitForJob(first.id);
    expect(res.success).toBe(true);
    expect(res.data).toBe('success');
    expect(callCount).toBe(1);
  });

  it('supports cancellation via AbortController with formal status update', async () => {
    const def: BackgroundTaskDefinition<string> = {
      name: 'long-job',
      execute: async (signal) => {
        return new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => resolve('done'), 1000);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new Error('aborted'));
          });
        });
      },
    };

    const record = await plane.submitTask(def);
    const cancelled = await plane.cancelJob(record.id, 'User cancelled');
    expect(cancelled).toBe(true);

    const res = await plane.waitForJob(record.id);
    expect(res.success).toBe(false);
    expect(res.error).toContain('User cancelled');
    expect(plane.getJob(record.id)?.status).toBe('cancelled');
  });

  it('executes retries with backoff and marks failed when retries are exhausted', async () => {
    let attempts = 0;
    const def: BackgroundTaskDefinition<string> = {
      name: 'failing-job',
      retryPolicy: {
        maxRetries: 2,
        backoffMs: 15,
        backoffMultiplier: 1.5,
      },
      execute: async () => {
        attempts++;
        throw new Error(`Attempt ${attempts} failed`);
      },
    };

    const record = await plane.submitTask(def);
    const res = await plane.waitForJob(record.id);

    expect(res.success).toBe(false);
    expect(attempts).toBe(3);
    expect(plane.getJob(record.id)?.status).toBe('failed');
  });

  it('expires tasks when ttlMs is exceeded', async () => {
    const def: BackgroundTaskDefinition<string> = {
      name: 'timed-task',
      ttlMs: 30,
      execute: async () => {
        await new Promise((r) => setTimeout(r, 150));
        return 'too late';
      },
    };

    const record = await plane.submitTask(def);
    const res = await plane.waitForJob(record.id);

    expect(res.success).toBe(false);
    expect(res.error).toContain('TTL expired');
    expect(plane.getJob(record.id)?.status).toBe('expired');
  });

  it('delivers decoupled completion notification via ICompletionNotifier and OriginMetadata', async () => {
    const notifier: ICompletionNotifier = {
      notifyCompletion: jest.fn().mockResolvedValue(undefined),
    };
    plane.setNotifier(notifier);

    const origin: OriginMetadata = {
      channelId: 'telegram',
      targetId: 'chat-100',
      actorId: 'user-200',
      locale: 'pt-BR',
      metadata: { surface: 'mobile' },
    };

    const record = await plane.submitTask({
      name: 'notified-work',
      origin,
      execute: async () => 'data-ready',
    });

    const res = await plane.waitForJob(record.id);
    expect(res.success).toBe(true);

    await new Promise((r) => setTimeout(r, 10));

    expect(notifier.notifyCompletion).toHaveBeenCalledWith(
      origin,
      expect.objectContaining({
        jobId: record.id,
        success: true,
        data: 'data-ready',
      }),
    );
  });

  it('integrates with TaskManager to decouple channel notifications', async () => {
    const notifier: ICompletionNotifier = {
      notifyCompletion: jest.fn().mockResolvedValue(undefined),
    };
    const taskRepo = asPartial({
      save: jest.fn(),
      getById: jest.fn(),
      getPendingTasks: jest.fn().mockReturnValue([]),
      getRecentTasks: jest.fn().mockReturnValue([]),
      getLatestTaskForUser: jest.fn(),
    });
    const taskManager = new TaskManager(taskRepo, asPartial({ log: jest.fn() }), notifier);

    const task: Task = taskManager.createPendingTask(
      'chat-abc',
      'user-xyz',
      '/run test',
      '/run test',
      '/run',
      'discord',
      { locale: 'en-US' },
    );

    taskManager.advanceState(task, 'parsed');
    taskManager.advanceState(task, 'running');
    taskManager.advanceState(task, 'completed');

    expect(notifier.notifyCompletion).toHaveBeenCalledTimes(1);
    expect(notifier.notifyCompletion).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'discord',
        targetId: 'chat-abc',
        actorId: 'user-xyz',
        locale: 'en-US',
      }),
      expect.objectContaining({
        jobId: task.task_id,
        success: true,
      }),
    );
  });
});
