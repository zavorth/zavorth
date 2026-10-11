/**
 * PTY Completion Contract (PLANO-5 L6).
 *
 * Defines deterministic completion detection contracts for interactive PTY
 * sessions without fragile screen regex or ANSI escape parsing.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import { randomUUID } from 'node:crypto';
import type { TransportDegradationNotice } from './TransportDegradationNotice.js';

export type PtyCompletionDetectionMode =
  | 'structured-marker'
  | 'idle-heartbeat'
  | 'exit-code';

export interface PtyCompletionStrategy {
  readonly mode: PtyCompletionDetectionMode;
  /** Cryptographic or deterministic marker token, e.g. `__ZAVORTH_PTY_DONE_<uuid>__` */
  readonly markerToken?: string;
  /** Maximum idle window seconds before 3-signal heartbeat timeout occurs */
  readonly idleWindowSec?: number;
  readonly confidence: 'deterministic' | 'heuristic-liveness';
}

export interface PtyExecutionResult {
  readonly exitCode: number | null;
  readonly rawTranscriptSha256: string;
  readonly transcriptBytes: number;
  readonly completionMode: PtyCompletionDetectionMode;
  readonly stdout: string;
  readonly stderr: string;
  readonly degradationNotice?: TransportDegradationNotice;
}

export function generatePtyMarkerToken(): string {
  const tokenUuid = randomUUID().replace(/-/g, '');
  return `__ZAVORTH_PTY_DONE_${tokenUuid}__`;
}
