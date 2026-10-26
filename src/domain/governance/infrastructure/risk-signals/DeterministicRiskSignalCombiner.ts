import { globalAgentContextTaintTracker } from '../../../domain/security/sentinel/AgentContextTaintTracker.js';
import { AmortizedTrustLedger } from './AmortizedTrustLedger.js';
import { AmortizedTrustSignalProvider } from './AmortizedTrustSignalProvider.js';
import { DeclaredCapabilitySignalProvider } from './DeclaredCapabilitySignalProvider.js';
import { DelegationAttenuationSignalProvider } from './DelegationAttenuationSignalProvider.js';
import { DynamicProvenanceSignalProvider } from './DynamicProvenanceSignalProvider.js';
import {
  GitReversibilityProvider,
  ReversibilityProviderRegistry,
} from '../reversibility/ReversibilityProvider.js';
import {
  type IRiskSignalProvider,
  type RiskSignalInput,
  type RiskSignalVote,
} from './RiskSignalProvider.js';
import { RuntimeReversibilitySignalProvider } from './RuntimeReversibilitySignalProvider.js';

export type RiskSignalVerdict = {
  readonly decision: 'allow' | 'deny';
  readonly reasons: readonly string[];
  readonly votes: readonly RiskSignalVote[];
};

/**
 * Deterministic risk-signal combiner (Phase 3). Consumes an injected
 * collection of IRiskSignalProvider and nothing else: adding a future
 * signal is implementing one adapter and passing it in — the core never
 * changes (Open/Closed). Combination is pure arithmetic: any single deny
 * fails the call closed, otherwise the call passes with the collected
 * abstention reasons for telemetry. No LLM, no regexes, no word lists,
 * no language-dependent heuristics anywhere in this path.
 */
export class DeterministicRiskSignalCombiner {
  public constructor(
    private readonly providers: readonly IRiskSignalProvider[] = defaultRiskSignalProviders(),
  ) {}

  public combine(input: RiskSignalInput): RiskSignalVerdict {
    const votes = this.providers.map((provider) => provider.vote(input));
    const denials = votes.filter((vote) => vote.stance === 'deny');
    if (denials.length > 0) {
      return {
        decision: 'deny',
        reasons: denials.map((denial) => `[${denial.providerId}] ${denial.reason}`),
        votes,
      };
    }
    return {
      decision: 'allow',
      reasons: votes.map((vote) => `[${vote.providerId}] ${vote.reason}`),
      votes,
    };
  }
}

/** Default composition mirrors the existing service defaults (git-first reversibility, global taint tracker). */
export function defaultRiskSignalProviders(): IRiskSignalProvider[] {
  return [
    new DeclaredCapabilitySignalProvider(),
    new RuntimeReversibilitySignalProvider(
      new ReversibilityProviderRegistry([new GitReversibilityProvider()]),
    ),
    new DynamicProvenanceSignalProvider(globalAgentContextTaintTracker),
    new DelegationAttenuationSignalProvider(),
    new AmortizedTrustSignalProvider(new AmortizedTrustLedger()),
  ];
}
