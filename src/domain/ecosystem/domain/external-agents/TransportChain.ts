/**
 * Ordered transport chain for a registered external agent profile.
 *
 * The chain is the durable replacement for the single legacy `adapter` field:
 * it lists every transport the runtime verified for the agent, ordered from
 * the richest to the simplest. Invariants:
 *
 * 1. Entries are ordered by descending transport richness (acp > mcp > http > cli).
 * 2. Kind values are unique; no transport appears twice.
 * 3. A chain is non-empty; a profile without a verified transport keeps the
 *    legacy `adapter` value as a one-element fallback chain.
 */

import type { TransportKind } from './TransportKind.js';
import { TRANSPORT_RICHNESS } from './TransportKind.js';

export type TransportChainEntry = {
  kind: TransportKind;
  /** Command for acp/cli transports. */
  command: string | null;
  args: string[];
  /** Endpoint for http/mcp transports. */
  endpoint: string | null;
  promptMode: 'stdin' | 'arg' | 'json';
  lastProbe: {
    ok: boolean;
    status: 'ok' | 'degraded' | 'unavailable';
    at: string;
    latencyMs: number | null;
    error: string | null;
  };
};

export type TransportChain = {
  transports: TransportChainEntry[];
};

export type ChainBuildInput = {
  command?: string | null;
  args?: string[] | null;
  endpoint?: string | null;
  promptMode?: 'stdin' | 'arg' | 'json' | null;
};

export function compareTransportKinds(a: TransportKind, b: TransportKind): number {
  return TRANSPORT_RICHNESS[b] - TRANSPORT_RICHNESS[a];
}

/**
 * Builds a sanitized chain from probe details: keeps only reachable probes
 * (`ok`), dedupes by kind, and orders by descending richness. Returns an
 * empty chain when no transport is reachable (callers must fail closed).
 */
export function buildTransportChain(
  probeResults: Array<{ kind: TransportKind; status: string; at: string; latencyMs: number | null; error: string | null }>,
  hints: ChainBuildInput,
): TransportChain {
  const args = Array.isArray(hints.args) ? hints.args.map(String) : [];
  const promptMode = hints.promptMode ?? 'stdin';

  const reachable = probeResults
    .filter((result) => result.status === 'ok')
    .sort((a, b) => compareTransportKinds(a.kind, b.kind));

  const seen = new Set<TransportKind>();
  const transports: TransportChainEntry[] = [];
  for (const result of reachable) {
    if (seen.has(result.kind)) continue;
    seen.add(result.kind);
    transports.push({
      kind: result.kind,
      command: result.kind === 'http' ? null : hints.command ?? null,
      args: result.kind === 'http' ? [] : [...args],
      endpoint: result.kind === 'acp' || result.kind === 'cli' ? null : hints.endpoint ?? null,
      promptMode,
      lastProbe: {
        ok: true,
        status: 'ok',
        at: result.at,
        latencyMs: result.latencyMs,
        error: null,
      },
    });
  }

  return { transports };
}

/**
 * Normalizes a persisted chain (or a legacy single-adapter fallback) into a
 * validated chain. Dedupes by kind, drops unknown kinds, and re-sorts by
 * richness so stored data cannot violate the ordering invariant.
 */
export function sanitizeTransportChain(
  value: unknown,
  legacyFallback: { kind: TransportKind; command: string | null; args: string[]; endpoint: string | null; promptMode: 'stdin' | 'arg' | 'json' },
): TransportChain {
  const rawEntries = (value as { transports?: unknown } | null | undefined)?.transports;
  const entries = Array.isArray(rawEntries) ? rawEntries : [];
  const seen = new Set<TransportKind>();
  const transports: TransportChainEntry[] = [];

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const candidate = entry as Partial<TransportChainEntry>;
    const kind = candidate.kind;
    if (kind !== 'acp' && kind !== 'mcp' && kind !== 'http' && kind !== 'cli') continue;
    if (seen.has(kind)) continue;
    seen.add(kind);
    transports.push({
      kind,
      command: typeof candidate.command === 'string' && candidate.command.trim() ? candidate.command : legacyFallback.command,
      args: Array.isArray(candidate.args) ? candidate.args.map(String) : [...legacyFallback.args],
      endpoint: typeof candidate.endpoint === 'string' && candidate.endpoint.trim() ? candidate.endpoint : legacyFallback.endpoint,
      promptMode: candidate.promptMode === 'arg' || candidate.promptMode === 'json' ? candidate.promptMode : legacyFallback.promptMode,
      lastProbe: {
        ok: candidate.lastProbe?.ok === true,
        status: candidate.lastProbe?.status === 'degraded' || candidate.lastProbe?.status === 'unavailable'
          ? candidate.lastProbe.status
          : 'ok',
        at: typeof candidate.lastProbe?.at === 'string' ? candidate.lastProbe.at : '',
        latencyMs: typeof candidate.lastProbe?.latencyMs === 'number' ? candidate.lastProbe.latencyMs : null,
        error: typeof candidate.lastProbe?.error === 'string' ? candidate.lastProbe.error : null,
      },
    });
  }

  if (transports.length === 0) {
    transports.push({
      kind: legacyFallback.kind,
      command: legacyFallback.command,
      args: [...legacyFallback.args],
      endpoint: legacyFallback.endpoint,
      promptMode: legacyFallback.promptMode,
      lastProbe: { ok: false, status: 'unavailable', at: '', latencyMs: null, error: null },
    });
  }

  transports.sort((a, b) => compareTransportKinds(a.kind, b.kind));
  return { transports };
}
