import type {
  CompanionBoardAgentView,
  CompanionBoardAgentStatus,
  CompanionBoardRunStatus,
  CompanionBoardRunView,
  CompanionBoardTaskDetail,
  ICompanionBoardReader,
} from '../../../domain/channels/companion/contracts/CompanionBoardContracts.js';

/** Structural view of a real swarm snapshot - satisfied by SwarmScaleSnapshot. */
type SwarmSnapshotLike = {
  runId: string;
  objective: string;
  status: SwarmScaleRunStatusLike;
  updatedAt: string;
  completedAt: string | null;
  agents: SwarmAgentLike[];
  ledger: { usedSteps: number; maxSteps: number };
  reducer: { completedAgents: number; failedAgents: number; conflictCount: number; synthesis: string; confidence: number };
};

type SwarmAgentLike = {
  agentId: string;
  lane: string;
  title: string;
  instruction: string;
  status: SwarmScaleAgentStatusLike;
  summary: string | null;
  output: string | null;
  error: string | null;
  conflictKey: string | null;
  claimedAt: string | null;
  completedAt: string | null;
};

type SwarmScaleRunStatusLike = 'planned' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
type SwarmScaleAgentStatusLike = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

/** Structural read surface of the plane - satisfied by SwarmScalePlaneService. */
type SwarmPlaneLike = {
  listRuns(): SwarmSnapshotLike[];
  getRun(runId: string): SwarmSnapshotLike | null;
};

/**
 * Narrows the canonical swarm scale plane into the companion board read port.
 * The plane keeps full ownership of run state; this adapter only maps views.
 * No logic is duplicated.
 */
export class SwarmBoardReaderAdapter implements ICompanionBoardReader {
  private readonly plane: SwarmPlaneLike;

  public constructor(plane: SwarmPlaneLike) {
    this.plane = plane;
  }

  public listRuns(): readonly CompanionBoardRunView[] {
    return this.plane.listRuns().map((run) => this.mapRun(run));
  }

  public getRun(runId: string): CompanionBoardRunView | null {
    const run = this.plane.getRun(runId);
    return run ? this.mapRun(run) : null;
  }

  public getTask(runId: string, agentId: string): CompanionBoardTaskDetail | null {
    const run = this.plane.getRun(runId);
    if (!run) return null;
    const agent = run.agents.find((candidate) => candidate.agentId === agentId);
    if (!agent) return null;
    return {
      runId: run.runId,
      agentId: agent.agentId,
      lane: agent.lane,
      title: agent.title,
      instruction: agent.instruction,
      status: agent.status as CompanionBoardAgentStatus,
      summary: agent.summary,
      output: agent.output,
      error: agent.error,
      conflictKey: agent.conflictKey,
      claimedAt: agent.claimedAt,
      completedAt: agent.completedAt,
    };
  }

  private mapRun(run: SwarmSnapshotLike): CompanionBoardRunView {
    return {
      runId: run.runId,
      objective: run.objective,
      status: run.status as CompanionBoardRunStatus,
      updatedAt: run.updatedAt,
      completedAt: run.completedAt,
      completedAgents: run.reducer.completedAgents,
      failedAgents: run.reducer.failedAgents,
      conflictCount: run.reducer.conflictCount,
      stepsUsed: run.ledger.usedSteps,
      stepsMax: run.ledger.maxSteps,
      synthesis: run.status === 'completed' ? run.reducer.synthesis : null,
      confidence: run.status === 'completed' ? run.reducer.confidence : null,
      agents: run.agents.map((agent): CompanionBoardAgentView => ({
        agentId: agent.agentId,
        lane: agent.lane,
        title: agent.title,
        status: agent.status as CompanionBoardAgentStatus,
        summary: agent.summary,
        error: agent.error,
      })),
    };
  }
}
