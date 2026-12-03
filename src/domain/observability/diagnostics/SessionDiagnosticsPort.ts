/**
 * Session diagnostics port.
 *
 * The operator view of the session history: how healthy the mirroring path is
 * and how much the session journal recorded as spend. The port lives in the
 * observability domain so any runtime diagnostic can consume it without
 * depending on the session infrastructure that produces it.
 */

export type SessionMirrorDiagnostics = {
  readonly status: 'ok' | 'degraded';
  readonly trackedSessions: number;
  readonly lastError: string | null;
  readonly lastFailureAt: string | null;
  /** Appends that failed earlier and later succeeded. */
  readonly recoveredAppends: number;
};

export type SessionSpendDiagnostics = {
  readonly sessions: number;
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly costUsd: number;
  /** Turns recorded without a price: their cost is unknown, not zero. */
  readonly unpricedTurns: number;
};

export type SessionDiagnostics = {
  readonly mirror: SessionMirrorDiagnostics;
  /** Null when the journal could not be read: the spend is unknown, not zero. */
  readonly spend: SessionSpendDiagnostics | null;
};

export interface SessionDiagnosticsPort {
  describeSessionHealth(): SessionDiagnostics;
}
