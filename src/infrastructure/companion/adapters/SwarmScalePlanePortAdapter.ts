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

/** Explicit worker roster entry — satisfied by SwarmScaleAgentSpec. */
export type SwarmPlaneAgentSpecLike = {
  agentId?: string | null;
  lane?: string | null;
  title: string;
  instruction: string;
  providerName?: string | null;
  modelName?: string | null;
};

/** Additive launch options beyond the original companion form. */
export type SwarmPlaneLaunchExtras = {
  /** Caller-controlled run id; when omitted the plane mints one. */
  runId?: string | null;
  /** Explicit one-worker-per-task roster; overrides the plane planner. */
  agents?: SwarmPlaneAgentSpecLike[] | null;
  /** Mission wall-clock budget (TTL) in milliseconds; unset = uncapped (legacy). */
  maxWallClockMs?: number | null;
  /** Per-agent output cap in bytes; unset = uncapped (legacy). */
  maxOutputBytes?: number | null;
};

/** Structural launch/read/cancel surface — satisfied by SwarmScalePlaneService. */
type SwarmPlaneLike = {
  launch(input: {
    objective: string;
    desiredAgents?: number | null;
    maxAgents?: number | null;
    maxSteps?: number | null;
    maxConcurrency?: number | null;
    persistState?: boolean | null;
  } & SwarmPlaneLaunchExtras): Promise<SwarmSnapshotLike>;
  getRun(runId: string): SwarmSnapshotLike | null;
  cancelRun(runId: string): SwarmSnapshotLike | null;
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
  } & SwarmPlaneLaunchExtras): Promise<CompanionSwarmSnapshot> {
    const snapshot = await this.plane.launch({
      objective: input.objective,
      desiredAgents: input.desiredAgents,
      maxAgents: input.maxAgents,
      maxSteps: input.maxSteps,
      maxConcurrency: input.maxConcurrency,
      persistState: input.persistState,
      runId: input.runId ?? null,
      agents: input.agents ?? null,
      maxWallClockMs: input.maxWallClockMs ?? null,
      maxOutputBytes: input.maxOutputBytes ?? null,
    });

    return this.mapSnapshot(snapshot);
  }

  /** Read passthrough for callers that track a launched run id (delegation receipts). */
  public getRun(runId: string): CompanionSwarmSnapshot | null {
    const snapshot = this.plane.getRun(runId);
    return snapshot ? this.mapSnapshot(snapshot) : null;
  }

  /** Cancel passthrough for callers that track a launched run id (delegation receipts). */
  public cancelRun(runId: string): CompanionSwarmSnapshot | null {
    const snapshot = this.plane.cancelRun(runId);
    return snapshot ? this.mapSnapshot(snapshot) : null;
  }

  private mapSnapshot(snapshot: SwarmSnapshotLike): CompanionSwarmSnapshot {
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
