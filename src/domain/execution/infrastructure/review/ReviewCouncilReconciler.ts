import type {
  GovernedReviewSeverity,
  GovernedReviewVerifiedFinding,
} from './GovernedReviewTypes.js';
import type {
  ReviewCouncilChallenge,
  ReviewCouncilDismissedFinding,
  ReviewCouncilFindingGroup,
  ReviewCouncilReconciliation,
} from './ReviewCouncilTypes.js';

const SEVERITY_RANK: Record<GovernedReviewSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
  info: 0,
};

const AGREEMENT_CONFIDENCE_BOOST = 8;
const MAX_AGREEMENT_CONFIDENCE_BOOST = 16;

function groupKey(finding: GovernedReviewVerifiedFinding): string {
  if (finding.file) {
    return `location:${finding.file}:${finding.line ?? 'any'}`;
  }
  return `title:${finding.title.trim().toLowerCase()}`;
}

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

function majoritySeverity(severities: GovernedReviewSeverity[]): GovernedReviewSeverity {
  const counts = new Map<GovernedReviewSeverity, number>();
  for (const severity of severities) {
    counts.set(severity, (counts.get(severity) ?? 0) + 1);
  }
  let winner: GovernedReviewSeverity = 'info';
  let winnerCount = 0;
  for (const [severity, count] of counts) {
    if (count > winnerCount || (count === winnerCount && SEVERITY_RANK[severity] > SEVERITY_RANK[winner])) {
      winner = severity;
      winnerCount = count;
    }
  }
  return winner;
}

/**
 * Reconciles verified council findings into one verdict-ready report.
 *
 * Independent reviewers flagging the same location merge into one group with
 * raised confidence. A reviewer that disagrees with the group majority, or a
 * finding the verifier could not confirm, produces a refutation challenge
 * instead of a silent acceptance or dismissal. Findings discarded by
 * verification stay in the report with their reason. Reviewer ids are data, so
 * the registry decides how many reviewers exist.
 */
export function reconcileCouncilFindings(input: {
  findings: GovernedReviewVerifiedFinding[];
  reviewerIdByRoleId: Record<string, string>;
  maxDebateRounds?: number;
}): ReviewCouncilReconciliation {
  const maxDebateRounds = input.maxDebateRounds ?? 1;
  const dismissed: ReviewCouncilDismissedFinding[] = [];
  const considered = input.findings.filter((finding) => {
    if (finding.verification.status === 'discarded') {
      dismissed.push({
        findingId: finding.id,
        title: finding.title,
        reviewerId: input.reviewerIdByRoleId[finding.sourceAgentId] ?? null,
        reason: finding.verification.reasons.join('; ') || 'verification discarded the finding',
      });
      return false;
    }
    return true;
  });

  const grouped = new Map<string, GovernedReviewVerifiedFinding[]>();
  for (const finding of considered) {
    const key = groupKey(finding);
    grouped.set(key, [...(grouped.get(key) ?? []), finding]);
  }

  const groups: ReviewCouncilFindingGroup[] = [];
  const challenges: ReviewCouncilChallenge[] = [];

  for (const members of grouped.values()) {
    const reviewerIds = [...new Set(members
      .map((finding) => input.reviewerIdByRoleId[finding.sourceAgentId] ?? finding.sourceAgentId))];
    const agreementCount = reviewerIds.length;
    const severity = members.reduce<GovernedReviewSeverity>(
      (worst, finding) => (SEVERITY_RANK[finding.severity] > SEVERITY_RANK[worst] ? finding.severity : worst),
      'info',
    );
    const baseConfidence = Math.max(...members.map((finding) => finding.verification.adjustedConfidence));
    const boost = Math.min(MAX_AGREEMENT_CONFIDENCE_BOOST, (agreementCount - 1) * AGREEMENT_CONFIDENCE_BOOST);

    groups.push({
      id: `council-group:${groupKey(members[0])}`,
      file: members[0].file ?? null,
      line: members[0].line ?? null,
      title: members[0].title,
      severity,
      // Confidence is a 0-100 scale everywhere in the pipeline; the
      // agreement boost must not push a group past the top of the scale.
      confidence: Math.min(100, baseConfidence + boost),
      reviewerIds,
      agreementCount,
      findings: members,
    });

    const groupSeverity = majoritySeverity(members.map((finding) => finding.severity));
    for (const finding of members) {
      const reviewerId = input.reviewerIdByRoleId[finding.sourceAgentId] ?? finding.sourceAgentId;
      if (finding.verification.status === 'needs-human-review') {
        challenges.push({
          findingId: finding.id,
          challengedRoleId: finding.sourceAgentId,
          reviewerId,
          reason: 'verifier-doubt',
          counterEvidence: finding.verification.reasons.join('; ') || 'verification could not confirm the claim',
          challenge: `Verification could not confirm this finding against the real code. Defend with code evidence or retract: ${finding.title}`,
        });
        continue;
      }
      if (agreementCount > 1 && finding.severity !== groupSeverity) {
        challenges.push({
          findingId: finding.id,
          challengedRoleId: finding.sourceAgentId,
          reviewerId,
          reason: 'cross-reviewer-conflict',
          counterEvidence: `Other reviewers on ${finding.file ?? 'this change'} rate this ${groupSeverity}; this reviewer rated it ${finding.severity}`,
          challenge: `Independent reviewers disagree on this location (${groupSeverity} versus ${finding.severity}). Defend your severity with evidence or align: ${finding.title}`,
        });
      }
    }
  }

  groups.sort((left, right) => SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity]
    || right.confidence - left.confidence
    || normalizeTitle(left.title).localeCompare(normalizeTitle(right.title)));

  const survivingSeverities = groups.map((group) => group.severity);
  const blocking = groups.filter((group) => group.severity === 'critical' || group.severity === 'high').length;
  const verdict: ReviewCouncilReconciliation['verdict'] = blocking > 0 ? 'revise' : 'approved';

  const summary = [
    `Council reconciled ${groups.length} finding group(s) from ${considered.length} verified finding(s)`,
    `${challenges.length} refutation challenge(s) queued`,
    `${dismissed.length} dismissed with reason`,
    blocking > 0 ? `${blocking} critical or high group(s) survive` : 'no critical or high groups survive',
    `verdict: ${verdict}`,
    `debate rounds allowed per challenge: ${maxDebateRounds}`,
  ].join('; ');

  return {
    groups,
    challenges,
    dismissed,
    survivingSeverities,
    verdict,
    maxDebateRounds,
    summary,
  };
}
