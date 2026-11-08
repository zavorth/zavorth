/**
 * Independent liveness evidence.
 *
 * The launcher already watches the supervised process by itself - a child exit
 * handler, bounded respawns, an event for both - which is what makes this watch
 * independent: the agent does not report its own health, the supervisor sees the
 * process stop. What was missing was the *evidence*. An unexpected exit and an
 * exhausted respawn limit were log lines, so after a restart the operator could
 * not tell that the sentinel had died, or how many times.
 *
 * This module turns those two events into violations on the harness's own
 * subscription, so they land in the persistent ledger beside everything else.
 * An intentional teardown produces nothing: stopping on purpose is not an
 * incident.
 */

import { getSentinelHarness } from './SentinelHarnessComposition.js';

export type LivenessEventKind = 'unexpected-exit' | 'respawn-exhausted' | 'intentional-stop';

export interface UnexpectedExitReport {
  readonly pid: number;
  readonly attempts: number;
}

export interface RespawnExhaustedReport {
  readonly attempts: number;
  readonly lastError: string;
}

export interface IndependentLivenessWatch {
  reportUnexpectedExit(report: UnexpectedExitReport): void;
  reportRespawnExhausted(report: RespawnExhaustedReport): void;
  reportIntentionalStop(): void;
}

export interface IndependentLivenessWatchOptions {
  onViolation?: (reason: string) => void;
}

/** Attaches the watch and reports the two incidents the supervisor observes. */
export function attachIndependentLivenessWatch(options: IndependentLivenessWatchOptions = {}): IndependentLivenessWatch {
  const record = (reason: string): void => {
    options.onViolation?.(reason);
    void getSentinelHarness()
      .recordViolation({
        timestamp: new Date().toISOString(),
        source: 'liveness',
        reason,
      })
      .catch(() => undefined);
  };

  return {
    reportUnexpectedExit: ({ pid, attempts }) => {
      record(`supervised sentinel daemon exited unexpectedly (pid ${pid}, respawn attempt ${attempts}).`);
    },
    reportRespawnExhausted: ({ attempts, lastError }) => {
      record(`supervised sentinel daemon respawn limit exhausted after ${attempts} attempt(s): ${lastError}.`);
    },
    reportIntentionalStop: () => {
      // Stopping on purpose is not an incident.
    },
  };
}
