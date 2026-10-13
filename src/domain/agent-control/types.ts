/**
 * Agent-Control domain types — Take the Wheel v2.
 *
 * Ownership, turn states, action descriptors, approval receipts, dynamic
 * turn scoping, and the persistence contract for the turn control subdomain.
 * Pure types and pure functions: zero runtime dependencies.
 */

export type TurnOwner = 'agent' | 'human' | 'shadow';

export type TurnState =
  | 'idle'
  | 'acting'
  | 'human_driving'
  | 'shadow'
  | 'paused_approval'
  | 'resuming';

/**
 * Dynamic capability scoping — the takeover scope is agnostic: presets,
 * namespace wildcards ('docker:*'), exact tool ids ('git:push') or bare
 * namespaces ('database'). No fixed enum: custom capability namespaces are
 * first-class.
 */
export type TurnScopePreset = 'all' | 'terminal' | 'filesystem' | 'network';
export type TurnScope = TurnScopePreset | (string & {});

export interface TakeWheelOptions {
  /**
   * Target session for the takeover (ownership, preemption and drain).
   * Defaults to 'default' for single-session callers; multi-session callers
   * pass the workspace-bound session id.
   */
  readonly sessionId?: string;
  /**
   * Fase W4: when true, the takeover executes the compensating action for
   * the session's last recorded disk mutation (requires a configured
   * ActionCompensator; fails closed without one).
   */
  readonly rollbackLastAction?: boolean;
  /**
   * G9.5: when true, undoes ALL pending compensations for the session in
   * reverse order (LIFO — most recent mutation undone first). Requires a
   * configured ActionCompensator; fails closed without one.
   */
  readonly rollbackAll?: boolean;
  /**
   * Interception scope. 'all' freezes every agent tool; narrower scopes
   * freeze only the matching capability namespace while the agent keeps
   * working on unrelated tools. Defaults to 'all'.
   */
  readonly scope?: TurnScope | readonly TurnScope[];
  /** Human-readable motive recorded on the takeover audit trail. */
  readonly reason?: string;
  /**
   * Shadow mode (default true): the agent transitions to 'shadow' ownership —
   * human commands pass through while interventions are recorded as audit
   * events for the semantic graph. When false, ownership transfers to 'human'
   * (hard freeze without observation).
   */
  readonly shadow?: boolean;
  readonly traceId?: string;
  readonly runId?: string;
}

/** Minimal projection of an action used for scope evaluation. */
export interface ActionScopeTarget {
  toolName: string;
  surface: string;
}

/**
 * Evaluates whether an action falls inside a takeover scope:
 * - 'all' matches everything.
 * - Surface presets ('terminal' | 'filesystem' | 'network') match by surface
 *   or by tool namespace.
 * - 'docker:*' matches any tool in the docker namespace.
 * - 'git:push' matches the exact tool id.
 * - 'database' matches the exact tool or any 'database:*' child.
 */
export function scopeMatchesAction(scope: TurnScope, action: ActionScopeTarget): boolean {
  if (scope === 'all') {
    return true;
  }
  if (scope === 'terminal' || scope === 'filesystem' || scope === 'network') {
    return (
      action.surface === scope ||
      action.toolName === scope ||
      action.toolName.startsWith(`${scope}:`)
    );
  }
  if (scope.endsWith(':*')) {
    return action.toolName.startsWith(scope.slice(0, -1));
  }
  if (scope.includes(':')) {
    return action.toolName === scope;
  }
  return action.toolName === scope || action.toolName.startsWith(`${scope}:`);
}

/** Any-of evaluation for multi-scope takeovers. */
export function scopeMatchesAny(
  scopes: readonly TurnScope[],
  action: ActionScopeTarget,
): boolean {
  return scopes.some((scope) => scopeMatchesAction(scope, action));
}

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
