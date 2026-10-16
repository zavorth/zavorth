import type { ApprovalPostureAgentLineage } from '../../posture/ApprovalPostureContract.js';

/**
 * Canonical contract for deterministic risk-signal providers (Phase 3).
 *
 * A provider inspects one axis of a tool call — declared capabilities,
 * runtime reversibility, data provenance, delegation attenuation or
 * amortized trust — using only measured facts (contracts, filesystem
 * state, taint state, lineage arithmetic, counters). Providers never use
 * LLM inference, word lists, regexes or language-dependent heuristics.
 *
 * Votes are deny-only additions: a `deny` vote fails the call closed, an
 * `abstain` vote leaves the legacy approval machinery in charge. Providers
 * never relax a decision — signals constrain, never permit.
 */
export type RiskSignalStance = 'deny' | 'abstain';

export interface RiskSignalVote {
  readonly providerId: string;
  readonly stance: RiskSignalStance;
  readonly reason: string;
  readonly details?: Record<string, unknown>;
}

export interface RiskSignalInput {
  readonly toolName: string;
  readonly capabilityTags: readonly string[];
  readonly workspaceRoot: string | null;
  readonly targetPaths: readonly string[];
  readonly sessionId: string | null;
  readonly lineage: ApprovalPostureAgentLineage | null;
  /** Active mandate capability tags; null when no mandate was resolved upstream. */
  readonly mandateTags: readonly string[] | null;
  /** True when an explicit per-call human approval (lease or envelope) exists. */
  readonly hasExplicitApproval: boolean;
}

export interface IRiskSignalProvider {
  readonly id: string;
  vote(input: RiskSignalInput): RiskSignalVote;
}

export function denyVote(providerId: string, reason: string, details?: Record<string, unknown>): RiskSignalVote {
  return { providerId, stance: 'deny', reason, ...(details ? { details } : {}) };
}

export function abstainVote(providerId: string, reason: string): RiskSignalVote {
  return { providerId, stance: 'abstain', reason };
}

export function normalizeCapabilityTag(value: unknown): string {
  return String(value || '').trim().toLowerCase();
}
