export * from '../../domain/security/sentinel/SentinelHarnessComposition.js';
import { SentinelHarnessComposition } from '../../domain/security/sentinel/SentinelHarnessComposition.js';
import { SentinelDaemonProcessLauncher } from '../../infrastructure/security/daemon/SentinelDaemonProcessLauncher.js';

let productionHarness: SentinelHarnessComposition | null = null;

/**
 * Production sentinel harness composition.
 *
 * Strict default: the sentinel daemon is supervised OUT-OF-PROCESS by the
 * launcher (real spawned host, stdout credential handshake, physical
 * pid-isolation check). The explicit ZAVORTH_SENTINEL_IN_PROCESS=1 escape
 * opts into the legacy in-process supervisor — local development and fast
 * unit suites only, never a silent fallback.
 */
export function getSentinelHarness(): SentinelHarnessComposition {
  if (process.env.ZAVORTH_SENTINEL_IN_PROCESS === '1') {
    return SentinelHarnessComposition.getInstance();
  }
  if (!productionHarness) {
    productionHarness = SentinelHarnessComposition.create({
      supervisor: new SentinelDaemonProcessLauncher(),
    });
  }
  return productionHarness;
}

/** Resets the strict production singleton (test hygiene only). */
export function resetProductionSentinelHarness(): void {
  productionHarness = null;
}
