import type { MessageContentEvaluator } from '../../../../packages/gateway-client-core/src/MessageRouter.js';
import {
  GatewayRoomRoutingService,
  type GatewayRoomGroup,
} from '../../../../src/domain/gateway/application/GatewayRoomRoutingService.js';

function semanticEvaluator(
  scores: readonly [number, number],
): MessageContentEvaluator {
  return {
    evaluate: async ({ candidates }) => candidates.map((candidate, index) => ({
      candidate,
      score: scores[index] ?? 0,
      matchedTerms: [],
      rationale: index === 0
        ? 'The request concerns database behavior.'
        : 'The request does not concern a security review.',
    })),
  };
}

describe('GatewayRoomRoutingService semantic auto routing', () => {
  const group: GatewayRoomGroup = {
    id: 'group-semantic',
    routing: 'auto',
    sessionIds: ['session-database', 'session-security'],
    leaderSessionId: null,
    members: [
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
    ],
  };

  it('uses host-owned member profiles and model scores to select the relevant agent', async () => {
    let receivedCandidates: readonly string[] = [];
    const evaluator = semanticEvaluator([0.94, 0.06]);
    const routing = new GatewayRoomRoutingService({
      evaluate: async (input) => {
        receivedCandidates = input.candidates.map((candidate) => candidate.role ?? '');
        return evaluator.evaluate(input);
      },
    });

    const decision = await routing.resolve(group, 'Who can tune our indexing?');

    expect(decision.recipientSessionIds).toEqual(['session-database']);
    expect(decision.strategy).toBe('content');
    expect(decision.reason).toContain('content=session-database');
    expect(receivedCandidates).toEqual(group.members?.map((member) => member.role));
  });

  it('retains the explicit leader fallback when semantic scores are inconclusive', async () => {
    const routing = new GatewayRoomRoutingService(semanticEvaluator([0, 0]));

    const decision = await routing.resolve(
      { ...group, leaderSessionId: 'session-security' },
      'Give me a general status update',
    );

    expect(decision.recipientSessionIds).toEqual(['session-security']);
    expect(decision.strategy).toBe('leader');
    expect(decision.reason).toBe('policy=auto; fallback=leader');
  });
});
