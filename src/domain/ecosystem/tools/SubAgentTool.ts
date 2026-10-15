import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../providers/ILlmProvider.js';
import {
  BackgroundSubAgentSpawner,
  type SubAgentJobStatus,
  type SubAgentExecutionHandler,
} from '../../execution/infrastructure/agent/BackgroundSubAgentSpawner.js';

export interface SubAgentToolOptions {
  readonly spawner?: BackgroundSubAgentSpawner;
  readonly defaultHandler?: SubAgentExecutionHandler;
}

export class SubAgentTool extends BaseTool {
  public readonly name = 'subagent_spawn';
  public readonly description =
    'Spawns, monitors, lists, and cancels autonomous background sub-agents and long-running sub-tasks with lifecycle governance hooks (session.before_spawn, session.after_spawn). Use this to delegate parallel or background tasks without blocking the main session.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['spawn', 'status', 'list', 'cancel'],
        description:
          'Action to perform: "spawn" launches a background subagent job; "status" inspects a job; "list" queries jobs; "cancel" aborts a running job.',
      },
      taskName: {
        type: 'string',
        description: 'Descriptive name or title of the background subagent task. Required for action=spawn.',
      },
      input: {
        type: 'object',
        description: 'Input arguments and context passed to the background subagent. Optional for action=spawn.',
      },
      jobId: {
        type: 'string',
        description: 'Unique job identifier. Required for action=status and action=cancel.',
      },
      reason: {
        type: 'string',
        description: 'Optional explanation for cancelling a job. Used with action=cancel.',
      },
      status: {
        type: 'string',
        enum: ['queued', 'running', 'completed', 'failed', 'vetoed', 'cancelled'],
        description: 'Filter jobs by status when using action=list.',
      },
      parentSessionId: {
        type: 'string',
        description: 'Optional session ID of the caller initiating the subagent.',
      },
      timeoutMs: {
        type: 'number',
        description: 'Optional execution timeout in milliseconds for the subagent job.',
      },
    },
    required: ['action'],
  };

  private readonly spawner: BackgroundSubAgentSpawner;
  private readonly defaultHandler?: SubAgentExecutionHandler;

  constructor(options: SubAgentToolOptions = {}) {
    super();
    this.spawner = options.spawner ?? BackgroundSubAgentSpawner.getInstance();
    this.defaultHandler = options.defaultHandler;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim().toLowerCase();

    switch (action) {
      case 'spawn': {
        const taskName =
          typeof args.taskName === 'string' && args.taskName.trim().length > 0
            ? args.taskName.trim()
            : typeof args.name === 'string' && args.name.trim().length > 0
            ? args.name.trim()
            : '';
        if (!taskName) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "taskName" (non-empty string) is required for action "spawn".',
          });
        }

        const input =
          typeof args.input === 'object' && args.input !== null
            ? (args.input as Record<string, unknown>)
            : typeof args.payload === 'object' && args.payload !== null
            ? (args.payload as Record<string, unknown>)
            : typeof args.parameters === 'object' && args.parameters !== null
            ? (args.parameters as Record<string, unknown>)
            : {};
        const parentSessionId = typeof args.parentSessionId === 'string' ? args.parentSessionId.trim() : undefined;
        const timeoutMs = typeof args.timeoutMs === 'number' && args.timeoutMs > 0 ? args.timeoutMs : undefined;

        const handler: SubAgentExecutionHandler =
          this.defaultHandler ??
          (async (taskInput: unknown, abortSignal: AbortSignal) => {
            if (abortSignal.aborted) {
              throw new Error('Task aborted prior to execution.');
            }
            return {
              ok: true,
              taskName,
              completedAt: new Date().toISOString(),
              message: `Sub-agent completed task "${taskName}".`,
              echoInput: taskInput,
            };
          });

        const spawnResult = await this.spawner.spawn({
          taskName,
          input,
          parentSessionId,
          timeoutMs,
          handler,
        });

        return JSON.stringify({
          status: spawnResult.vetoed ? 'vetoed' : 'success',
          action: 'spawn',
          jobId: spawnResult.jobId,
          jobStatus: spawnResult.status,
          vetoed: spawnResult.vetoed,
          vetoReason: spawnResult.vetoReason,
          message: spawnResult.vetoed
            ? `Sub-agent spawn was vetoed: ${spawnResult.vetoReason}`
            : `Sub-agent successfully spawned with jobId "${spawnResult.jobId}".`,
        });
      }

      case 'status': {
        const jobId = typeof args.jobId === 'string' ? args.jobId.trim() : '';
        if (!jobId) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "jobId" is required for action "status".',
          });
        }

        const job = this.spawner.getJob(jobId);
        if (!job) {
          return JSON.stringify({
            status: 'not_found',
            jobId,
            message: `No sub-agent job found with jobId "${jobId}".`,
          });
        }

        return JSON.stringify({
          status: 'success',
          action: 'status',
          job,
        });
      }

      case 'list': {
        const statusFilter = typeof args.status === 'string' ? (args.status as SubAgentJobStatus) : undefined;
        const parentSessionId = typeof args.parentSessionId === 'string' ? args.parentSessionId : undefined;
        const taskName = typeof args.taskName === 'string' ? args.taskName : undefined;

        const jobs = this.spawner.listJobs({
          status: statusFilter,
          parentSessionId,
          taskName,
        });

        return JSON.stringify({
          status: 'success',
          action: 'list',
          count: jobs.length,
          jobs,
        });
      }

      case 'cancel': {
        const jobId = typeof args.jobId === 'string' ? args.jobId.trim() : '';
        if (!jobId) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "jobId" is required for action "cancel".',
          });
        }

        const reason = typeof args.reason === 'string' ? args.reason.trim() : undefined;
        const cancelled = this.spawner.cancelJob(jobId, reason);

        return JSON.stringify({
          status: cancelled ? 'success' : 'already_finished_or_not_found',
          action: 'cancel',
          jobId,
          cancelled,
          reason,
          message: cancelled
            ? `Sub-agent job "${jobId}" was cancelled.`
            : `Sub-agent job "${jobId}" could not be cancelled (already finished or not found).`,
        });
      }

      default:
        return JSON.stringify({
          status: 'error',
          message: `Unknown action "${action}". Allowed actions: "spawn", "status", "list", "cancel".`,
        });
    }
  }
}
