import { buildReviewCouncilZavorthControlSnapshot } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilZavorthControlPresenter.js';
import { ReviewCouncilService } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilService.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';
import type { GovernedReviewFinding } from '../../../../../src/domain/execution/infrastructure/review/GovernedReviewTypes.js';
import type { ReviewCouncilResult } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilTypes.js';

const councilCatalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', name: 'Alpha Reasoner', reasoning: true }] },
  ],
};

function runCouncil(rawFindings: Array<Partial<GovernedReviewFinding>>): ReviewCouncilResult {
  const service = new ReviewCouncilService();
  return service.run({
    objective: 'council review of the auth change',
    workspace: process.cwd(),
    targetRef: 'provided',
    reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
    councilCatalog,
    rawFindings,
  });
}

describe('buildReviewCouncilZavorthControlSnapshot', () => {
  it('projects verdict, roster, findings, and dismissals for the widget path', () => {
    const snapshot = buildReviewCouncilZavorthControlSnapshot(runCouncil([
      {
        title: 'Missing authorization guard',
        severity: 'critical',
        confidence: 90,
        file: 'src/auth.ts',
        line: 42,
        evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
        recommendation: 'Require the guard before refreshToken runs.',
        sourceAgentId: 'council-security',
      },
      {
        title: 'Speculative cache miss',
        severity: 'info',
        confidence: 10,
        sourceAgentId: 'council-correctness',
      },
      {
        title: 'Speculative retry storm',
        severity: 'info',
        confidence: 10,
        sourceAgentId: 'council-migrations',
      },
    ]));

    expect(snapshot.verdict).toBe('revise');
    expect(snapshot.headline).toBe('Council requests revisions: 1 critical or high group(s)');
    expect(snapshot.counters).toMatchObject({
      reviewers: 5,
      blindReviewers: 1,
      groups: 1,
      challenges: 0,
      dismissed: 2,
    });
    expect(snapshot.reviewers).toHaveLength(5);
    expect(snapshot.reviewers.find((reviewer) => reviewer.blind)).toMatchObject({ reviewerId: 'robustness' });
    expect(snapshot.reviewers.every((reviewer) => reviewer.model === 'alpha/alpha-reasoner')).toBe(true);
    expect(snapshot.groups[0]).toMatchObject({
      severity: 'critical',
      location: 'src/auth.ts:42',
      reviewerIds: ['security'],
      agreementCount: 1,
    });
    expect(snapshot.groups[0].evidence).toEqual(['src/auth.ts:42 calls refreshToken without a guard']);
    expect(snapshot.dismissed.find((finding) => finding.title === 'Speculative cache miss')).toMatchObject({
      reviewerId: 'correctness',
    });
    expect(snapshot.dismissed.find((finding) => finding.title === 'Speculative cache miss')?.reason)
      .toContain('below-human-review-threshold');
    expect(snapshot.dismissed.find((finding) => finding.title === 'Speculative retry storm')).toMatchObject({
      reviewerId: 'unattributed',
    });
    expect(snapshot.notes.some((note) => note.startsWith('fix: '))).toBe(true);
  });

  it('headlines an approved council', () => {
    const snapshot = buildReviewCouncilZavorthControlSnapshot(runCouncil([
      {
        title: 'Speculative cache miss',
        severity: 'info',
        confidence: 10,
        sourceAgentId: 'council-correctness',
      },
    ]));

    expect(snapshot.verdict).toBe('approved');
    expect(snapshot.headline).toBe('Council approved the change');
    expect(snapshot.groups).toEqual([]);
  });
});
