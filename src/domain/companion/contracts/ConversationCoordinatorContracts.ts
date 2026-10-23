import { z } from 'zod';

/**
 * Conversation coordinator contracts (F4).
 *
 * The coordinator turns a plain objective ("implemente X") into a governed
 * swarm run on the canonical Swarm Scale Plane: threads are planned, executed
 * with shared run memory (the continuum scope), reviewed by the reducer and
 * assembled into one result. The companion domain never touches the swarm
 * plane directly — only through this port.
 */

export const COMPANION_CONVERSATION_EVENT = 'agent.companion.conversation';
export const COMPANION_CONVERSATION_FAILED_EVENT = 'agent.companion.conversation.failed';

export const CONVERSATION_OBJECTIVE_SCHEMA = z.string().trim().min(3).max(4000);

export type CompanionSwarmAgentStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type CompanionSwarmRunStatus = 'planned' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface CompanionSwarmAgentView {
  readonly agentId: string;
  readonly lane: string;
  readonly title: string;
  readonly status: CompanionSwarmAgentStatus;
  readonly summary: string | null;
  readonly error: string | null;
}

/** The minimal slice of a swarm run the companion reasoner needs. */
export interface CompanionSwarmSnapshot {
  readonly runId: string;
  readonly objective: string;
  readonly status: CompanionSwarmRunStatus;
  readonly completedAt: string | null;
  readonly agents: readonly CompanionSwarmAgentView[];
  readonly reducer: {
    readonly completedAgents: number;
    readonly failedAgents: number;
    readonly conflictCount: number;
    readonly synthesis: string;
    readonly confidence: number;
  };
  readonly steps: { readonly used: number; readonly max: number };
}

export interface ICompanionSwarmPlanePort {
  launch(input: {
    readonly objective: string;
    readonly desiredAgents: number;
    readonly maxAgents: number;
    readonly maxSteps: number;
    readonly maxConcurrency: number;
    readonly persistState: boolean;
  }): Promise<CompanionSwarmSnapshot>;
}

export interface CompanionConversationResult {
  readonly conversationId: string;
  readonly runId: string;
  readonly objective: string;
  readonly ok: boolean;
  readonly status: CompanionSwarmRunStatus;
  readonly synthesis: string;
  readonly confidence: number;
  readonly agentsCount: number;
  readonly completedAgents: number;
  readonly failedAgents: number;
  readonly conflictCount: number;
  readonly warnings: readonly string[];
}

export type ConversationCoordinatorErrorCode =
  | 'INVALID_OBJECTIVE'
  | 'SWARM_PLANE_UNAVAILABLE'
  | 'LAUNCH_FAILED';

export class ConversationCoordinatorError extends Error {
  public readonly code: ConversationCoordinatorErrorCode;

  public constructor(code: ConversationCoordinatorErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options ? { cause: options.cause } : undefined);
    this.name = 'ConversationCoordinatorError';
    this.code = code;
  }
}
