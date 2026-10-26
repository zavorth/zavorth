import type { UniversalAgentRequest, UniversalAgentRun } from '../../../../domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import type { NaturalCapabilityDiscoverySnapshot } from '../../../../domain/execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';

function normalizeToolName(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function collectNames(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return values.map(normalizeToolName).filter(Boolean);
}

function discoverySnapshot(run?: UniversalAgentRun | null): NaturalCapabilityDiscoverySnapshot | null {
  const metadata = run?.metadata;
  if (!metadata || typeof metadata !== 'object') return null;
  const snapshot = (metadata as Record<string, unknown>).naturalCapabilityDiscovery;
  if (!snapshot || typeof snapshot !== 'object') return null;
  return snapshot as NaturalCapabilityDiscoverySnapshot;
}

/**
 * Intent-requested tool names for a turn, from structured signals only:
 * explicit caller requests plus the capability-discovery recommendations
 * already computed for this run. Free text is never scanned here — the
 * discovery service is a structured-signal index (no vector/cosine intent
 * guessing) and the LLM owns every cognitive choice through explicit tool
 * calls. Profile-agnostic by construction: no profile id or tool name is
 * hardcoded, so every present and future profile resolves intent the same
 * way.
 */
export function resolveIntentToolNames(input: {
  request?: UniversalAgentRequest | null;
  run?: UniversalAgentRun | null;
}): string[] {
  const names = new Set<string>();
  for (const name of collectNames(input.request?.requestedTools)) {
    names.add(name);
  }
  const snapshot = discoverySnapshot(input.run);
  if (snapshot) {
    for (const name of collectNames(snapshot.recommendedToolNames)) {
      names.add(name);
    }
  }
  const hintProfile = snapshot?.toolHintProfile;
  if (hintProfile && typeof hintProfile === 'object') {
    for (const name of collectNames(
      (hintProfile as { recommendedToolNames?: unknown }).recommendedToolNames,
    )) {
      names.add(name);
    }
  }
  for (const recommendation of snapshot?.recommendations ?? []) {
    for (const name of collectNames(recommendation?.toolIds)) {
      names.add(name);
    }
  }
  // Quarantined tools stay out even when named: intent never overrides trust.
  const quarantine = snapshot?.quarantine;
  if (quarantine && typeof quarantine === 'object') {
    for (const name of collectNames(
      (quarantine as { blockedToolIds?: unknown }).blockedToolIds,
    )) {
      names.delete(name);
    }
  }
  return Array.from(names);
}

/** True when any alias of a tool definition was requested by intent. */
export function matchesIntentTools(aliases: readonly string[], intentNames: ReadonlySet<string>): boolean {
  return aliases.some((alias) => intentNames.has(normalizeToolName(alias)));
}
