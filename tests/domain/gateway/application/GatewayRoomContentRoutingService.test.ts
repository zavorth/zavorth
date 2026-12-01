import {
  GatewayRoomContentRoutingService,
  type ContentRoutingDecision,
} from '../../../../src/domain/gateway/application/GatewayRoomContentRoutingService.js';

type MockLlm = {
  getPreferredProviderName: jest.MockedFunction<() => string>;
  synthesize: jest.MockedFunction<
    (
      systemPrompt: string,
      userContent: string,
      options?: { providerName?: string; modelName?: string; timeoutMs?: number },
    ) => Promise<{ content: string }>
  >;
};

function buildMockLlm(overrides: Partial<MockLlm> = {}): MockLlm {
  return {
    getPreferredProviderName: jest.fn().mockReturnValue('provider-1'),
    synthesize: jest.fn().mockResolvedValue({ content: 'session-a' }),
    ...overrides,
  } as MockLlm;
}

describe('GatewayRoomContentRoutingService', () => {
  const members = [
    { sessionId: 'session-a', name: 'Analyst' },
    { sessionId: 'session-b', name: 'Reviewer' },
    { sessionId: 'session-c', name: 'Writer' },
  ];

  it('picks the member the model returned when it is a room member', async () => {
    const llm = buildMockLlm({
      synthesize: jest.fn().mockResolvedValue({ content: 'session-b' }),
    });
    const router = new GatewayRoomContentRoutingService(llm);

    const result: ContentRoutingDecision | null = await router.route(
      'please review the draft',
      members,
    );

    expect(result).not.toBeNull();
    expect(result!.sessionId).toBe('session-b');
    expect(result!.source).toBe('content');
    expect(result!.explain).toContain('session-b');
    expect(llm.synthesize).toHaveBeenCalledTimes(1);
  });

  it('returns null when the model returns NONE', async () => {
    const llm = buildMockLlm({
      synthesize: jest.fn().mockResolvedValue({ content: 'NONE' }),
    });
    const router = new GatewayRoomContentRoutingService(llm);

    const result = await router.route('hello', members);

    expect(result).toBeNull();
  });

  it('returns null when the model returns an unknown session id', async () => {
    const llm = buildMockLlm({
      synthesize: jest.fn().mockResolvedValue({ content: 'session-zzz' }),
    });
    const router = new GatewayRoomContentRoutingService(llm);

    const result = await router.route('hello', members);

    expect(result).toBeNull();
  });

  it('returns null when the model returns empty content', async () => {
    const llm = buildMockLlm({
      synthesize: jest.fn().mockResolvedValue({ content: '' }),
    });
    const router = new GatewayRoomContentRoutingService(llm);

    const result = await router.route('hello', members);

    expect(result).toBeNull();
  });

  it('returns null when there is no preferred provider', async () => {
    const llm = buildMockLlm({
      getPreferredProviderName: jest.fn().mockReturnValue(''),
    });
    const router = new GatewayRoomContentRoutingService(llm);

    const result = await router.route('hello', members);

    expect(result).toBeNull();
    expect(llm.synthesize).not.toHaveBeenCalled();
  });

  it('returns null when the members list is empty', async () => {
    const llm = buildMockLlm();
    const router = new GatewayRoomContentRoutingService(llm);

    const result = await router.route('hello', []);

    expect(result).toBeNull();
    expect(llm.synthesize).not.toHaveBeenCalled();
  });

  it('returns null when the LLM throws', async () => {
    const llm = buildMockLlm({
      synthesize: jest.fn().mockRejectedValue(new Error('provider down')),
    });
    const router = new GatewayRoomContentRoutingService(llm);

    const result = await router.route('hello', members);

    expect(result).toBeNull();
  });
});
