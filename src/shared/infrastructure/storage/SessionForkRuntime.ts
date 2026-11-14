/**
 * Session fork runtime contract.
 *
 * Branching a session is a domain decision, but the session record store lives
 * in the shared layer and is consumed by surfaces that never boot the domain
 * runtime (the gateway app). The contract therefore lives here, next to the
 * record store: the booted runtime binds the fork owner, and the store
 * delegates to it. A process without a bound owner keeps the record-level
 * branch — there is no journal in that process to disagree with.
 */

export interface SessionForkOptions {
  /** Name of the branch; defaults to a title derived from the parent. */
  readonly title?: string;
  /** Explicit branch id; generated when omitted. */
  readonly newSessionId?: string;
  /** Surface that requested the branch (audit trail). */
  readonly surface?: string;
}

export type SessionForkFailureReason =
  | 'not-found'
  | 'out-of-bounds'
  | 'runtime-unavailable'
  | 'journal-refused';

export interface SessionForkOutcome {
  readonly ok: boolean;
  readonly newSessionId: string;
  readonly parentSessionId: string;
  readonly retainedTurns: number;
  readonly title: string;
  readonly error?: string;
  readonly reason?: SessionForkFailureReason;
}

/** The fork capability every surface depends on. */
export interface SessionForkPort {
  /** Branches the session, keeping the first `retainedTurns` turns. */
  forkFromTurn(sourceSessionId: string, retainedTurns: number, options?: SessionForkOptions): SessionForkOutcome;
  /** Branches the session, keeping its whole history. */
  forkWholeSession(sourceSessionId: string, options?: SessionForkOptions): SessionForkOutcome;
}

let boundForkRuntime: SessionForkPort | null = null;

/** Binds the process-wide fork owner (idempotent). */
export function bindSessionForkRuntime(runtime: SessionForkPort | null): void {
  boundForkRuntime = runtime;
}

/** The bound fork owner, or null when no runtime was bound. */
export function resolveSessionForkRuntime(): SessionForkPort | null {
  return boundForkRuntime;
}
