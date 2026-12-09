import { randomUUID } from 'node:crypto';

export type TrajectoryNodeKind = 'plan' | 'tool' | 'agent' | 'approval' | 'artifact';

export interface ExecutionTrajectoryNode {
  readonly id: string;
  readonly sessionId: string;
  readonly kind: TrajectoryNodeKind;
  readonly label: string;
  readonly status: 'running' | 'completed' | 'failed';
  readonly latencyMs: number | null;
  readonly createdAt: string;
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface SessionCardSummary {
  readonly sessionId: string;
  readonly title: string;
  readonly stepCount: number;
  readonly lastStatus: 'running' | 'completed' | 'failed';
  readonly updatedAt: string;
}

/**
 * Canonical Execution Trajectory & Session Cards recorder.
 * Feeds the Desktop Canvas/Starmap/Studio trajectory views and CLI diagnostics
 * from one unified in-process store without requiring a parallel Cockpit runtime.
 */
export class ExecutionTrajectoryService {
  private readonly nodes: ExecutionTrajectoryNode[] = [];
  private readonly sessionTitles = new Map<string, string>();

  public recordStep(input: {
    sessionId: string;
    sessionTitle?: string;
    kind: TrajectoryNodeKind;
    label: string;
    status?: 'running' | 'completed' | 'failed';
    latencyMs?: number | null;
    metadata?: Readonly<Record<string, string>>;
  }): ExecutionTrajectoryNode {
    if (input.sessionTitle) {
      this.sessionTitles.set(input.sessionId, input.sessionTitle);
    }
    const node: ExecutionTrajectoryNode = {
      id: `traj_${randomUUID().slice(0, 10)}`,
      sessionId: input.sessionId,
      kind: input.kind,
      label: input.label,
      status: input.status ?? 'completed',
      latencyMs: input.latencyMs ?? null,
      createdAt: new Date().toISOString(),
      ...(input.metadata ? { metadata: input.metadata } : {}),
    };
    this.nodes.push(node);
    if (this.nodes.length > 500) {
      this.nodes.splice(0, this.nodes.length - 500);
    }
    return node;
  }

  public getTrajectory(sessionId?: string): readonly ExecutionTrajectoryNode[] {
    if (!sessionId) return [...this.nodes];
    return this.nodes.filter((n) => n.sessionId === sessionId);
  }

  public listSessionCards(): readonly SessionCardSummary[] {
    const grouped = new Map<string, ExecutionTrajectoryNode[]>();
    for (const node of this.nodes) {
      const list = grouped.get(node.sessionId) ?? [];
      list.push(node);
      grouped.set(node.sessionId, list);
    }
    const cards: SessionCardSummary[] = [];
    for (const [sessionId, items] of grouped.entries()) {
      const last = items[items.length - 1]!;
      cards.push({
        sessionId,
        title: this.sessionTitles.get(sessionId) ?? sessionId,
        stepCount: items.length,
        lastStatus: last.status,
        updatedAt: last.createdAt,
      });
    }
    return cards.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
