import {
  GatewayRoomRoutingError,
  GatewayRoomRoutingService,
  type GatewayRoomGroup,
} from '../../../../src/domain/gateway/application/GatewayRoomRoutingService.js';

describe('GatewayRoomRoutingService', () => {
  const routing = new GatewayRoomRoutingService({
    evaluate: async ({ candidates }) => candidates.map((candidate) => ({
      candidate,
      score: 0,
      matchedTerms: [],
      rationale: 'No candidate is semantically relevant.',
    })),
  });

  const group = (overrides: Partial<GatewayRoomGroup> = {}): GatewayRoomGroup => ({
    id: 'group-1',
    routing: 'everyone',
    sessionIds: ['session-a', 'session-b'],
    leaderSessionId: null,
    ...overrides,
  });

  it('routes to every member under the everyone policy', async () => {
    const decision = await routing.resolve(group({ routing: 'everyone' }), 'hello room');

    expect(decision.policy).toBe('everyone');
    expect(decision.recipientSessionIds).toEqual(['session-a', 'session-b']);
    expect(decision.reason).toBe('policy=everyone');
    expect(decision.explain).toBe('All members of the room answer.');
    expect(decision.source).toBe('rule');
  });

  it('routes only to the leader under the lead policy', async () => {
    const decision = await routing.resolve(
      group({ routing: 'lead', leaderSessionId: 'session-b' }),
      'hello room',
    );

    expect(decision.policy).toBe('lead');
    expect(decision.recipientSessionIds).toEqual(['session-b']);
    expect(decision.leaderSessionId).toBe('session-b');
    expect(decision.explain).toBe('Only the leader of the room answers.');
    expect(decision.source).toBe('rule');
  });

  it('fails honestly when the lead policy has no leader', async () => {
    await expect(routing.resolve(group({ routing: 'lead' }), 'hello room')).rejects.toThrow(
      GatewayRoomRoutingError,
    );
    await expect(routing.resolve(group({ routing: 'lead' }), 'hello room')).rejects.toThrow(
      /has no leader session/,
    );
  });

  it('routes to the mentioned member under the auto policy', async () => {
    const decision = await routing.resolve(
      group({ routing: 'auto' }),
      'ping @session-b about the deploy',
    );

    expect(decision.policy).toBe('auto');
    expect(decision.recipientSessionIds).toEqual(['session-b']);
    expect(decision.mentionedSessionIds).toEqual(['session-b']);
    expect(decision.reason).toContain('mention=session-b');
    expect(decision.source).toBe('rule');
  });

  it('routes to every mentioned member under the auto policy', async () => {
    const decision = await routing.resolve(
      group({ routing: 'auto' }),
      '@session-a and @session-b, compare notes',
    );

    expect(decision.recipientSessionIds).toEqual(['session-a', 'session-b']);
    expect(decision.source).toBe('rule');
  });

  it('falls back to the leader under the auto policy when nobody is mentioned', async () => {
    const decision = await routing.resolve(
      group({ routing: 'auto', leaderSessionId: 'session-a' }),
      'who owns the release?',
    );

    expect(decision.recipientSessionIds).toEqual(['session-a']);
    expect(decision.reason).toBe('policy=auto; fallback=leader');
    expect(decision.explain).toBe('No one was mentioned. The leader answers.');
    expect(decision.source).toBe('rule');
  });

  it('falls back to every member under the auto policy without mention nor leader', async () => {
    const decision = await routing.resolve(group({ routing: 'auto' }), 'general question');

    expect(decision.recipientSessionIds).toEqual(['session-a', 'session-b']);
    expect(decision.reason).toBe('policy=auto; fallback=everyone');
    expect(decision.explain).toBe(
      'No one was mentioned and there is no leader. Everyone answers.',
    );
    expect(decision.source).toBe('rule');
  });

  it('ignores mentions that do not match a member exactly', async () => {
    const decision = await routing.resolve(
      group({ routing: 'auto', sessionIds: ['session-a'] }),
      '@session-alpha is not a member',
    );

    expect(decision.mentionedSessionIds).toEqual([]);
    expect(decision.reason).toBe('policy=auto; fallback=everyone');
    expect(decision.source).toBe('rule');
  });

  it('ignores mentions of sessions that are not members', async () => {
    const decision = await routing.resolve(
      group({ routing: 'auto' }),
      'ask @session-zzz please',
    );

    expect(decision.mentionedSessionIds).toEqual([]);
    expect(decision.recipientSessionIds).toEqual(['session-a', 'session-b']);
    expect(decision.source).toBe('rule');
  });

  it('refuses to route a room without members', async () => {
    await expect(routing.resolve(group({ routing: 'everyone', sessionIds: [] }), 'hello'))
      .rejects.toThrow(/no member session/);
  });

  it('refuses an unknown routing policy instead of guessing one', async () => {
    await expect(routing.resolve(group({ routing: 'whatever' as GatewayRoomGroup['routing'] }), 'hello'))
      .rejects.toThrow(/Unknown room routing policy/);
  });
});
