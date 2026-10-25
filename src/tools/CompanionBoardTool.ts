import { z } from 'zod';
import { BaseTool } from '../domain/ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { ServiceRegistry } from '../bootstrap/ServiceRegistry.js';
import { CompanionServiceTokens } from '../bootstrap/companionComposition.js';
import {
  CompanionBoardError,
  type CompanionBoardRunView,
  type CompanionTaskReview,
} from '../domain/channels/companion/contracts/CompanionBoardContracts.js';
import { CompanionBoardService } from '../domain/channels/companion/application/services/CompanionBoardService.js';

export const companionBoardSchema = z
  .object({
    action: z.enum(['board', 'review_task']).optional().default('board'),
    run_id: z.string().trim().optional(),
    task_id: z.string().trim().optional(),
    limit: z.number().int().positive().max(20).optional().default(5),
  })
  .refine(
    (data) => data.action !== 'review_task' || (Boolean(data.run_id) && Boolean(data.task_id)),
    { message: "review_task requires both 'run_id' and 'task_id'." },
  );

export type CompanionBoardInput = z.infer<typeof companionBoardSchema>;

/**
 * Live companion board tool (F5). Exposes the swarm conversation board and
 * task reviews to every surface through the agent: text channels relay the
 * summary; rich surfaces may follow up with zavorth_show_widget (timeline-view
 * or data-table) using the returned runs data. Read-only by design.
 */
export class CompanionBoardTool extends BaseTool {
  public readonly name = 'zavorth_companion_board';

  public readonly description =
    'Shows the live companion conversation board: swarm runs with their in-flight threads (lanes, statuses, conflicts, synthesis) ' +
    "and opens finished task reviews. action 'board' lists runs (newest live first); action 'review_task' opens one finished " +
    'task by run_id and task_id. Read-only. On rich surfaces consider rendering the board via zavorth_show_widget ' +
    '(timeline-view or data-table) with the returned runs data.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['board', 'review_task'],
        description: "'board' (default) lists runs; 'review_task' opens one finished task.",
      },
      run_id: { type: 'string', description: "Run identifier (required for 'review_task')." },
      task_id: { type: 'string', description: "Task (agent) identifier (required for 'review_task')." },
      limit: { type: 'number', description: 'Maximum runs to list for action board (1-20, default 5).' },
    },
  };

  private readonly injectedBoardService: CompanionBoardService | null;

  public constructor(boardService: CompanionBoardService | null = null) {
    super();
    this.injectedBoardService = boardService;
  }

  private resolveBoardService(): CompanionBoardService | null {
    if (this.injectedBoardService) {
      return this.injectedBoardService;
    }
    return ServiceRegistry.has(CompanionServiceTokens.CompanionBoardService)
      ? ServiceRegistry.get(CompanionServiceTokens.CompanionBoardService)
      : null;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parseResult = companionBoardSchema.safeParse(args);
    if (!parseResult.success) {
      return JSON.stringify({
        status: 'error',
        code: 'SCHEMA_VALIDATION_ERROR',
        message: parseResult.error.issues.map((issue) => issue.message).join('; '),
        recoveryHint: "Use action 'board' to list runs, or provide both 'run_id' and 'task_id' for 'review_task'.",
      });
    }

    const board = this.resolveBoardService();
    if (!board) {
      return JSON.stringify({
        status: 'error',
        code: 'BOARD_UNAVAILABLE',
        message: 'The companion board service is not available in this runtime.',
        recoveryHint: 'The companion context must be composed (registerCompanionServices) before the board can be read.',
      });
    }

    const input = parseResult.data;
    try {
      if (input.action === 'review_task') {
        const review = board.buildTaskReview(input.run_id!, input.task_id!);
        return JSON.stringify({
          status: 'success',
          action: 'review_task',
          review,
          text: renderTaskReviewText(review),
        });
      }

      const snapshot = board.buildBoard({ limit: input.limit });
      return JSON.stringify({
        status: 'success',
        action: 'board',
        generatedAt: snapshot.generatedAt,
        runs: snapshot.runs,
        text: renderBoardText(snapshot.runs),
      });
    } catch (error: unknown) {
      if (error instanceof CompanionBoardError) {
        return JSON.stringify({
          status: 'error',
          code: error.code,
          message: error.message,
          recoveryHint: 'Ask for the board to list the current runs and pick a valid run_id and task_id.',
        });
      }
      return JSON.stringify({
        status: 'error',
        code: 'BOARD_READ_FAILED',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

function renderBoardText(runs: readonly CompanionBoardRunView[]): string {
  if (runs.length === 0) {
    return 'No companion conversations yet. Launch one with an objective.';
  }
  return runs
    .map((run) => {
      const threads = run.agents
        .map((agent) => `${agent.status === 'completed' ? '✓' : agent.status === 'failed' ? '✗' : '•'} ${agent.lane}: ${agent.title}`)
        .join('\n  ');
      const line = `${run.status === 'running' ? '🟢' : run.status === 'completed' ? '✅' : '⏸'} [${run.status}] ${run.objective} (${run.completedAgents}/${run.agents.length} done, ${run.failedAgents} failed, run ${run.runId})`;
      return `${line}\n  ${threads}`;
    })
    .join('\n');
}

function renderTaskReviewText(review: CompanionTaskReview): string {
  const header = `${review.status === 'completed' ? '✅' : '❌'} Task ${review.title} (${review.lane}) — run ${review.runId}`;
  const body = review.output ?? review.error ?? '(no output)';
  return [header, '', review.summary ? `Summary: ${review.summary}` : null, '', body]
    .filter((part): part is string => part !== null)
    .join('\n');
}
