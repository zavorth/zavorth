import { runCouncilFixLoop } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilFixDriver.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const criticalFinding = {
  title: 'Missing authorization guard',
  severity: 'critical' as const,
  confidence: 90,
  file: 'src/auth.ts',
  line: 42,
  evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
  recommendation: 'Require the guard before refreshToken runs.',
  sourceAgentId: 'council-security',
};

function request(rawFindings: unknown[] = [criticalFinding]) {
  return {
    objective: 'Review the auth hardening change',
    workspace: 'C:/repo',
    diffSummary: 'src/auth.ts adds a bearer check',
    files: [{ path: 'src/auth.ts', status: 'modified' as const, additions: 12, deletions: 1 }],
    instructions: ['All public endpoints require an authorization guard.'],
    rawFindings,
    reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
  };
}

describe('runCouncilFixLoop', () => {
  it('stops immediately when the council approves', async () => {
    const result = await runCouncilFixLoop({
      request: request([]),
      applier: () => [],
    });

    expect(result.rounds).toHaveLength(1);
    expect(result.final.verdict).toBe('approved');
    expect(result.appliedPatches).toBe(0);
    expect(result.summary).toContain('complete');
  });

  it('hands the fix brief to the applier and re-reviews after the patch', async () => {
    const seenBriefs: unknown[][] = [];
    const result = await runCouncilFixLoop({
      request: request(),
      approvalId: 'apr-1',
      applier: (brief) => {
        seenBriefs.push(brief);
        return brief.length > 0 ? [{ filePath: 'src/auth.ts', patch: 'guard' }] : [];
      },
      executePatches: () => Promise.resolve({ applied: 1, blocked: false }),
    });

    expect(seenBriefs[0]).toHaveLength(1);
    expect(seenBriefs[0][0]).toMatchObject({ reviewerId: 'security', file: 'src/auth.ts' });
    expect(result.rounds.length).toBeGreaterThanOrEqual(2);
    expect(result.appliedPatches).toBe(1);
    expect(result.summary).toContain('round');
  });

  it('never mutates without an approval id', async () => {
    const applier = jest.fn(() => [{ filePath: 'src/auth.ts', patch: 'guard' }]);
    const result = await runCouncilFixLoop({
      request: request(),
      approvalId: null,
      applier,
    });

    expect(applier).not.toHaveBeenCalled();
    expect(result.appliedPatches).toBe(0);
    expect(result.final.fix.action).toBe('stop');
    expect(result.summary).toContain('no operator approval');
  });

  it('stops when patch execution is blocked by policy', async () => {
    const result = await runCouncilFixLoop({
      request: request(),
      approvalId: 'apr-1',
      applier: () => [{ filePath: 'src/auth.ts', patch: 'guard' }],
      executePatches: () => Promise.resolve({ applied: 0, blocked: true }),
    });

    expect(result.blockedByPolicy).toBe(true);
    expect(result.summary).toContain('blocked by policy');
  });

  it('stops when the applier produces no patches', async () => {
    const result = await runCouncilFixLoop({
      request: request(),
      approvalId: 'apr-1',
      applier: () => [],
    });

    expect(result.rounds).toHaveLength(1);
    expect(result.summary).toContain('no patches were produced');
  });

  it('stops when severity does not decline instead of burning rounds', async () => {
    const result = await runCouncilFixLoop({
      request: request(),
      approvalId: 'apr-1',
      maxRounds: 5,
      applier: () => [{ filePath: 'src/auth.ts', patch: 'guard' }],
    });

    expect(result.rounds.length).toBeLessThanOrEqual(2);
    expect(result.final.fix.action).toBe('stop');
    expect(result.final.fix.reason).toContain('missed the cause');
  });
});
