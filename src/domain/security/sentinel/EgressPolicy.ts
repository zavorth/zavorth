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
import { graduatedEgressResponse, toEgressEnforcementLevel, type EgressEnforcementLevel } from './SentinelEgressGraduation.js';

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
 * The graduated response, applied per identity.
 *
 * A refusal is recorded, repeated after a threshold, and blocked only after a
 * larger one. A request is never blocked on its first refusal, whatever the
 * level, so a misconfiguration cannot take the runtime down on its first
 * attempt - which is the difference between a boundary and a brick.
 *
 * The counting is per host and identity because that is the only unit that can
 * be held accountable: a persona that exceeds its declared domains repeatedly
 * is a different fact from one host nothing declared.
 */
/**
 * Graduated response, applied per identity and persisting across requests.
 *
 * The counters are module-level, not a parameter default: a `Map` created per
 * policy would reset on the first request, so every refusal would look like a
 * first refusal and the gate would never escalate - the exact failure this
 * design exists to prevent, reintroduced by a default argument.
 */
let refusalCounters = new Map<string, number>();

/** Drops the accumulated refusals. Intended for unit suites and operator resets. */
export function resetEgressRefusalCounters(): void {
  refusalCounters = new Map();
}

function graduatedGate(
  inner: AgentEgressPolicy,
  level: EgressEnforcementLevel,
): AgentEgressPolicy {
  return {
    decide: (identity, target) => {
      const decision = inner.decide(identity, target);
      if (decision.allowed) return decision;

      const key = `${target.host}::${identity?.personaId ?? ''}`;
      const response = graduatedEgressResponse({
        decision,
        level,
        recentRefusals: refusalCounters.get(key) ?? 0,
      });
      refusalCounters.set(key, response.nextRefusals);

      if (response.action === 'block') return { allowed: false, reason: response.explanation };
      return { allowed: true, reason: response.explanation };
    },
  };
}

/**
 * Builds the boundary policy the boot installs.
 *
 * Observing records what would be refused without acting; enforcing escalates.
 * Both use the same graduated path, so what an operator sees while observing is
 * exactly what enforcement will do - only louder.
 */
export function buildEgressBoundaryPolicy(
  inner: AgentEgressPolicy,
  mode: EgressEnforcementMode = 'observe',
): AgentEgressPolicy {
  return graduatedGate(inner, toEgressEnforcementLevel(mode));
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
