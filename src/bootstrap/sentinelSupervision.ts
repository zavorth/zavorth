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
 * Composes the shared harness with its supervision policy.
 *
 * Constructing the launcher cannot fail - it only resolves a path. The failure
 * that matters happens when the supervisor starts, and the harness already
 * degrades to `degraded` with a logged reason there, which is the documented
 * policy: hardening must never take the boot down, and it must never degrade
 * quietly.
 */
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
  const observing = observeSupervision(supervisor, liveness, livenessObserver(liveness));

  return {
    supervisor: observing,
    reason: 'out-of-process',
    harness: getSentinelHarness({ supervisor: observing }),
  };
}

/**
 * Resolves the supervision for a supervisor supplied by the caller.
 *
 * The production path builds its own launcher; this exposes the same composition
 * so a test can supply one it can watch.
 */
export function resolveSentinelSupervisionWith(
  supervisor: SentinelDaemonSupervisorPort,
): SentinelSupervisionResolution {
  const liveness = attachIndependentLivenessWatch();
  const observing = observeSupervision(supervisor, liveness, livenessObserver(liveness));

  return {
    supervisor: observing,
    reason: 'out-of-process',
    harness: getSentinelHarness({ supervisor: observing }),
  };
}

/**
 * Wraps a supervisor so the composition observes what it reports.
 *
 * The port answers `start` with a binding, and the supervision events live on
 * the handle the launcher returns - an infrastructure type the domain must not
 * depend on to observe its own daemon. So the observation is attached here, over
 * whatever the supervisor reports, and the domain keeps its type.
 *
 * Exported because the observation is the contract under test: a composition
 * that observed nothing would still look identical from the outside.
 */
export function observeSupervision(
  supervisor: SentinelDaemonSupervisorPort,
  liveness: IndependentLivenessWatch,
  onObservation: (observation: unknown) => void,
): SentinelDaemonSupervisorPort {
  return {
    start: async () => {
      const binding = await supervisor.start();
      const withEvents = binding as unknown as {
        onSupervisionEvent?: (listener: (event: unknown) => void) => () => void;
      };
      withEvents.onSupervisionEvent?.(onObservation);
      return binding;
    },
    stop: () => supervisor.stop(),
  };
}

/** Turns what the supervisor saw into liveness evidence. */
function livenessObserver(liveness: IndependentLivenessWatch) {
  return (observation: unknown): void => {
    const event = observation as {
      type?: string;
      attempt?: number;
      attempts?: number;
      lastError?: string;
      pid?: number;
    };
    if (event.type === 'respawned') {
      liveness.reportUnexpectedExit({ pid: event.pid ?? 0, attempts: event.attempt ?? 0 });
      return;
    }
    if (event.type === 'respawn-exhausted') {
      liveness.reportRespawnExhausted({ attempts: event.attempts ?? 0, lastError: event.lastError ?? 'unknown' });
    }
  };
}
