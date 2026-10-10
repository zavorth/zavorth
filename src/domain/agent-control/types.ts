/**
 * Agent-Control domain types — Take the Wheel v2.
 *
 * Ownership, turn states, action descriptors, approval receipts, and the
 * persistence contract for the turn control subdomain. Pure types: zero
 * runtime dependencies.
 */

export type TurnOwner = 'agent' | 'human';

export type TurnState =
  | 'idle'
  | 'acting'
  | 'human_driving'
  | 'paused_approval'
  | 'resuming';

export type SurfaceKind =
  | 'terminal'
  | 'canvas'
  | 'code'
  | 'browser'
  | 'filesystem';

export type RiskClass = 'low' | 'medium' | 'high' | 'critical';

export type ApprovalDecision = 'approved' | 'rejected' | 'modified';

export interface AgentActionDescriptor {
  toolName: string;
  toolArgs: Record<string, unknown>;
  riskClass: RiskClass;
  surface: SurfaceKind;
  proposedAt: string;
  /** SHA-256 digest of toolName + toolArgs + proposedAt (anti-stale key). */
  actionDigest: string;
}

export interface ApprovalReceipt {
  approvalId: string;
  actionDigest: string;
  decision: ApprovalDecision;
  decidedAt: string;
  decidedBy: 'human' | 'guardian-llm' | 'policy';
  /** Ed25519 base64 signature over approvalId:actionDigest:decision:decidedAt. */
  signature: string;
  /** Modified tool args when the operator adjusted the action before approving. */
  modifiedArgs?: Record<string, unknown>;
}

/**
 * Persistence contract for the turn control subdomain. Implementations must
 * guarantee atomicity for ownership transitions and approval consumption.
 */
export interface TurnControlStore {
  /** Current turn owner for the session. Defaults to 'agent'. */
  getOwner(sessionId: string): Promise<TurnOwner>;
  setOwner(sessionId: string, owner: TurnOwner): Promise<void>;
  /** Monotonic generation counter — bumped on every ownership transfer. */
  incrementGeneration(sessionId: string): Promise<number>;
  getGeneration(sessionId: string): Promise<number>;

  /** Persist a pending approval request; returns the generated approval id. */
  insertApprovalRequest(
    sessionId: string,
    descriptor: AgentActionDescriptor,
  ): Promise<string>;
  /**
   * Record an external decision (human UI / guardian LLM / policy) for a
   * pending approval. Returns the raw decision data for receipt signing.
   */
  recordDecision(
    approvalId: string,
    decision: ApprovalDecision,
    decidedBy: 'human' | 'guardian-llm' | 'policy',
    modifiedArgs?: Record<string, unknown>,
  ): Promise<{ decision: string; decidedAt: string; decidedBy: string; modifiedArgs?: Record<string, unknown> }>;
  /**
   * Atomically consume a decided approval (one-time read). Returns the raw
   * decision data only when the action digest matches (anti-stale).
   */
  consumeApproval(
    approvalId: string,
    expectedActionDigest: string,
  ): Promise<{ decision: string; decidedAt: string; decidedBy: string; modifiedArgs?: Record<string, unknown> } | null>;

  /** Increment and return the consecutive denial count for the session. */
  recordDenial(sessionId: string): Promise<number>;
  /** Reset the denial tally (after an approved action). */
  resetDenials(sessionId: string): Promise<void>;
  getDenialCount(sessionId: string): Promise<number>;
}
