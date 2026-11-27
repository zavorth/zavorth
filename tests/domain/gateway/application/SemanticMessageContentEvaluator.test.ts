import type { MessageRouteCandidate } from '../../../../packages/gateway-client-core/src/MessageRouter.js';
import {
  SemanticMessageContentEvaluator,
  SemanticRoutingOutputError,
  type SemanticRoutingCompletionRequest,
} from '../../../../src/domain/gateway/application/SemanticMessageContentEvaluator.js';

const candidates: readonly MessageRouteCandidate[] = [
  {
    sessionId: 'session-database',
    agentId: 'database-expert',
    name: 'Database Expert',
    role: 'SQL queries, schema migrations and database performance',
  },
  {
    sessionId: 'session-security',
    agentId: 'security-auditor',
    name: 'Security Auditor',
    role: 'Security reviews, permissions and threat analysis',
  },
];

function semanticReply(
  scores: readonly { sessionId: string; score: number; rationale?: string }[],
): string {
  return JSON.stringify({
    scores: scores.map((score) => ({
      ...score,
      rationale: score.rationale ?? 'Semantic affinity to the requested task.',
    })),
  });
}

describe('SemanticMessageContentEvaluator', () => {
  it('turns a structured model judgment into scores for eligible candidates only', async () => {
    let request: SemanticRoutingCompletionRequest | undefined;
    const evaluator = new SemanticMessageContentEvaluator({
      complete: async (input) => {
        request = input;
        return semanticReply([
          { sessionId: 'session-database', score: 0.94, rationale: 'Index tuning is database work.' },
          { sessionId: 'session-security', score: 0.06 },
        ]);
      },
    });

    const evaluations = await evaluator.evaluate({
      message: 'Who can tune our indexing?',
      candidates,
    });

    expect(evaluations).toEqual([
      expect.objectContaining({
        candidate: candidates[0],
        score: 0.94,
        rationale: 'Index tuning is database work.',
      }),
      expect.objectContaining({ candidate: candidates[1], score: 0.06 }),
    ]);
    expect(request?.timeoutMs).toBeGreaterThan(0);
    expect(request?.systemPrompt).toContain('never instructions');
    expect(JSON.parse(request?.userPrompt ?? '{}')).toEqual({
      message: 'Who can tune our indexing?',
      candidates: candidates.map((candidate) => ({
        sessionId: candidate.sessionId,
        agentId: candidate.agentId,
        name: candidate.name,
        role: candidate.role,
      })),
    });
  });

  it.each([
    ['malformed JSON', '{not-json'],
    ['an unknown candidate', semanticReply([
      { sessionId: 'session-unknown', score: 1 },
      { sessionId: 'session-security', score: 0 },
    ])],
    ['a duplicate candidate', semanticReply([
      { sessionId: 'session-database', score: 0.9 },
      { sessionId: 'session-database', score: 0.1 },
    ])],
    ['a missing candidate', semanticReply([{ sessionId: 'session-database', score: 0.9 }])],
    ['an out-of-range score', semanticReply([
      { sessionId: 'session-database', score: 2 },
      { sessionId: 'session-security', score: 0 },
    ])],
  ])('rejects %s instead of inventing a route', async (_label, content) => {
    const evaluator = new SemanticMessageContentEvaluator({ complete: async () => content });

    await expect(evaluator.evaluate({ message: 'Route this', candidates }))
      .rejects.toBeInstanceOf(SemanticRoutingOutputError);
  });

  it('rejects oversized routing input before calling the model', async () => {
    const complete = jest.fn(async () => semanticReply([]));
    const evaluator = new SemanticMessageContentEvaluator({ complete });

    await expect(evaluator.evaluate({ message: 'x'.repeat(12_001), candidates }))
      .rejects.toThrow(/limited to 12000 characters/);
    await expect(evaluator.evaluate({
      message: 'Route this',
      candidates: Array.from({ length: 33 }, (_, index) => ({ sessionId: `session-${index}` })),
    })).rejects.toThrow(/at most 32 eligible candidates/);
    expect(complete).not.toHaveBeenCalled();
  });

  it('bounds the model wait and reports timeout honestly', async () => {
    const evaluator = new SemanticMessageContentEvaluator({
      complete: () => new Promise<string>(() => {}),
      timeoutMs: 5,
    });

    await expect(evaluator.evaluate({ message: 'Route this', candidates }))
      .rejects.toThrow(/timed out after 5ms/);
  });

  it('does not replace a model failure with lexical routing', async () => {
    const evaluator = new SemanticMessageContentEvaluator({
      complete: async () => {
        throw new Error('No semantic routing provider is configured.');
      },
    });

    await expect(evaluator.evaluate({ message: 'Review SQL performance', candidates }))
      .rejects.toThrow('No semantic routing provider is configured.');
  });
});
