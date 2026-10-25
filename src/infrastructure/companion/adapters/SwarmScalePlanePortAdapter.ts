import type {
  CompanionSwarmAgentView,
  CompanionSwarmSnapshot,
  CompanionSwarmRunStatus,
  CompanionSwarmAgentStatus,
  ICompanionSwarmPlanePort,
} from '../../../domain/channels/companion/contracts/ConversationCoordinatorContracts.js';

/** Structural view of a real swarm snapshot — satisfied by SwarmScaleSnapshot. */
type SwarmSnapshotLike = {
  runId: string;
  objective: string;
  status: SwarmScaleRunStatusLike;
  completedAt: string | null;
  agents: Array<{
    agentId: string;
    lane: string;
    title: string;
    status: SwarmScaleAgentStatusLike;
    summary: string | null;
    error: string | null;
  }>;
  reducer: {
    completedAgents: number;
    failedAgents: number;
    conflictCount: number;
    synthesis: string;
    confidence: number;
  };
  ledger: { usedSteps: number; maxSteps: number };
};

type SwarmScaleRunStatusLike = 'planned' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
type SwarmScaleAgentStatusLike = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

/** Structural launch surface — satisfied by SwarmScalePlaneService. */
type SwarmPlaneLike = {
  launch(input: {
    objective: string;
    desiredAgents?: number | null;
    maxAgents?: number | null;
    maxSteps?: number | null;
    maxConcurrency?: number | null;
    persistState?: boolean | null;
  }): Promise<SwarmSnapshotLike>;
};

/**
 * Connects the companion conversation coordinator to the canonical Swarm Scale
 * Plane. The plane keeps ownership of planning, execution, tool policy and
 * the reducer; this adapter only narrows the snapshot into the companion
 * view. No logic is duplicated.
 */
export class SwarmScalePlanePortAdapter implements ICompanionSwarmPlanePort {
  private readonly plane: SwarmPlaneLike;

  public constructor(plane: SwarmPlaneLike) {
    this.plane = plane;
  }

  public async launch(input: {
    objective: string;
    desiredAgents: number;
    maxAgents: number;
    maxSteps: number;
    maxConcurrency: number;
    persistState: boolean;
  }): Promise<CompanionSwarmSnapshot> {
    const snapshot = await this.plane.launch({
      objective: input.objective,
      desiredAgents: input.desiredAgents,
      maxAgents: input.maxAgents,
      maxSteps: input.maxSteps,
      maxConcurrency: input.maxConcurrency,
      persistState: input.persistState,
    });

    return {
      runId: snapshot.runId,
      objective: snapshot.objective,
      status: snapshot.status as CompanionSwarmRunStatus,
      completedAt: snapshot.completedAt,
      agents: snapshot.agents.map((agent): CompanionSwarmAgentView => ({
        agentId: agent.agentId,
        lane: agent.lane,
        title: agent.title,
        status: agent.status as CompanionSwarmAgentStatus,
        summary: agent.summary,
        error: agent.error,
      })),
      reducer: {
        completedAgents: snapshot.reducer.completedAgents,
        failedAgents: snapshot.reducer.failedAgents,
        conflictCount: snapshot.reducer.conflictCount,
        synthesis: snapshot.reducer.synthesis,
        confidence: snapshot.reducer.confidence,
      },
      steps: { used: snapshot.ledger.usedSteps, max: snapshot.ledger.maxSteps },
    };
  }
}
