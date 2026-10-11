/**
 * External Agent Invocation State Contract (PLANO-5 L3).
 *
 * Represents the observable lifecycle state of an asynchronous external agent
 * invocation. Tracks liveness through 3 distinct signals (structured, file-diff, cpu)
 * to prevent false-positive termination during thinking / non-streaming periods.
 *
 * Pure domain contract (Zero any, EN-First, DDD compliant).
 */

export type ExternalAgentInvocationStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'timeout-heartbeat';

export type ExternalAgentLivenessSignal = 'structured' | 'file-diff' | 'cpu';

export interface ExternalAgentLivenessRecord {
  readonly timestamp: string;
  readonly signal: ExternalAgentLivenessSignal;
  readonly details?: string;
}

export interface ExternalAgentInvocationState {
  readonly invocationId: string;
  readonly profileId: string;
  readonly status: ExternalAgentInvocationStatus;
  readonly startedAt: string;
  readonly lastProgressAt: string;
  readonly lastSignal: ExternalAgentLivenessSignal | null;
  readonly heartbeatMisses: number;
  readonly stdoutTail: string;
  readonly stderrTail: string;
  readonly exitCode?: number | null;
  readonly terminationReason?: string | null;
  readonly recentSignals?: readonly ExternalAgentLivenessRecord[];
}
