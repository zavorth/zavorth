import {
  buildReviewerFindingsInstruction,
  parseReviewerFindings,
} from '../../../../../src/domain/execution/infrastructure/review/CouncilReviewerFindingsExtractor.js';

describe('CouncilReviewerFindingsExtractor', () => {
  it('parses a conforming findings envelope and attributes it to the reviewer', () => {
    const result = parseReviewerFindings({
      reviewerId: 'council-security',
      output: 'Here is my verdict:\n{"findings":[{"title":"Missing auth guard","severity":"critical","confidence":92,"file":"src/auth.ts","line":42,"evidence":["src/auth.ts:42 calls refreshToken without a guard"],"recommendation":"Require the guard first."}]}',
    });

    expect(result.status).toBe('findings');
    if (result.status !== 'findings') return;
    expect(result.findings).toEqual([expect.objectContaining({
      title: 'Missing auth guard',
      severity: 'critical',
      confidence: 92,
      file: 'src/auth.ts',
      line: 42,
      sourceAgentId: 'council-security',
    })]);
  });

  it('accepts an explicit empty envelope with a reason', () => {
    const result = parseReviewerFindings({
      reviewerId: 'council-policy',
      output: '{"findings":[],"reason":"the change respects the repository instructions"}',
    });

    expect(result).toEqual({ status: 'no-findings', reason: 'the change respects the repository instructions' });
  });

  it('never invents a finding from prose', () => {
    const result = parseReviewerFindings({
      reviewerId: 'council-correctness',
      output: 'I reviewed the change and it looks correct to me.',
    });

    expect(result.status).toBe('unparseable');
    if (result.status !== 'unparseable') return;
    expect(result.reason).toContain('council-correctness');
  });

  it('rejects an envelope that does not conform to the contract', () => {
    const result = parseReviewerFindings({
      reviewerId: 'council-regression',
      output: '{"findings":[{"title":"x","severity":"blocker","confidence":400}]}',
    });

    expect(result.status).toBe('unparseable');
  });

  it('rejects a non-array findings field', () => {
    expect(parseReviewerFindings({ reviewerId: 'r', output: '{"findings":"none"}' }).status).toBe('unparseable');
  });

  it('builds a blind reviewer instruction that hides the author intent', () => {
    const instruction = buildReviewerFindingsInstruction({
      objective: 'review the auth change',
      roleLabel: 'Blind Robustness Reviewer',
      diffSummary: 'src/auth.ts adds a bearer check',
      files: ['src/auth.ts'],
      blind: true,
    });

    expect(instruction).toContain('ONE JSON object');
    expect(instruction).toContain('blind reviewer');
    expect(instruction).toContain('src/auth.ts');
  });
});
