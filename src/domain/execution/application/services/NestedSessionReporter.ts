import { logger } from '../../../../logger.js';
import type { AgentRunRuntimeEventBus } from '../../infrastructure/agent/AgentRunServiceRuntimeContracts.js';

export type NestedSessionStatus = 'completed' | 'failed' | 'aborted';

export interface NestedSessionReport {
  readonly parentSessionId: string;
  readonly childSessionId: string;
  readonly subagentRole: string;
  readonly taskDescription: string;
  readonly status: NestedSessionStatus;
  readonly summary: string;
  readonly changedFiles: readonly string[];
  readonly error?: string;
  readonly durationMs: number;
  readonly timestamp: number;
}

export interface ReportNestedSessionInput {
  readonly parentSessionId: string;
  readonly childSessionId: string;
  readonly subagentRole: string;
  readonly taskDescription: string;
  readonly status: NestedSessionStatus;
  readonly summary: string;
  readonly changedFiles?: readonly string[];
  readonly error?: string;
  readonly startedAt: number;
  readonly endedAt?: number;
}

export class NestedSessionReporter {
  private static instance: NestedSessionReporter | null = null;
  private readonly reportsByParent = new Map<string, NestedSessionReport[]>();

  public constructor(private readonly eventBus: AgentRunRuntimeEventBus | null = null) {}

  /**
   * @deprecated Prefer resolving NestedSessionReporter via ServiceRegistry or direct constructor injection.
   */
  public static getInstance(eventBus?: AgentRunRuntimeEventBus): NestedSessionReporter {
    if (!NestedSessionReporter.instance) {
      NestedSessionReporter.instance = new NestedSessionReporter(eventBus ?? null);
    }
    return NestedSessionReporter.instance;
  }

  /**
   * Builds and publishes a structured summary report from a completed child session to its parent.
   */
  public async reportOutcome(input: ReportNestedSessionInput): Promise<NestedSessionReport> {
    const endedAt = input.endedAt ?? Date.now();
    const durationMs = Math.max(0, endedAt - input.startedAt);

    const report: NestedSessionReport = {
      parentSessionId: input.parentSessionId,
      childSessionId: input.childSessionId,
      subagentRole: input.subagentRole,
      taskDescription: input.taskDescription,
      status: input.status,
      summary: input.summary,
      changedFiles: input.changedFiles ? [...input.changedFiles] : [],
      error: input.error,
      durationMs,
      timestamp: endedAt,
    };

    // Index under parent session for historical retrieval
    if (!this.reportsByParent.has(input.parentSessionId)) {
      this.reportsByParent.set(input.parentSessionId, []);
    }
    this.reportsByParent.get(input.parentSessionId)!.push(report);

    // Emit agent.subsession.reported event to the event bus
    if (this.eventBus) {
      try {
        await this.eventBus.emit('agent.subsession.reported', report as unknown as Record<string, unknown>);
      } catch (err: unknown) {
        logger.warn('[NestedSessionReporter] Failed to emit subsession report event', {
          parentSessionId: input.parentSessionId,
          childSessionId: input.childSessionId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    logger.info('[NestedSessionReporter] Child session reported outcome to parent', {
      parentSessionId: input.parentSessionId,
      childSessionId: input.childSessionId,
      status: input.status,
      changedFilesCount: report.changedFiles.length,
    });

    return report;
  }

  /**
   * Retrieves all completed subsession reports for a parent session.
   */
  public getReportsForParent(parentSessionId: string): readonly NestedSessionReport[] {
    return this.reportsByParent.get(parentSessionId) ?? [];
  }

  /**
   * Cleans up stored reports when a parent session terminates.
   */
  public clearParentReports(parentSessionId: string): void {
    this.reportsByParent.delete(parentSessionId);
  }

  public clearReportsForParent(parentSessionId: string): void {
    this.clearParentReports(parentSessionId);
  }
}
