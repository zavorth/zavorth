import { LegacyUnifiedGatewayAdapter } from '../../src/domain/memory/application/context-engine/LegacyUnifiedGatewayAdapter.js';
import { wireLegacyUnifiedGatewayAgentCallback } from '../../src/bootstrap/bootstrapContextEngine.js';
import { config } from '../../src/shared/config/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('wireLegacyUnifiedGatewayAgentCallback', () => {
  const originalLlmProvider = asPartial<{ llmProvider?: string }>(config).llmProvider;

  beforeEach(() => {
    asPartial<{ llmProvider?: string }>(config).llmProvider = 'gemini';
  });

  afterEach(() => {
    asPartial<{ llmProvider?: string }>(config).llmProvider = originalLlmProvider;
  });

  it('wires the legacy gateway fallback in the central bootstrap instead of relying on Telegram bootstrap', async () => {
    const contextEngine = {
      pushEvent: jest.fn(),
      prepareAsync: jest.fn().mockResolvedValue({
        messages: [
          { role: 'system', content: 'system via context engine' },
          { role: 'user', content: 'me explique o plano' },
        ],
        tools: [],
        firewallStats: 'Context firewall stats',
        intentCategory: 'general',
      }),
    };
    const llmRuntime = {
      isProviderAvailable: jest.fn(() => true),
      chatDetailed: jest.fn().mockResolvedValue({
        providerName: 'gemini',
        response: { content: 'Resposta do gateway unificado.' },
      }),
    };
    const toolRuntime = {
      getToolDefinitions: jest.fn().mockReturnValue([]),
      executeTool: jest.fn(),
    };
    const logRepo = { log: jest.fn() };
    const legacyUnifiedGateway = new LegacyUnifiedGatewayAdapter(asPartial(contextEngine));

    wireLegacyUnifiedGatewayAgentCallback({
      logRepo: asPartial(logRepo),
      contextEngine: asPartial(contextEngine),
      legacyUnifiedGateway,
      runtimeComposition: {
        getLlmRuntime: () => asPartial(llmRuntime),
        getToolRuntime: () => asPartial(toolRuntime),
      },
    });

    const reply = jest.fn(async () => undefined);
    const result = await legacyUnifiedGateway.handleEvent({
      surface: 'web',
      chatId: 'web:session-1',
      userId: 'web-user',
      text: 'me explique o plano',
      isGroup: false,
      reply,
    });

    expect(contextEngine.prepareAsync).toHaveBeenCalledWith(
      'me explique o plano',
      'web-user',
      'web:session-1',
      'web',
      [],
      expect.stringContaining('You are **Zavorth**'),
      undefined,
      expect.objectContaining({
        sessionId: 'web:session-1',
        surface: 'web',
      }),
    );
    expect(llmRuntime.chatDetailed).toHaveBeenCalledWith(
      expect.any(Array),
      undefined,
      expect.objectContaining({
        providerName: expect.any(String),
        allowFallback: true,
      }),
    );
    expect(reply).toHaveBeenCalledWith('Resposta do gateway unificado.');
    expect(result.responseText).toBe('Resposta do gateway unificado.');
    expect(logRepo.log).toHaveBeenCalledWith(
      'info',
      'ContextEngine',
      'LegacyUnifiedGatewayAdapter agent callback connected in central bootstrap.',
    );
  });
});
