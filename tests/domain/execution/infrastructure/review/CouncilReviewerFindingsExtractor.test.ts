import {
  buildReviewerFindingsInstruction,
  normalizeReviewerConfidence,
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

  it('scales a 0-1 confidence fraction onto the governed 0-100 scale', () => {
    // Measured against a real NVIDIA reviewer: 0.8 for a finding it was
    // certain of. Unscaled, the verifier discards it as below threshold.
    const result = parseReviewerFindings({
      reviewerId: 'council-security',
      output: '{"findings":[{"title":"Missing ownership check","severity":"high","confidence":0.8}]}',
    });

    expect(result.status).toBe('findings');
    if (result.status !== 'findings') return;
    expect(result.findings[0]?.confidence).toBe(80);
  });

  it('normalizes reviewer confidence at the scale boundary', () => {
    expect(normalizeReviewerConfidence(0)).toBe(0);
    expect(normalizeReviewerConfidence(0.35)).toBe(35);
    expect(normalizeReviewerConfidence(1)).toBe(100);
    expect(normalizeReviewerConfidence(50)).toBe(50);
    expect(normalizeReviewerConfidence(100)).toBe(100);
    expect(normalizeReviewerConfidence(150)).toBe(100);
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
