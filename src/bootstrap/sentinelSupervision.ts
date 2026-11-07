/**
 * Sentinel supervision composition.
 *
 * The harness is a process singleton that five subsystems share (channels,
 * tool circuit breaker, subagent swarm, persona runners, resident status).
 * That single shared authority only means something if it is built once, by
 * the boot, with the isolation policy attached - otherwise the first consumer
 * to ask silently fixes the mode for everyone else.
 *
 * This module owns that one construction: it reads the policy, builds the
 * supervisor when the host can run one, and hands the harness to the boot.
 */

import { SentinelDaemonProcessLauncher } from '../infrastructure/security/daemon/SentinelDaemonProcessLauncher.js';
import { buildSentinelConfig } from '../shared/config/sections/sentinelConfig.js';
import { attachIndependentLivenessWatch, type IndependentLivenessWatch } from '../domain/security/sentinel/IndependentLivenessWatch.js';
import type { SentinelDaemonSupervisorPort } from '../domain/security/sentinel/SentinelHarnessComposition.js';
import type { SentinelDaemonProcessHandle } from '../infrastructure/security/daemon/SentinelDaemonProcessLauncher.js';
import { getSentinelHarness, type SentinelHarnessComposition } from '../domain/security/sentinel/SentinelHarnessComposition.js';

export interface SentinelSupervisionResolution {
  /** The supervisor to attach, or null when the host stays in-process. */
  readonly supervisor: SentinelDaemonSupervisorPort | null;
  /** Why, in a form worth logging. */
  readonly reason: SentinelSupervisionReason;
  /** The shared harness, already composed. */
  readonly harness: SentinelHarnessComposition;
}

export type SentinelSupervisionReason = 'out-of-process' | 'in-process-forced';

/**
 * Wraps a supervisor so the composition observes the events on the handle it
 * returns, without starting a second daemon.
 *
 * The harness is what starts the supervisor, and the supervision events live on
 * the handle that start returns - so the observation has to be attached to the
 * handle the harness receives, not to a handle this module started itself.
 *
 * Exported because the observation is the contract under test: a composition
 * that observed nothing would still look identical from the outside.
 */
export function observeSupervision(
  supervisor: SentinelDaemonSupervisorPort,
  liveness: IndependentLivenessWatch,
  onHandle: (handle: SentinelDaemonProcessHandle) => void,
): SentinelDaemonSupervisorPort {
  return {
    start: async () => {
      const handle = await supervisor.start();
      onHandle(handle);
      return handle;
    },
    stop: () => supervisor.stop(),
  };
}

/**
 * Resolves the supervision for a supervisor supplied by the caller.
 *
 * The production path builds its own launcher; this exposes the same
 * composition so a test can supply one it can watch.
 */
export function resolveSentinelSupervisionWith(
  supervisor: SentinelDaemonSupervisorPort,
): SentinelSupervisionResolution {
  const liveness = attachIndependentLivenessWatch();
  const observing = observeSupervision(supervisor, liveness, attachLivenessObserver(liveness));

  return {
    supervisor: observing,
    reason: 'out-of-process',
    harness: getSentinelHarness({ supervisor: observing }),
  };
}

/** Turns what the supervisor saw into liveness evidence on the handle. */
function attachLivenessObserver(liveness: IndependentLivenessWatch) {
  return (handle: SentinelDaemonProcessHandle): void => {
    handle.onSupervisionEvent((event) => {
      if (event.type === 'respawned') {
        liveness.reportUnexpectedExit({ pid: handle.getDaemonPid(), attempts: event.attempt });
        return;
      }
      liveness.reportRespawnExhausted({ attempts: event.attempts, lastError: event.lastError });
    });
  };
}

/** Composes the shared harness with its supervision policy. */
export function resolveSentinelSupervision(): SentinelSupervisionResolution {
  const { sentinelSupervisionMode } = buildSentinelConfig();

  if (sentinelSupervisionMode === 'in-process') {
    return {
      supervisor: null,
      reason: 'in-process-forced',
      harness: getSentinelHarness(),
    };
  }

  const supervisor = new SentinelDaemonProcessLauncher();
  const liveness = attachIndependentLivenessWatch();
  const observing = observeSupervision(supervisor, liveness, attachLivenessObserver(liveness));

  return {
    supervisor: observing,
    reason: 'out-of-process',
    harness: getSentinelHarness({ supervisor: observing }),
  };
}
