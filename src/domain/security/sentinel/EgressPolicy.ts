/**
 * Egress policy: the contract the network boundary enforces.
 *
 * The gate is the mechanism; this is the decision. Keeping them apart is what
 * lets a different policy - tenant scoping, sandbox profiles, an operator
 * override - replace this one without the network path changing.
 *
 * Both outcomes are evidence. A refusal is the highest-signal security
 * telemetry the system produces, and a policy that only records refusals
 * cannot answer "what did the agent reach at all?".
 */

import type { AgentIdentity } from './AgentIdentityContext.js';

export interface EgressTarget {
  readonly host: string;
  readonly method: string;
  readonly path?: string;
}

export interface EgressDecision {
  readonly allowed: boolean;
  /** Why, in a form an operator can act on. */
  readonly reason: string;
}

export interface EgressEvidence {
  readonly allowed: boolean;
  readonly reason: string;
  readonly host: string;
  readonly method: string;
  readonly path?: string;
  readonly personaId: string | null;
  readonly sessionId: string | null;
  readonly at: number;
}

/** Where decisions go. The sentinel harness is the production sink. */
export interface EgressEvidenceSink {
  record(evidence: EgressEvidence): void;
}

export interface AgentEgressPolicy {
  decide(identity: AgentIdentity | null, target: EgressTarget): EgressDecision;
}

/** Applies a policy to a target with the currently executing identity. */
export function decideEgress(
  policy: AgentEgressPolicy,
  identity: AgentIdentity | null,
  target: EgressTarget,
): EgressDecision {
  return policy.decide(identity, target);
}

/** How the boundary treats a refusal. */
export type EgressEnforcementMode = 'observe' | 'enforce';

/**
 * Wraps a policy so refusals are recorded but not enforced.
 *
 * This is the safe way to ship the boundary: the operator learns what the agent
 * reaches and what a policy would have refused, before that policy can take the
 * runtime down. Turning enforcement on is then a decision made with data, not
 * a guess made at install time.
 */
export function observingPolicy(inner: AgentEgressPolicy, mode: EgressEnforcementMode = 'observe'): AgentEgressPolicy {
  return {
    decide: (identity, target) => {
      const decision = inner.decide(identity, target);
      if (mode === 'enforce' || decision.allowed) return decision;
      return { allowed: true, reason: `would refuse: ${decision.reason}` };
    },
  };
}

/** Builds the evidence record for a decision that was made. */
export function toEgressEvidence(
  decision: EgressDecision,
  target: EgressTarget,
  identity: AgentIdentity | null,
  now: number = Date.now(),
): EgressEvidence {
  return {
    allowed: decision.allowed,
    reason: decision.reason,
    host: target.host,
    method: target.method,
    path: target.path,
    personaId: identity?.personaId ?? null,
    sessionId: identity?.sessionId ?? null,
    at: now,
  };
}
