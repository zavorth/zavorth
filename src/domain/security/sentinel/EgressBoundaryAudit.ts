/**
 * The plane's self-check: is the boundary still the one that governs?
 *
 * Installing a boundary is not the same as keeping it. Another module that
 * replaces the global fetch - the plugin sandbox broker is one, and it does not
 * chain through the previous fetch - leaves the gate governing only the requests
 * that still reach it. Nothing breaks loudly; the requests simply stop passing
 * through, and nobody hears about it.
 *
 * So the boot remembers the boundary it installed and checks, on every
 * maintenance tick, that the global fetch is still it. It does not reinstall
 * itself: a fight over the global fetch is a fight nobody wins, and an operator
 * who is told can decide, while one who is not told decides nothing.
 */

import { publishObservation } from './SentinelObservationBus.js';

/** The boundary this process installed, or null before the boot ran. */
let installedBoundary: typeof globalThis.fetch | null = null;

/** Records the boundary the boot installed. Called by the composition root. */
export function rememberInstalledBoundary(fetchImpl: typeof globalThis.fetch): void {
  installedBoundary = fetchImpl;
}

/** Forgets the boundary this process installed. Intended for unit suites only. */
export function forgetInstalledBoundary(): void {
  installedBoundary = null;
}

/** Whether something else has taken the global fetch since the install. */
export function isEgressBoundaryDisplaced(): boolean {
  if (!installedBoundary) return false;
  return globalThis.fetch !== installedBoundary;
}

/** Runs the self-check and publishes the outcome when the boundary was displaced. */
export function auditEgressBoundaryInstallation(): void {
  if (!isEgressBoundaryDisplaced()) return;

  publishObservation({
    category: 'security',
    kind: 'egress-boundary-displaced',
    summary: 'the network boundary was displaced: another module replaced the global fetch',
    detail: { displaced: true },
  });
}
