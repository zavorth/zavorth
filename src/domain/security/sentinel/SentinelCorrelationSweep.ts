/**
 * The correlation sweep: what makes correlation real.
 *
 * Correlation was a pure function nobody called, which meant the system could
 * see a burst and say nothing about it. This module runs it: it reads what is
 * new in the ledger since the last sweep, correlates it, publishes each finding,
 * and remembers where it stopped so a burst is reported once rather than on
 * every pass.
 *
 * The watermark is the point. Without it, a periodic sweep re-reports the same
 * history forever and the finding becomes noise - which is worse than no
 * finding, because it trains the operator to ignore the stream.
 *
 * The sweep is safe to run on a timer and safe to run never: if it fails, the
 * ledger is untouched and the next sweep starts from the last good watermark.
 */

import { correlateObservations, type CorrelationFinding } from './SentinelCorrelation.js';
import { publishObservation } from './SentinelObservationBus.js';
import type { SentinelViolationLedger } from './SentinelViolationLedger.js';

export interface CorrelationSweepOptions {
  readonly ledger: SentinelViolationLedger;
  /** How many records to consider, so a large ledger cannot stall the sweep. */
  readonly cap?: number;
  /** How wide a burst may be before it stops being one. */
  readonly windowMs?: number;
}

export interface CorrelationSweepResult {
  readonly findings: readonly CorrelationFinding[];
  readonly published: number;
  /** How many records the sweep considered. */
  readonly considered: number;
}

interface SweepState {
  watermark: string | null;
}

const DEFAULT_CAP = 1_000;
const DEFAULT_WINDOW_MS = 10_000;

const state: SweepState = { watermark: null };

/** Where the sweep stopped, for a suite that needs to assert on it. */
export function correlationWatermark(): string | null {
  return state.watermark;
}

/** Forgets the watermark. Intended for unit suites only. */
export function resetCorrelationWatermark(): void {
  state.watermark = null;
}

export function runCorrelationSweep(options: CorrelationSweepOptions): CorrelationSweepResult {
  const cap = options.cap ?? DEFAULT_CAP;
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;

  const records = options.ledger.list({
    kind: 'observation',
    since: state.watermark ?? undefined,
    limit: cap,
  });

  // Strictly after the watermark: the record that carried it was already
  // swept, and an inclusive bound reports the boundary record on every pass.
  const swept = records.filter((record) => state.watermark === null || record.at > state.watermark);

  const observations = swept.map((record) => ({
    category: 'security' as const,
    kind: String(record.reason).replace(/^[a-z]+:/, ''),
    summary: String(record.detail?.summary ?? record.reason),
    personaId: record.personaId,
    sessionId: record.sessionId,
    at: Date.parse(record.at),
  }));

  const findings = correlateObservations(observations, { windowMs, cap });

  let published = 0;
  for (const finding of findings) {
    publishObservation({
      category: 'security',
      kind: 'correlation-finding',
      summary: `${finding.count} ${finding.kind} events for ${finding.personaId ?? 'no identity'} in one window (${finding.severity})`,
      detail: {
        kind: finding.kind,
        count: finding.count,
        severity: finding.severity,
        firstAt: finding.firstAt,
        lastAt: finding.lastAt,
      },
      personaId: finding.personaId,
    });
    published += 1;
  }

  const newest = swept.reduce<string | null>(
    (latest, record) => (latest === null || record.at > latest ? record.at : latest),
    state.watermark,
  );
  state.watermark = newest;

  return { findings, published, considered: swept.length };
}
