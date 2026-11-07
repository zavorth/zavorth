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
  return {
    supervisor,
    reason: 'out-of-process',
    harness: getSentinelHarness({ supervisor }),
  };
}
