/**
 * The agent's egress boundary, composed for the boot.
 *
 * Composition only: the policy vocabulary lives in the config section, the
 * decision contract lives in the security domain, and this module is the single
 * place that connects them. Swapping the policy - a different default host list,
 * tenant scoping, a sandbox profile - is a change here, not a change to the
 * network path.
 */

import { buildSentinelConfig } from '../shared/config/sections/sentinelConfig.js';
import { getSentinelHarness } from '../domain/security/sentinel/SentinelHarnessComposition.js';
import { publishObservation } from '../domain/security/sentinel/SentinelObservationBus.js';
import { personaDomainPolicy } from '../domain/security/sentinel/PersonaDomainPolicy.js';
import {
  createSentinelObservationBus,
  type SentinelObservationBus,
} from '../domain/security/sentinel/SentinelObservationBus.js';
import {
  buildEgressBoundaryPolicy,
  type AgentEgressPolicy,
  type EgressEnforcementMode,
  type EgressEvidence,
  type EgressEvidenceSink,
} from '../domain/security/sentinel/EgressPolicy.js';

/**
 * Hosts the agent reaches when no identity is in scope: the model providers the
 * runtime is built to talk to. Anything else is refused, and the refusal is the
 * signal.
 */
const PROVIDER_HOSTS: readonly string[] = [
  'api.openai.com',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
  'api.groq.com',
  'api.deepseek.com',
  'openrouter.ai',
  'api.mistral.ai',
  'api.together.xyz',
  'api.x.ai',
  'api.minimax.chat',
  'api.cerebras.ai',
  'api.ai21.com',
  'api.inflection.ai',
  'api.novita.ai',
  'localhost',
  '127.0.0.1',
];

/**
 * The default policy: an identity is confined to the domains it declared; no
 * identity is confined to the provider hosts. A persona with no declared
 * domains reaches nothing, which is the fail-closed reading - a persona that
 * declares nothing asked for nothing.
 *
 * The matching is `personaDomainPolicy`, not a local reimplementation: the
 * persona proxy and the global gate must give one answer to one question.
 */
export function defaultAgentEgressPolicy(): AgentEgressPolicy {
  const personas = personaDomainPolicy();
  return {
    decide: (identity, target) => {
      if (identity) return personas.decide(identity, target);
      const allowed = PROVIDER_HOSTS.includes(target.host);
      return {
        allowed,
        reason: allowed ? 'known provider host' : `host is not a known provider: ${target.host}`,
      };
    },
  };
}

/** Whether the boundary refuses or only reports, from the sentinel config. */
export function resolveEgressEnforcementMode(): EgressEnforcementMode {
  return buildSentinelConfig().sentinelEgressEnforcement;
}

const EGRESS_DENIED = 'egress-denied';
const EGRESS_PERMITTED = 'egress-permitted';

/**
 * The production evidence sink.
 *
 * The gate publishes; it does not write the ledger. The ledger is a subscriber,
 * so there is exactly one path from a decision to its record, and a second
 * reader - correlation, an operator query, a future sink - is a subscription
 * rather than a change to the gate.
 *
 * Both outcomes are published. A policy that only records refusals cannot answer
 * "what did the agent reach at all?".
 */
export function sentinelEgressEvidenceSink(): EgressEvidenceSink {
  return {
    record: (evidence: EgressEvidence) => {
      publishObservation({
        category: 'security',
        kind: evidence.allowed ? EGRESS_PERMITTED : EGRESS_DENIED,
        summary: evidence.reason,
        detail: {
          host: evidence.host,
          method: evidence.method,
          path: evidence.path ?? null,
        },
        personaId: evidence.personaId,
        sessionId: evidence.sessionId,
        at: evidence.at,
      });
    },
  };
}

/** The policy the boot installs: refusing when enforcement is on, reporting otherwise. */
export function agentEgressBoundaryPolicy(): AgentEgressPolicy {
  return buildEgressBoundaryPolicy(defaultAgentEgressPolicy(), resolveEgressEnforcementMode());
}



