import {
  UniversalBackgroundTaskPlane,
  ICompletionNotifier,
  OriginMetadata,
  BackgroundJobResult,
  BackgroundTaskDefinition,
} from '../../src/domain/execution/orchestrator/UniversalBackgroundTaskPlane.js';
import { TaskManager } from '../../src/domain/execution/orchestrator/TaskManager.js';
import { Task } from '../../src/contracts/core/TaskContract.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('UniversalBackgroundTaskPlane', () => {
  let plane: UniversalBackgroundTaskPlane;

  beforeEach(() => {
    plane = new UniversalBackgroundTaskPlane({ retentionWindowMs: 1000 });
  });

  afterEach(() => {
    plane.dispose();
  });

  describe('Task Submission & Execution', () => {
    it('executes a task to completion and produces valid result', async () => {
      const taskDef: BackgroundTaskDefinition<string> = {
        name: 'sample-task',
        execute: async () => 'hello world',
      };

      const record = await plane.submitTask(taskDef);
      expect(record.id).toBeDefined();
      expect(record.name).toBe('sample-task');

      const result = await plane.waitForJob<string>(record.id);
      expect(result.success).toBe(true);
      expect(result.data).toBe('hello world');
      expect(result.durationMs).toBeGreaterThanOrEqual(0);

      const jobRecord = plane.getJob(record.id);
      expect(jobRecord?.status).toBe('completed');
    });

    it('aliases submit to submitTask', async () => {
      const record = await plane.submit({
        name: 'alias-task',
        execute: async () => 42,
      });

      const result = await plane.waitForJob<number>(record.id);
      expect(result.success).toBe(true);
      expect(result.data).toBe(42);
    });
  });

  describe('Idempotency Deduplication', () => {
    it('deduplicates task submissions with the same idempotencyKey', async () => {
      let executeCount = 0;
      const taskDef: BackgroundTaskDefinition<number> = {
        name: 'dedup-task',
        idempotencyKey: 'idem-key-1',
        execute: async () => {
          executeCount++;
          await new Promise((r) => setTimeout(r, 20));
          return executeCount;
        },
      };

      const record1 = await plane.submitTask(taskDef);
      const record2 = await plane.submitTask(taskDef);

      expect(record1.id).toBe(record2.id);

      const result = await plane.waitForJob<number>(record1.id);
      expect(result.data).toBe(1);
      expect(executeCount).toBe(1);

      const retrieved = plane.getJobByIdempotencyKey('idem-key-1');
      expect(retrieved?.id).toBe(record1.id);
    });
  });

  describe('Cancellation via AbortController', () => {
    it('cancels a running task and signals abort to the executor', async () => {
      let receivedAbort = false;
      const taskDef: BackgroundTaskDefinition<string> = {
        name: 'cancellable-task',
        execute: async (signal) => {
          return new Promise<string>((resolve, reject) => {
            const timer = setTimeout(() => resolve('done'), 500);
            signal.addEventListener('abort', () => {
              clearTimeout(timer);
              receivedAbort = true;
              reject(new Error('aborted'));
            });
          });
        },
      };

      const record = await plane.submitTask(taskDef);
      const cancelSuccess = await plane.cancelJob(record.id, 'Operator aborted job');
      expect(cancelSuccess).toBe(true);

      const result = await plane.waitForJob(record.id);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Operator aborted job');
      expect(receivedAbort).toBe(true);

      const finalRecord = plane.getJob(record.id);
      expect(finalRecord?.status).toBe('cancelled');
    });

    it('returns false when attempting to cancel a non-existent or already finished job', async () => {
      const notFound = await plane.cancelJob('non-existent');
      expect(notFound).toBe(false);

      const finished = await plane.submitTask({
        name: 'quick',
        execute: async () => 'instant',
      });
      await plane.waitForJob(finished.id);

      const cancelledAfterCompletion = await plane.cancelJob(finished.id);
      expect(cancelledAfterCompletion).toBe(false);
    });
  });

  describe('Automatic Retry with Backoff', () => {
    it('retries a failing task according to retryPolicy and succeeds if subsequent attempt passes', async () => {
      let attempts = 0;
      const taskDef: BackgroundTaskDefinition<string> = {
        name: 'retry-task',
        retryPolicy: {
          maxRetries: 3,
          backoffMs: 10,
          backoffMultiplier: 1.5,
        },
        execute: async () => {
          attempts++;
          if (attempts < 3) {
            throw new Error(`Transient failure ${attempts}`);
          }
          return 'recovered';
        },
      };

      const record = await plane.submitTask(taskDef);
      const result = await plane.waitForJob<string>(record.id);

      expect(result.success).toBe(true);
      expect(result.data).toBe('recovered');
      expect(attempts).toBe(3);

      const finalRecord = plane.getJob(record.id);
      expect(finalRecord?.retryCount).toBe(2);
      expect(finalRecord?.status).toBe('completed');
    });

    it('marks task as failed when maxRetries is exhausted', async () => {
      let attempts = 0;
      const taskDef: BackgroundTaskDefinition<string> = {
        name: 'always-failing',
        retryPolicy: {
          maxRetries: 2,
          backoffMs: 10,
        },
        execute: async () => {
          attempts++;
          throw new Error(`Permanent error ${attempts}`);
        },
      };

      const record = await plane.submitTask(taskDef);
      const result = await plane.waitForJob(record.id);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Permanent error');
      expect(attempts).toBe(3); // 1 initial + 2 retries

      const finalRecord = plane.getJob(record.id);
      expect(finalRecord?.status).toBe('failed');
      expect(finalRecord?.retryCount).toBe(2);
    });
  });

  describe('TTL Expiration & Pruning', () => {
    it('expires tasks whose execution exceeds ttlMs', async () => {
      const taskDef: BackgroundTaskDefinition<string> = {
        name: 'slow-ttl-task',
        ttlMs: 40,
        execute: async (signal) => {
          return new Promise<string>((resolve) => {
            const timer = setTimeout(() => resolve('finished'), 200);
            signal.addEventListener('abort', () => clearTimeout(timer));
          });
        },
      };

      const record = await plane.submitTask(taskDef);
      const result = await plane.waitForJob(record.id);

      expect(result.success).toBe(false);
      expect(result.error).toContain('TTL expired');

      const finalRecord = plane.getJob(record.id);
      expect(finalRecord?.status).toBe('expired');
    });

    it('prunes expired and old terminal jobs past retention window', async () => {
      const shortPlane = new UniversalBackgroundTaskPlane({ retentionWindowMs: 50 });
      try {
        const record = await shortPlane.submitTask({
          name: 'quick-retention',
          execute: async () => 'done',
        });
        await shortPlane.waitForJob(record.id);

        expect(shortPlane.getJob(record.id)).toBeDefined();

        // Advance past retention window
        const futureTime = Date.now() + 100;
        const pruned = shortPlane.pruneExpiredJobs(futureTime);
        expect(pruned).toBeGreaterThanOrEqual(1);
        expect(shortPlane.getJob(record.id)).toBeUndefined();
      } finally {
        shortPlane.dispose();
      }
    });
  });

  describe('Decoupled Completion Notification', () => {
    it('notifies ICompletionNotifier upon successful task completion with OriginMetadata', async () => {
      const notifier: ICompletionNotifier = {
        notifyCompletion: jest.fn().mockResolvedValue(undefined),
      };
      plane.setNotifier(notifier);
      expect(plane.getNotifier()).toBe(notifier);

      const origin: OriginMetadata = {
        channelId: 'discord',
        targetId: 'channel-99',
        actorId: 'user-7',
        locale: 'en',
        metadata: { trace: 'trace-123' },
      };

      const record = await plane.submitTask({
        name: 'notified-task',
        origin,
        execute: async () => ({ status: 'processed' }),
      });

      const result = await plane.waitForJob(record.id);
      expect(result.success).toBe(true);

      // Wait a tick for microtask dispatch
      await new Promise((r) => setTimeout(r, 10));

      expect(notifier.notifyCompletion).toHaveBeenCalledTimes(1);
      expect(notifier.notifyCompletion).toHaveBeenCalledWith(
        origin,
        expect.objectContaining({
          jobId: record.id,
          success: true,
          data: { status: 'processed' },
        }),
      );
    });

    it('notifies ICompletionNotifier on failure and cancellation', async () => {
      const notifications: Array<{ origin: OriginMetadata; result: BackgroundJobResult }> = [];
      const notifier: ICompletionNotifier = {
        notifyCompletion: jest.fn(async (orig, res) => {
          notifications.push({ origin: orig, result: res });
        }),
      };
      plane.setNotifier(notifier);

      const origin: OriginMetadata = {
        channelId: 'telegram',
        targetId: 'chat-44',
      };

      // 1. Failure notification
      const failing = await plane.submitTask({
        name: 'failing-task',
        origin,
        execute: async () => {
          throw new Error('Boom');
        },
      });
      await plane.waitForJob(failing.id);

      // 2. Cancellation notification
      const cancellable = await plane.submitTask({
        name: 'cancelling-task',
        origin,
        execute: async (signal) => {
          return new Promise((resolve, reject) => {
            const t = setTimeout(resolve, 500);
            signal.addEventListener('abort', () => {
              clearTimeout(t);
              reject(new Error('Cancelled'));
            });
          });
        },
      });
      await plane.cancelJob(cancellable.id, 'Cancelled');
      await plane.waitForJob(cancellable.id);

      await new Promise((r) => setTimeout(r, 10));

      expect(notifications).toHaveLength(2);
      expect(notifications[0]?.result.success).toBe(false);
      expect(notifications[0]?.result.error).toContain('Boom');
      expect(notifications[1]?.result.success).toBe(false);
      expect(notifications[1]?.result.error).toContain('Cancelled');
    });

    it('gracefully handles and swallows notifier errors without disrupting the plane', async () => {
      const faultyNotifier: ICompletionNotifier = {
        notifyCompletion: jest.fn().mockRejectedValue(new Error('Network error on webhook')),
      };
      plane.setNotifier(faultyNotifier);

      const record = await plane.submitTask({
        name: 'faulty-notifier-task',
        origin: { channelId: 'slack', targetId: 'general' },
        execute: async () => 'completed despite notifier failure',
      });

      const result = await plane.waitForJob(record.id);
      expect(result.success).toBe(true);
      expect(result.data).toBe('completed despite notifier failure');
    });
  });
});

describe('TaskManager & UniversalBackgroundTaskPlane Integration', () => {
  function makeManager(notifier?: ICompletionNotifier) {
    const taskRepo = asPartial({
      save: jest.fn(),
      getById: jest.fn(),
      getPendingTasks: jest.fn().mockReturnValue([]),
      getRecentTasks: jest.fn().mockReturnValue([]),
      getLatestTaskForUser: jest.fn(),
    });
    return new TaskManager(taskRepo, asPartial({ log: jest.fn() }), notifier);
  }

  it('extracts neutral OriginMetadata mapping channelId, targetId, actorId, and locale', () => {
    const manager = makeManager();
    const task: Task = asPartial({
      task_id: 'task-1',
      source: 'telegram',
      chat_id: 'chat-100',
      user_id: 'user-200',
      metadata: {
        locale: 'pt-BR',
        clientVersion: '1.0',
      },
    });

    const origin = manager.extractOriginMetadata(task);
    expect(origin).toEqual({
      channelId: 'telegram',
      targetId: 'chat-100',
      actorId: 'user-200',
      locale: 'pt-BR',
      metadata: expect.objectContaining({
        locale: 'pt-BR',
        clientVersion: '1.0',
      }),
    });
  });

  it('extracts BackgroundJobResult with duration and summaries', () => {
    const manager = makeManager();
    const task: Task = asPartial({
      task_id: 'task-10',
      status: 'completed',
      created_at: '2026-09-14T00:00:00.000Z',
      updated_at: '2026-09-14T00:00:02.500Z',
      result_summary: 'Success summary',
      error_summary: null,
    });

    const result = manager.extractBackgroundJobResult(task);
    expect(result).toEqual({
      jobId: 'task-10',
      success: true,
      data: 'Success summary',
      error: undefined,
      durationMs: 2500,
    });
  });

  it('delivers decoupled completion notification via registered ICompletionNotifier when reaching terminal state', async () => {
    const notifier: ICompletionNotifier = {
      notifyCompletion: jest.fn().mockResolvedValue(undefined),
    };
    const manager = makeManager(notifier);
    const task = manager.createPendingTask('chat-9', 'user-9', '/run', '/run', '/run', 'discord');

    manager.advanceState(task, 'parsed');
    manager.advanceState(task, 'running');
    manager.advanceState(task, 'completed');

    expect(task.status).toBe('completed');
    expect(notifier.notifyCompletion).toHaveBeenCalledTimes(1);
    expect(notifier.notifyCompletion).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'discord',
        targetId: 'chat-9',
        actorId: 'user-9',
      }),
      expect.objectContaining({
        jobId: task.task_id,
        success: true,
      }),
    );
  });

  it('delivers decoupled failure notification when transitioning to failed', async () => {
    const notifier: ICompletionNotifier = {
      notifyCompletion: jest.fn().mockResolvedValue(undefined),
    };
    const manager = makeManager(notifier);
    const task = manager.createPendingTask('chat-8', 'user-8', '/fail', '/fail', '/fail', 'whatsapp');
    task.error_summary = 'Unrecoverable execution fault';

    manager.advanceState(task, 'failed', { reason: 'Process crashed' });

    expect(task.status).toBe('failed');
    expect(notifier.notifyCompletion).toHaveBeenCalledTimes(1);
    expect(notifier.notifyCompletion).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'whatsapp',
        targetId: 'chat-8',
        actorId: 'user-8',
      }),
      expect.objectContaining({
        jobId: task.task_id,
        success: false,
        error: 'Unrecoverable execution fault',
      }),
    );
  });

  it('supports overriding completionNotifier via advanceState options', async () => {
    const defaultNotifier: ICompletionNotifier = {
      notifyCompletion: jest.fn().mockResolvedValue(undefined),
    };
    const overrideNotifier: ICompletionNotifier = {
      notifyCompletion: jest.fn().mockResolvedValue(undefined),
    };

    const manager = makeManager(defaultNotifier);
    const task = manager.createPendingTask('chat-7', 'user-7', '/task', '/task', '/task');

    manager.advanceState(task, 'parsed');
    manager.advanceState(task, 'planned');
    manager.advanceState(task, 'running');
    manager.advanceState(task, 'completed', { completionNotifier: overrideNotifier });

    expect(defaultNotifier.notifyCompletion).not.toHaveBeenCalled();
    expect(overrideNotifier.notifyCompletion).toHaveBeenCalledTimes(1);
  });

  it('safely handles errors in ICompletionNotifier without throwing or affecting task state', () => {
    const throwingNotifier: ICompletionNotifier = {
      notifyCompletion: jest.fn().mockRejectedValue(new Error('Notifier exploded')),
    };
    const manager = makeManager(throwingNotifier);
    const task = manager.createPendingTask('chat-6', 'user-6', '/run', '/run', '/run');

    manager.advanceState(task, 'parsed');
    manager.advanceState(task, 'running');

    expect(() => {
      manager.advanceState(task, 'completed');
    }).not.toThrow();

    expect(task.status).toBe('completed');
    expect(throwingNotifier.notifyCompletion).toHaveBeenCalledTimes(1);
  });
});
