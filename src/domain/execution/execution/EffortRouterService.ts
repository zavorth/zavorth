import { decideRiskPolicy, type RiskPolicyCategoryId, type RiskPolicyPostureSource } from '../../domain/security/RiskPolicyEngine.js';

export const EFFORT_ROUTER_VERSION = 'effort-router/v1' as const;

export type EffortRouteKind = 'api' | 'script' | 'browser' | 'desktop' | 'manual' | 'none';

export type EffortRouteCandidate = {
  id: string;
  kind: EffortRouteKind;
  label: string;
  available: boolean;
  confidence: number;
  estimatedLatencyMs: number;
  estimatedCost: number;
  mutation: boolean;
  riskCategory?: RiskPolicyCategoryId | null;
  capabilityIds?: string[];
  reason?: string;
};

export type EffortRouteDecision = {
  version: typeof EFFORT_ROUTER_VERSION;
  selected: EffortRouteCandidate | null;
  candidates: Array<EffortRouteCandidate & { eligible: boolean; score: number; blockedReason?: string }>;
  policy: {
    posture: string | null;
    action: string | null;
    approvalRequired: boolean;
    blocked: boolean;
  };
  explanation: string;
  receipt: {
    id: string;
    createdAt: string;
    routeId: string | null;
    routeKind: EffortRouteKind;
    scoredBy: 'capability-confidence-cost-policy';
  };
};

export type EffortRouterInput = {
  candidates: EffortRouteCandidate[];
  preferredKind?: EffortRouteKind | null;
  riskCategory?: RiskPolicyCategoryId | null;
  postureSource?: RiskPolicyPostureSource;
  mutationRequested?: boolean;
};

const KIND_BIAS: Record<EffortRouteKind, number> = {
  api: 100,
  script: 90,
  browser: 60,
  desktop: 30,
  manual: 10,
  none: 0,
};

function score(candidate: EffortRouteCandidate): number {
  const confidence = Math.max(0, Math.min(1, candidate.confidence));
  const latencyPenalty = Math.min(50, Math.max(0, candidate.estimatedLatencyMs) / 1000);
  const costPenalty = Math.min(30, Math.max(0, candidate.estimatedCost) * 10);
  const mutationPenalty = candidate.mutation ? 5 : 0;
  return KIND_BIAS[candidate.kind] + confidence * 50 - latencyPenalty - costPenalty - mutationPenalty;
}

/**
 * Choose the lowest-effort available route without guessing capabilities.
 * API/script win over browser, browser wins over desktop perception. Explicit
 * operator preference wins only among available and policy-eligible options.
 */
export function routeEffort(input: EffortRouterInput): EffortRouteDecision {
  const candidates = input.candidates || [];
  const category = input.riskCategory || null;
  const policy = category
    ? decideRiskPolicy({
        category,
        domain: input.preferredKind === 'browser' ? 'browser' : 'desktop',
        matchedRisks: [category],
        reason: 'Effort route evaluated through the unified risk policy.',
        mutationRequested: input.mutationRequested === true,
        postureSource: input.postureSource,
      })
    : null;

  const scored = candidates.map((candidate) => {
    const blocked = !candidate.available || policy?.action === 'deny';
    const preferredPenalty = input.preferredKind
      ? candidate.kind === input.preferredKind ? 1000 : 0
      : 0;
    return {
      ...candidate,
      eligible: !blocked,
      score: blocked ? Number.NEGATIVE_INFINITY : score(candidate) + preferredPenalty,
      blockedReason: !candidate.available
        ? 'Capability is unavailable.'
        : policy?.action === 'deny'
          ? policy.reason
          : undefined,
    };
  });

  const eligible = scored
    .filter((candidate) => candidate.eligible)
    .sort((a, b) => b.score - a.score || a.estimatedLatencyMs - b.estimatedLatencyMs);
  const selected = eligible[0] || null;
  const explanation = selected
    ? `Selected ${selected.kind} route ${selected.id}: confidence=${selected.confidence.toFixed(2)}, latency≈${selected.estimatedLatencyMs}ms, cost=${selected.estimatedCost}.`
    : 'No eligible route is available for this request.';

  return {
    version: EFFORT_ROUTER_VERSION,
    selected,
    candidates: scored,
    policy: {
      posture: policy?.posture || null,
      action: policy?.action || null,
      approvalRequired: policy?.action === 'require_owner_approval',
      blocked: policy?.action === 'deny',
    },
    explanation,
    receipt: {
      id: `effort-route-${Date.now()}`,
      createdAt: new Date().toISOString(),
      routeId: selected?.id || null,
      routeKind: selected?.kind || 'none',
      scoredBy: 'capability-confidence-cost-policy',
    },
  };
}
