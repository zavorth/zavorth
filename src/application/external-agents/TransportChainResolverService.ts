/**
 * Resolves the ordered invocation chain for a registered external agent
 * profile. Entries without the resources their transport kind requires
 * (command for cli/acp, endpoint for http/mcp) are filtered out; the
 * remaining entries keep the richness order from the persisted chain.
 */

import type { TransportChainEntry } from '../../domain/ecosystem/domain/external-agents/TransportChain.js';
import { compareTransportKinds } from '../../domain/ecosystem/domain/external-agents/TransportChain.js';
import { TRANSPORT_RICHNESS, type TransportKind } from '../../domain/ecosystem/domain/external-agents/TransportKind.js';

export type ResolvableAgentProfile = {
  transports?: TransportChainEntry[] | null;
  adapter: TransportKind;
  command: string | null;
  args: string[];
  endpoint: string | null;
  promptMode: 'stdin' | 'arg' | 'json';
  acp?: { serverId?: string | null } | null;
};

function entryHasResources(entry: TransportChainEntry, profile: ResolvableAgentProfile): boolean {
  if (entry.kind === 'acp') {
    return Boolean(entry.command?.trim() || profile.acp?.serverId?.trim());
  }
  if (entry.kind === 'cli' || entry.kind === 'pty') {
    return Boolean(entry.command?.trim());
  }
  return Boolean(entry.endpoint?.trim());
}

export function resolveInvocationChain(profile: ResolvableAgentProfile): TransportChainEntry[] {
  const legacyFallback: TransportChainEntry = {
    kind: profile.adapter,
    command: profile.command,
    args: [...profile.args],
    endpoint: profile.endpoint,
    promptMode: profile.promptMode,
    lastProbe: { ok: false, status: 'unavailable', at: '', latencyMs: null, error: null },
  };

  const stored = Array.isArray(profile.transports) ? profile.transports : [];
  const candidates = stored.length > 0 ? stored : [legacyFallback];

  return candidates
    .filter((entry) => entryHasResources(entry, profile))
    .sort((a, b) => compareTransportKinds(a.kind, b.kind));
}

/** Richness lookup kept public for renderers that want to explain the order. */
export function transportRichness(kind: TransportKind): number {
  return TRANSPORT_RICHNESS[kind];
}

export class TransportChainResolverService {
  public static resolveInvocationChain = resolveInvocationChain;
  public resolve(profile: ResolvableAgentProfile): TransportChainEntry[] {
    return resolveInvocationChain(profile);
  }
}
