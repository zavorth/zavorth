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
import {
  observingPolicy,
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
 */
export function defaultAgentEgressPolicy(): AgentEgressPolicy {
  return {
    decide: (identity, target) => {
      const declared = identity?.allowedDomains ?? null;
      if (identity) {
        const allowed = declared?.includes(target.host) ?? false;
        return {
          allowed,
          reason: allowed ? 'host declared by the persona' : `persona did not declare ${target.host}`,
        };
      }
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

/** The production evidence sink: the sentinel's own violation ledger. */
export function sentinelEgressEvidenceSink(): EgressEvidenceSink {
  return {
    record: (evidence: EgressEvidence) => {
      const harness = getSentinelHarness();
      if (!evidence.allowed) {
        harness.recordViolation({
          reason: `egress refused: ${evidence.host} (${evidence.reason})`,
          details: {
            host: evidence.host,
            method: evidence.method,
            path: evidence.path,
            personaId: evidence.personaId,
            sessionId: evidence.sessionId,
          },
        });
        return;
      }
      logger.info('[EgressGate] request permitted', {
        host: evidence.host,
        method: evidence.method,
        personaId: evidence.personaId,
        reason: evidence.reason,
      });
    },
  };
}

/** The policy the boot installs: refusing when enforcement is on, reporting otherwise. */
export function agentEgressBoundaryPolicy(): AgentEgressPolicy {
  return observingPolicy(defaultAgentEgressPolicy(), resolveEgressEnforcementMode());
}

import { logger } from '../logger.js';
