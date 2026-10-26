import { ToolHookPipelineService } from '../../../workspace/application/ToolHookPipelineService.js';
import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
} from '../../../governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export type SubAgentJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'vetoed' | 'cancelled';

export type SubAgentExecutionHandler<TInput = unknown, TOutput = unknown> = (
  input: TInput,
  abortSignal: AbortSignal,
) => Promise<TOutput>;

export interface SubAgentSpawnRequest<TInput = unknown, TOutput = unknown> {
  readonly taskName: string;
  readonly input?: TInput;
  readonly handler: SubAgentExecutionHandler<TInput, TOutput>;
  readonly parentSessionId?: string;
  readonly workspace?: string;
  readonly metadata?: Record<string, unknown>;
  readonly timeoutMs?: number;
}

export interface SubAgentJob<TInput = unknown, TOutput = unknown> {
  readonly jobId: string;
  readonly taskName: string;
  readonly status: SubAgentJobStatus;
  readonly parentSessionId?: string;
  readonly workspace?: string;
  readonly metadata?: Record<string, unknown>;
  readonly input?: TInput;
  readonly result?: TOutput;
  readonly error?: string;
  readonly vetoReason?: string;
  readonly cancelReason?: string;
  readonly createdAt: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly durationMs?: number;
  readonly logs: readonly string[];
}

export interface SubAgentSpawnResult {
  readonly jobId: string;
  readonly status: SubAgentJobStatus;
  readonly vetoed: boolean;
  readonly vetoReason?: string;
}

export interface SubAgentJobFilter {
  readonly status?: SubAgentJobStatus;
  readonly parentSessionId?: string;
  readonly taskName?: string;
}

export interface BackgroundSubAgentSpawnerOptions {
  readonly hookPipeline?: ToolHookPipelineService;
  readonly lifecycleBus?: SystemLifecycleBus;
  readonly defaultTimeoutMs?: number;
}

export class BackgroundSubAgentSpawner {
  private static instance: BackgroundSubAgentSpawner | null = null;

  private readonly hookPipeline: ToolHookPipelineService;
  private readonly lifecycleBus: SystemLifecycleBus;
  private readonly defaultTimeoutMs: number;
  private readonly jobs = new Map<string, SubAgentJob>();
  private readonly abortControllers = new Map<string, AbortController>();

  public static getInstance(options: BackgroundSubAgentSpawnerOptions = {}): BackgroundSubAgentSpawner {
    if (!BackgroundSubAgentSpawner.instance) {
      BackgroundSubAgentSpawner.instance = new BackgroundSubAgentSpawner(options);
    }
    return BackgroundSubAgentSpawner.instance;
  }

  public static setInstanceForTesting(instance: BackgroundSubAgentSpawner | null): void {
    BackgroundSubAgentSpawner.instance = instance;
  }

  constructor(options: BackgroundSubAgentSpawnerOptions = {}) {
    this.hookPipeline = options.hookPipeline ?? ToolHookPipelineService.getDefaultPipeline();
    this.lifecycleBus = options.lifecycleBus ?? getSystemLifecycleBus();
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 60_000;
  }

  public async spawn<TInput = unknown, TOutput = unknown>(
    request: SubAgentSpawnRequest<TInput, TOutput>,
  ): Promise<SubAgentSpawnResult> {
    const jobId = `subagent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = new Date().toISOString();

    logger.info(`[BackgroundSubAgentSpawner] Requesting spawn for task "${request.taskName}" (${jobId})`);

    // 1. Trigger session.before_spawn hook
    const beforeSpawn = await this.hookPipeline.run<{
      jobId: string;
      taskName: string;
      parentSessionId?: string;
      input?: TInput;
      metadata?: Record<string, unknown>;
    }>({
      event: 'session.before_spawn',
      workspace: request.workspace ?? null,
      context: {
        jobId,
        taskName: request.taskName,
        parentSessionId: request.parentSessionId,
        input: request.input,
        metadata: request.metadata,
      },
    });

    if (!beforeSpawn.ok || beforeSpawn.vetoed) {
      const vetoReason = beforeSpawn.vetoReason || 'Vetoed by session.before_spawn hook';
      logger.warn(`[BackgroundSubAgentSpawner] Spawn vetoed for job ${jobId}: ${vetoReason}`);

      const vetoedJob: SubAgentJob<TInput, TOutput> = {
        jobId,
        taskName: request.taskName,
        status: 'vetoed',
        parentSessionId: request.parentSessionId,
        workspace: request.workspace,
        metadata: request.metadata,
        input: request.input,
        vetoReason,
        createdAt,
        completedAt: new Date().toISOString(),
        durationMs: 0,
        logs: [`[session.before_spawn] Vetoed: ${vetoReason}`],
      };

      this.jobs.set(jobId, vetoedJob as SubAgentJob);

      return {
        jobId,
        status: 'vetoed',
        vetoed: true,
        vetoReason,
      };
    }

    // 2. Mark job as queued
    const initialJob: SubAgentJob<TInput, TOutput> = {
      jobId,
      taskName: request.taskName,
      status: 'queued',
      parentSessionId: request.parentSessionId,
      workspace: request.workspace,
      metadata: request.metadata,
      input: request.input,
      createdAt,
      logs: [`[BackgroundSubAgentSpawner] Job registered and queued.`],
    };

    this.jobs.set(jobId, initialJob as SubAgentJob);

    // 3. Publish subagent:spawned event
    this.lifecycleBus.publish('subagent:spawned', {
      jobId,
      taskName: request.taskName,
      parentSessionId: request.parentSessionId,
    });

    // 4. Trigger session.after_spawn hook
    try {
      await this.hookPipeline.run({
        event: 'session.after_spawn',
        workspace: request.workspace ?? null,
        context: {
          jobId,
          taskName: request.taskName,
          parentSessionId: request.parentSessionId,
          metadata: request.metadata,
        },
      });
    } catch (hookErr: unknown) {
      logger.warn(`[BackgroundSubAgentSpawner] session.after_spawn hook notice:`, hookErr);
    }

    // 5. Asynchronously execute the handler in background
    const effectiveInput = (beforeSpawn.context?.input as TInput) ?? request.input;
    void this.executeJobInBackground(jobId, request, effectiveInput as TInput);

    return {
      jobId,
      status: 'queued',
      vetoed: false,
    };
  }

  public getJob<TInput = unknown, TOutput = unknown>(jobId: string): SubAgentJob<TInput, TOutput> | undefined {
    return this.jobs.get(jobId) as SubAgentJob<TInput, TOutput> | undefined;
  }

  public listJobs(filter?: SubAgentJobFilter): readonly SubAgentJob[] {
    let result = Array.from(this.jobs.values());

    if (filter?.status) {
      result = result.filter((j) => j.status === filter.status);
    }
    if (filter?.parentSessionId) {
      result = result.filter((j) => j.parentSessionId === filter.parentSessionId);
    }
    if (filter?.taskName) {
      result = result.filter((j) => j.taskName === filter.taskName);
    }

    return Object.freeze(result);
  }

  public cancelJob(jobId: string, reason?: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) {
      return false;
    }

    if (job.status === 'completed' || job.status === 'failed' || job.status === 'vetoed' || job.status === 'cancelled') {
      return false;
    }

    const cancelReason = reason || 'Cancelled by user or system policy';
    const abortCtrl = this.abortControllers.get(jobId);
    if (abortCtrl) {
      abortCtrl.abort();
      this.abortControllers.delete(jobId);
    }

    const nowIso = new Date().toISOString();
    const durationMs = job.startedAt ? Date.now() - new Date(job.startedAt).getTime() : 0;

    const updatedJob: SubAgentJob = {
      ...job,
      status: 'cancelled',
      cancelReason,
      completedAt: nowIso,
      durationMs,
      logs: [...job.logs, `[BackgroundSubAgentSpawner] Job cancelled: ${cancelReason}`],
    };

    this.jobs.set(jobId, updatedJob);
    logger.info(`[BackgroundSubAgentSpawner] Job ${jobId} cancelled.`);
    return true;
  }

  private async executeJobInBackground<TInput, TOutput>(
    jobId: string,
    request: SubAgentSpawnRequest<TInput, TOutput>,
    input: TInput,
  ): Promise<void> {
    const abortCtrl = new AbortController();
    this.abortControllers.set(jobId, abortCtrl);

    const startedAt = new Date().toISOString();
    const startTime = Date.now();

    const currentJob = this.jobs.get(jobId);
    if (!currentJob || currentJob.status === 'cancelled') {
      return;
    }

    this.jobs.set(jobId, {
      ...currentJob,
      status: 'running',
      startedAt,
      logs: [...currentJob.logs, `[BackgroundSubAgentSpawner] Execution started.`],
    });

    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    let timer: NodeJS.Timeout | null = null;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abortCtrl.abort();
        reject(new Error(`Subagent job timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      const executionPromise = request.handler(input, abortCtrl.signal);
      const result = await Promise.race([executionPromise, timeoutPromise]);

      if (timer) {
        clearTimeout(timer);
      }
      this.abortControllers.delete(jobId);

      const latestJob = this.jobs.get(jobId);
      if (latestJob?.status === 'cancelled') {
        return;
      }

      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - startTime;
      const baseJob = latestJob ?? currentJob;

      const completedJob: SubAgentJob = {
        ...baseJob,
        status: 'completed',
        result,
        completedAt,
        durationMs,
        logs: [
          ...baseJob.logs,
          `[BackgroundSubAgentSpawner] Execution completed successfully in ${durationMs}ms.`,
        ],
      };

      this.jobs.set(jobId, completedJob);

      this.lifecycleBus.publish('subagent:completed', {
        jobId,
        taskName: request.taskName,
        durationMs,
        result,
      });

      logger.info(`[BackgroundSubAgentSpawner] Job ${jobId} completed in ${durationMs}ms`);
    } catch (err: unknown) {
      if (timer) {
        clearTimeout(timer);
      }
      this.abortControllers.delete(jobId);

      const latestJob = this.jobs.get(jobId);
      if (latestJob?.status === 'cancelled') {
        return;
      }

      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - startTime;
      const errorMsg = asErrorLike(err).message;
      const baseJob = latestJob ?? currentJob;

      const failedJob: SubAgentJob = {
        ...baseJob,
        status: 'failed',
        error: errorMsg,
        completedAt,
        durationMs,
        logs: [
          ...baseJob.logs,
          `[BackgroundSubAgentSpawner] Execution failed after ${durationMs}ms: ${errorMsg}`,
        ],
      };

      this.jobs.set(jobId, failedJob);

      this.lifecycleBus.publish('subagent:failed', {
        jobId,
        taskName: request.taskName,
        durationMs,
        error: errorMsg,
      });

      logger.warn(`[BackgroundSubAgentSpawner] Job ${jobId} failed: ${errorMsg}`);
    }
  }
}
