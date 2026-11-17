/**
 * Session fork runtime contract.
 *
 * Branching a session is a domain decision, but the session record store lives
 * in the shared layer and is consumed by surfaces that never boot the domain
 * runtime (the gateway app). The contract therefore lives here, next to the
 * record store: the booted runtime binds one fork owner, and the store
 * delegates to it. A process without a bound owner fails closed.
 */

export interface SessionForkOptions {
  /** Name of the branch; defaults to a title derived from the parent. */
  readonly title?: string;
  /** Explicit branch id; generated when omitted. */
  readonly newSessionId?: string;
  /** Surface that requested the branch (audit trail). */
  readonly surface?: string;
  /** Metadata carried by the branch projection. */
  readonly metadata?: Record<string, unknown>;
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
  /** Canonical branch creation time. */
  readonly forkedAt: string;
  /** Surface that initiated the branch. */
  readonly surface: string;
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

const SESSION_FORK_RUNTIME_KEY = '__zavorthSessionForkRuntimeV1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSessionForkPort(value: unknown): value is SessionForkPort {
  if (!isRecord(value)) return false;
  return typeof value['forkFromTurn'] === 'function'
    && typeof value['forkWholeSession'] === 'function';
}

function readBoundForkRuntime(): SessionForkPort | null {
  const value: unknown = Reflect.get(globalThis, SESSION_FORK_RUNTIME_KEY);
  return isSessionForkPort(value) ? value : null;
}

/** Error raised when a surface attempts to fork without a bound owner. */
export class SessionForkRuntimeUnavailableError extends Error {
  public readonly reason = 'runtime-unavailable' as const;

  constructor(message = 'The session fork runtime is unavailable.') {
    super(message);
    this.name = 'SessionForkRuntimeUnavailableError';
  }
}

/**
 * Binds the process-wide fork owner.
 *
 * Binding the same owner again is idempotent. Binding a different owner is
 * refused so two services cannot make competing lineage decisions.
 */
export function bindSessionForkRuntime(runtime: SessionForkPort | null): void {
  const current = readBoundForkRuntime();
  if (runtime === null) {
    Reflect.deleteProperty(globalThis, SESSION_FORK_RUNTIME_KEY);
    return;
  }
  if (current && current !== runtime) {
    throw new Error('A different session fork runtime is already bound in this process.');
  }
  Reflect.set(globalThis, SESSION_FORK_RUNTIME_KEY, runtime);
}

/** The bound fork owner, or null when no runtime was bound. */
export function resolveSessionForkRuntime(): SessionForkPort | null {
  return readBoundForkRuntime();
}

/** The bound fork owner, or a typed failure when no runtime is available. */
export function requireSessionForkRuntime(): SessionForkPort {
  const runtime = readBoundForkRuntime();
  if (!runtime) throw new SessionForkRuntimeUnavailableError();
  return runtime;
}
