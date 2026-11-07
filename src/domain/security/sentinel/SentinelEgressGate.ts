/**
 * The agent's single network boundary.
 *
 * Every outbound request the agent makes goes through here, because the gate is
 * installed over the global `fetch` before any provider client is constructed -
 * and the OpenAI SDK takes its transport from the global `fetch` at
 * construction time. Providers that injected their own transport would bypass
 * it; none do, which is why this one boundary covers both the SDK and the ~189
 * direct `fetch` call sites.
 *
 * Why not the undici global dispatcher: `setGlobalDispatcher` from the
 * `node_modules/undici` package does not affect Node's built-in `fetch`. They
 * resolve different global symbols (`undici.globalDispatcher.1` vs `.2`), so a
 * dispatcher installed there is never consulted by the fetch the SDK uses. That
 * was verified, not assumed.
 *
 * The gate decides nothing about a request beyond policy. It carries the
 * identity, applies the policy, records both outcomes, and refuses what the
 * policy refuses with the reason attached - never a bare failure, because an
 * operator has to be able to see what was refused and why.
 */

import { getAgentIdentity } from './AgentIdentityContext.js';
import {
  toEgressEvidence,
  type AgentEgressPolicy,
  type EgressEvidence,
  type EgressEvidenceSink,
  type EgressTarget,
} from './EgressPolicy.js';

export class AgentEgressDeniedError extends Error {
  public readonly code = 'ERR_EGRESS_POLICY_VIOLATION';
  public readonly host: string;
  public readonly reason: string;

  constructor(host: string, reason: string, personaId: string | null) {
    super(
      `Egress to "${host}" refused by policy: ${reason}` +
        (personaId ? ` (persona: ${personaId})` : ' (no agent identity in scope)'),
    );
    this.name = 'AgentEgressDeniedError';
    this.host = host;
    this.reason = reason;
  }
}

type FetchInput = Parameters<typeof globalThis.fetch>[0];
type FetchInit = Parameters<typeof globalThis.fetch>[1];
type GatedFetch = typeof globalThis.fetch;

/** Extracts the fields the policy needs from a fetch call. */
export function toEgressTarget(input: FetchInput, init?: FetchInit | undefined): EgressTarget {
  const method = init?.method ?? (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET');
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input instanceof Request
          ? input.url
          : String(input);

  let host = '';
  let path: string | undefined;
  try {
    const parsed = new URL(rawUrl);
    host = parsed.hostname;
    path = `${parsed.pathname}${parsed.search}`;
  } catch {
    host = rawUrl;
  }

  return { host, method: String(method ?? 'GET').toUpperCase(), path };
}

/**
 * Wraps the global fetch with the gate.
 *
 * Idempotent: a second call without an uninstall is a no-op, so installing
 * twice cannot nest gates and charge the policy (and the evidence) twice.
 */
export function installAgentEgressGate(policy: AgentEgressPolicy, sink: EgressEvidenceSink): GatedFetch {
  const current = globalThis.fetch;
  if ((current as { __agentEgressGate?: boolean }).__agentEgressGate) {
    return current;
  }

  const previous: GatedFetch = current;
  const gated: GatedFetch = function gatedFetch(this: unknown, input: FetchInput, init?: FetchInit): Promise<Response> {
    const identity = getAgentIdentity();
    const target = toEgressTarget(input, init);
    const decision = policy.decide(identity, target);

    sink.record(toEgressEvidence(decision, target, identity));

    if (!decision.allowed) {
      return Promise.reject(new AgentEgressDeniedError(target.host, decision.reason, identity?.personaId ?? null));
    }

    return previous.call(this as typeof globalThis, input, init);
  } as GatedFetch;

  Object.defineProperty(gated, '__agentEgressGate', { value: true, enumerable: false });
  Object.defineProperty(gated, '__agentEgressPrevious', { value: previous, enumerable: false });

  globalThis.fetch = gated;
  return gated;
}

/** Restores the fetch the gate replaced. Safe to call when not installed. */
export function uninstallAgentEgressGate(): void {
  const current = globalThis.fetch as { __agentEgressPrevious?: GatedFetch };
  if (!current.__agentEgressPrevious) return;
  globalThis.fetch = current.__agentEgressPrevious;
}

/** Whether the boundary is currently installed on this process. */
export function isAgentEgressGateInstalled(): boolean {
  return Boolean((globalThis.fetch as { __agentEgressGate?: boolean }).__agentEgressGate);
}
