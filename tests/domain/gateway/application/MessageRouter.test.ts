import {
  MessageRouter,
  type MessageContentEvaluator,
  type MessageRouteCandidate,
} from '../../../../packages/gateway-client-core/src/MessageRouter.js';

const members: readonly MessageRouteCandidate[] = [
  {
    sessionId: 'session-database',
    agentId: 'database-expert',
    name: 'Database Expert',
    role: 'Database performance, SQL queries and schema migrations',
  },
  {
    sessionId: 'session-security',
    agentId: 'security-auditor',
    name: 'Security Auditor',
    role: 'Security review, permissions and threat analysis',
  },
];

function semanticEvaluator(
  scores: readonly [number, number] = [0, 0],
): MessageContentEvaluator {
  return {
    evaluate: async ({ candidates }) => candidates.map((candidate, index) => ({
      candidate,
      score: scores[index] ?? 0,
      matchedTerms: [],
      rationale: 'Model-provided semantic judgment.',
    })),
  };
}

describe('MessageRouter', () => {
  it('routes an auto message to the unique semantic candidate that clears policy', async () => {
    const router = new MessageRouter(semanticEvaluator([0.94, 0.06]));

    const decision = await router.route({
      roomId: 'room-1',
      policy: 'auto',
      message: 'Who can tune our indexing?',
      candidates: members,
      leaderSessionId: null,
    });

    expect(decision.recipientSessionIds).toEqual(['session-database']);
    expect(decision.strategy).toBe('content');
    expect(decision.reason).toContain('content=session-database');
    expect(decision.reason).toContain('Model-provided semantic judgment.');
    expect(decision.evaluations[0]?.rationale).toBe('Model-provided semantic judgment.');
  });

  it('keeps explicit mentions ahead of content evaluation', async () => {
    const evaluator: MessageContentEvaluator = {
      evaluate: async () => {
        throw new Error('The content evaluator must not run for an explicit mention.');
      },
    };
    const router = new MessageRouter(evaluator);

    const decision = await router.route({
      roomId: 'room-1',
      policy: 'auto',
      message: 'Ask @security-auditor to review this SQL migration',
      candidates: members,
      leaderSessionId: null,
    });

    expect(decision.recipientSessionIds).toEqual(['session-security']);
    expect(decision.strategy).toBe('mention');
  });

  it('does not disguise a small semantic margin as a confident decision', async () => {
    const router = new MessageRouter(semanticEvaluator([0.8, 0.75]));

    const decision = await router.route({
      roomId: 'room-1',
      policy: 'auto',
      message: 'Review this design',
      candidates: members,
      leaderSessionId: 'session-security',
    });

    expect(decision.recipientSessionIds).toEqual(['session-security']);
    expect(decision.strategy).toBe('leader');
    expect(decision.reason).toBe('policy=auto; fallback=leader');
  });

  it('does not turn a low-confidence semantic score into a content route', async () => {
    const router = new MessageRouter(semanticEvaluator([0.4, 0.1]));

    const decision = await router.route({
      roomId: 'room-1',
      policy: 'auto',
      message: 'Give me a general update',
      candidates: members,
      leaderSessionId: 'session-security',
    });

    expect(decision.recipientSessionIds).toEqual(['session-security']);
    expect(decision.strategy).toBe('leader');
  });

  it('supports replacing the semantic evaluator without changing the routing contract', async () => {
    const evaluator = semanticEvaluator([0.1, 0.9]);
    const router = new MessageRouter(evaluator);

    const decision = await router.route({
      roomId: 'room-1',
      policy: 'auto',
      message: 'A message with no lexical clue',
      candidates: members,
      leaderSessionId: null,
    });

    expect(decision.recipientSessionIds).toEqual(['session-security']);
    expect(decision.strategy).toBe('content');
    expect(decision.evaluations[1]?.rationale).toBe('Model-provided semantic judgment.');
  });

  it('fails instead of silently falling back when the evaluator is unavailable', async () => {
    const failingRouter = new MessageRouter({
      evaluate: async () => {
        throw new Error(' evaluator offline ');
      },
    });
    const input = {
      roomId: 'room-1',
      policy: 'auto' as const,
      message: 'Review SQL performance',
      candidates: members,
      leaderSessionId: 'session-database',
    };

    await expect(failingRouter.route(input)).rejects.toMatchObject({
      code: 'evaluation_failed',
    });
  });

  it('preserves explicit policies and rejects rooms that cannot produce recipients', async () => {
    const router = new MessageRouter(semanticEvaluator());

    await expect(router.route({
      roomId: 'room-1',
      policy: 'everyone',
      message: 'hello',
      candidates: members,
      leaderSessionId: null,
    })).resolves.toMatchObject({
      strategy: 'everyone',
      recipientSessionIds: ['session-database', 'session-security'],
    });
    await expect(router.route({
      roomId: 'room-empty',
      policy: 'auto',
      message: 'hello',
      candidates: [],
      leaderSessionId: null,
    })).rejects.toMatchObject({ code: 'no_recipients' });
  });
});
