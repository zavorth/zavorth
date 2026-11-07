/**
 * Correlation: turning a stream of single observations into a story.
 *
 * A refusal here and a refusal there is noise. Ten refusals from one persona in
 * two seconds is an attack, and no amount of counting individual events will say
 * so. This module is what turns the second thing into the first: it groups a
 * burst by (kind, persona) within a window and reports how many, how fast, and
 * how bad.
 *
 * It is arithmetic over the ledger, not a model. It reads what the bus and the
 * gate already published, so it adds no new storage and no new call site.
 *
 * The honest limit: it sees only what was published. A subsystem that reports
 * nothing correlates to nothing.
 */

import type { SentinelObservation } from './SentinelObservationBus.js';

export interface CorrelationOptions {
  /** @integer how wide a burst may be, in ms, before it stops being one. */
  readonly windowMs?: number;
  /** @integer how many records to consider, so a flood cannot stall the caller. */
  readonly cap?: number;
}

export interface CorrelationFinding {
  readonly kind: string;
  readonly personaId: string | null;
  readonly count: number;
  readonly firstAt: number;
  readonly lastAt: number;
  readonly severity: 'low' | 'medium' | 'high';
}

const DEFAULT_WINDOW_MS = 10_000;
const DEFAULT_CAP = 1_000;

/** Thresholds that decide how loud a burst is. */
const SEVERITY: readonly { readonly atLeast: number; readonly severity: CorrelationFinding['severity'] }[] = [
  { atLeast: 8, severity: 'high' },
  { atLeast: 4, severity: 'medium' },
  { atLeast: 2, severity: 'low' },
];

export function correlateObservations(
  observations: readonly SentinelObservation[],
  options: CorrelationOptions = {},
): readonly CorrelationFinding[] {
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  const cap = options.cap ?? DEFAULT_CAP;

  const buckets = new Map<string, { kind: string; personaId: string | null; items: number[] }>();

  for (const observation of observations.slice(0, cap)) {
    const kind = String(observation.kind || '').trim();
    if (!kind) continue;
    const at = observation.at ?? 0;
    const key = `${kind}::${observation.personaId ?? ''}`;
    const bucket = buckets.get(key) ?? { kind, personaId: observation.personaId ?? null, items: [] };
    bucket.items.push(at);
    buckets.set(key, bucket);
  }

  const findings: CorrelationFinding[] = [];

  for (const bucket of buckets.values()) {
    const times = [...bucket.items].sort((a, b) => a - b);
    const firstAt = times[0];
    const lastAt = times[times.length - 1];

    // A burst spans at most the window. Either the whole run is one, or the
    // later records are counted from the first record that is still inside it.
    const withinWindow = times.filter((time) => time - firstAt <= windowMs);
    if (withinWindow.length < 2) continue;

    findings.push({
      kind: bucket.kind,
      personaId: bucket.personaId,
      count: withinWindow.length,
      firstAt,
      lastAt: withinWindow[withinWindow.length - 1],
      severity: severityFor(withinWindow.length),
    });
  }

  return findings.sort((a, b) => b.count - a.count || (a.firstAt - b.firstAt));
}

function severityFor(count: number): CorrelationFinding['severity'] {
  for (const threshold of SEVERITY) {
    if (count >= threshold.atLeast) return threshold.severity;
  }
  return 'low';
}
