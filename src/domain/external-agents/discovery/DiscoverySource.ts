import type { DiscoveredAgentCandidate } from './DiscoveredAgentCandidate.js';
import { parseDiscoveredAgentCandidate } from './DiscoveredAgentCandidate.js';
import type { DiscoverySourceKind } from './DiscoverySourceKind.js';

/**
 * Universal discovery source contract (Phase P1.b.1).
 *
 * Every collector must honour one promise: collect() NEVER throws — an
 * offline or broken source degrades into warnings while the overall
 * discovery run continues (fail-soft by contract). This module owns the
 * promise: `collectFromDiscoverySource` enforces it for any
 * implementation and validates every candidate fail-closed, so the
 * aggregator (P1.b.2) can race sources without defensive try/catch of
 * its own.
 */

export interface DiscoveryCollectionResult {
  readonly candidates: readonly DiscoveredAgentCandidate[];
  readonly warnings: readonly string[];
}

export interface DiscoverySource {
  readonly sourceKind: DiscoverySourceKind;
  collect(): Promise<DiscoveryCollectionResult>;
}

/** Normalizes any failure into a one-sentence warning receipt. */
function failureWarning(sourceKind: DiscoverySourceKind, detail: string): string {
  return `discovery source "${sourceKind}" failed: ${detail}`;
}

/** Keeps only non-empty strings; a broken source must not break the run. */
function normalizeWarnings(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

/**
 * Contract-enforcing wrapper around any DiscoverySource: a throwing or
 * malformed collect() becomes an empty candidate list plus one warning;
 * structurally invalid candidates are dropped fail-closed (never
 * partially trusted) with a receipt of how many were rejected.
 */
export async function collectFromDiscoverySource(source: DiscoverySource): Promise<DiscoveryCollectionResult> {
  let collected: unknown;
  try {
    collected = await source.collect();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { candidates: [], warnings: [failureWarning(source.sourceKind, message)] };
  }

  if (!collected || typeof collected !== 'object') {
    return { candidates: [], warnings: [failureWarning(source.sourceKind, 'returned a malformed collection')] };
  }
  const record = collected as { candidates?: unknown; warnings?: unknown };
  if (!Array.isArray(record.candidates)) {
    return { candidates: [], warnings: [failureWarning(source.sourceKind, 'returned a malformed candidate list')] };
  }

  const candidates: DiscoveredAgentCandidate[] = [];
  let dropped = 0;
  for (const raw of record.candidates) {
    const parsed = parseDiscoveredAgentCandidate(raw);
    if (parsed) {
      candidates.push(parsed);
    } else {
      dropped += 1;
    }
  }

  const warnings = [...normalizeWarnings(record.warnings)];
  if (dropped > 0) {
    warnings.push(`discovery source "${source.sourceKind}" dropped ${dropped} invalid candidate(s) fail-closed`);
  }
  return { candidates, warnings };
}
