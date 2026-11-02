import type { ReviewCouncilResult } from './ReviewCouncilTypes.js';

export type ReviewCouncilZavorthControlSnapshot = {
  source: 'ReviewCouncilZavorthControlPresenter';
  route: '/control/reviews';
  reviewId: string;
  verdict: ReviewCouncilResult['verdict'];
  round: number;
  fixAction: ReviewCouncilResult['fix']['action'];
  fixReason: string;
  headline: string;
  summary: string;
  counters: {
    reviewers: number;
    blindReviewers: number;
    groups: number;
    challenges: number;
    dismissed: number;
    blockingGroups: number;
    degraded: number;
  };
  reviewers: Array<{
    id: string;
    reviewerId: string;
    label: string;
    blind: boolean;
    model: string;
    resolution: string;
    reducedIndependence: boolean;
  }>;
  groups: Array<{
    id: string;
    title: string;
    severity: string;
    confidence: number;
    location: string;
    evidence: string[];
    reviewerIds: string[];
    agreementCount: number;
  }>;
  challenges: Array<{
    findingId: string;
    reviewerId: string;
    reason: string;
    counterEvidence: string;
  }>;
  dismissed: Array<{
    findingId: string;
    title: string;
    reviewerId: string;
    reason: string;
  }>;
  notes: string[];
};

/** Projects a council result into the control-panel shape used by /control/reviews. */
export function buildReviewCouncilZavorthControlSnapshot(
  result: ReviewCouncilResult,
): ReviewCouncilZavorthControlSnapshot {
  const blockingGroups = result.reconciliation.groups.filter(
    (group) => group.severity === 'critical' || group.severity === 'high',
  ).length;
  const headline = result.verdict === 'not-reviewed'
    ? 'No reviewer ran: the council did not review the change'
    : result.verdict === 'approved'
      ? 'Council approved the change'
      : `Council requests revisions: ${blockingGroups} critical or high group(s)`;

  return {
    source: 'ReviewCouncilZavorthControlPresenter',
    route: '/control/reviews',
    reviewId: result.reviewId,
    verdict: result.verdict,
    round: result.round,
    fixAction: result.fix.action,
    fixReason: result.fix.reason,
    headline,
    summary: result.summary,
    counters: {
      reviewers: result.plan.reviewers.length,
      blindReviewers: result.plan.blindReviewerIds.length,
      groups: result.reconciliation.groups.length,
      challenges: result.reconciliation.challenges.length,
      dismissed: result.reconciliation.dismissed.length,
      blockingGroups,
      degraded: result.plan.degraded ? 1 : 0,
    },
    reviewers: result.plan.reviewers.map((reviewer) => ({
      id: reviewer.role.id,
      reviewerId: reviewer.reviewerId,
      label: reviewer.role.label,
      blind: !reviewer.receivesIntentBriefing,
      model: reviewer.model.modelId
        ? `${reviewer.model.providerId}/${reviewer.model.modelId}`
        : 'unresolved',
      resolution: reviewer.model.resolution,
      reducedIndependence: reviewer.model.reducedIndependence,
    })),
    groups: result.reconciliation.groups.map((group) => ({
      id: group.id,
      title: group.title,
      severity: group.severity,
      confidence: group.confidence,
      location: group.file ? `${group.file}:${group.line ?? 'any'}` : 'no location',
      evidence: [...new Set(group.findings.flatMap((finding) => finding.evidence))],
      reviewerIds: group.reviewerIds,
      agreementCount: group.agreementCount,
    })),
    challenges: result.reconciliation.challenges.map((challenge) => ({
      findingId: challenge.findingId,
      reviewerId: challenge.reviewerId,
      reason: challenge.reason,
      counterEvidence: challenge.counterEvidence,
    })),
    dismissed: result.reconciliation.dismissed.map((finding) => ({
      findingId: finding.findingId,
      title: finding.title,
      reviewerId: finding.reviewerId ?? 'unattributed',
      reason: finding.reason,
    })),
    notes: [
      ...result.plan.reducedIndependenceNotes,
      `fix: ${result.fix.action} — ${result.fix.reason}`,
    ],
  };
}
