import {
  createContextEngineRuntime,
  wireLegacyUnifiedGatewayAgentCallback,
} from '../../src/bootstrap/bootstrapContextEngine.js';
import type { LogRepository } from '../../src/shared/infrastructure/storage/LogRepository.js';
import { ConversationalAgent } from '../../src/domain/execution/agents/ConversationalAgent.js';

describe('UniversalIngressSessionAnchor (Fase 1.5 - Remote Channel Ingress & Dynamic Scoping)', () => {
  const mockLogRepo: LogRepository = {
    log: () => undefined,
    getRecentLogs: () => [],
    clear: () => undefined,
  };

  it('initializes context engine runtime with session anchor and cognitive evaluator', () => {
    const runtime = createContextEngineRuntime(mockLogRepo);

    expect(runtime.sessionAnchorService).toBeDefined();
    expect(runtime.cognitiveScopeEvaluator).toBeDefined();
    expect(runtime.contextEngine).toBeDefined();
    expect(runtime.legacyUnifiedGateway).toBeDefined();
  });

  it('resolves remote channel ingress to canonical project anchor when project metadata is provided', async () => {
    const runtime = createContextEngineRuntime(mockLogRepo);
    let capturedOptions: Record<string, unknown> | null = null;

    jest.spyOn(ConversationalAgent.prototype, 'chat').mockImplementation(async (_msg, _inline, opts) => {
      capturedOptions = (opts || {}) as Record<string, unknown>;
      return { text: 'Simulated agent response', action: null };
    });

    const mockConvAgentRuntime = {
      getToolRuntime: () => ({
        getToolDefinitions: () => [],
        executeTool: async () => 'ok',
      }),
      getLlmRuntime: () => ({
        chat: async () => ({ text: 'ok', action: null }),
      }),
    };

    wireLegacyUnifiedGatewayAgentCallback({
      logRepo: mockLogRepo,
      contextEngine: runtime.contextEngine,
      legacyUnifiedGateway: runtime.legacyUnifiedGateway,
      runtimeComposition: mockConvAgentRuntime as any,
      sessionAnchorService: runtime.sessionAnchorService,
    });

    const callback = (runtime.legacyUnifiedGateway as any).agentCallback;
    expect(typeof callback).toBe('function');

    // Simulate turn coming from Telegram with project metadata
    const result = await callback(
      'Explain package.json and run unit tests',
      'user-telegram-123',
      'chat-telegram-456',
      'telegram',
      [],
      [],
      { projectId: 'zavorth', profileId: 'developer' },
    );

    expect(result).toBeDefined();
    expect(result.text).toBe('Simulated agent response');
    expect(capturedOptions).toBeDefined();
    expect(capturedOptions?.workspaceContext).toContain('project:developer/zavorth');
    expect(capturedOptions?.sessionContext).toEqual({
      sessionId: 'chat-telegram-456',
      surface: 'telegram',
      profileId: 'developer',
      boundProjectId: 'zavorth',
      cwd: null,
    });

    // Verify session anchor is bound in sessionAnchorService
    const anchor = await runtime.sessionAnchorService.anchorFor({
      sessionId: 'chat-telegram-456',
      surface: 'telegram',
      profileId: 'developer',
      boundProjectId: 'zavorth',
    });

    expect(anchor.source).toBe('session-project');
    expect(anchor.canonicalScopeId).toContain('project:developer/zavorth');
  });

  it('safely lands on profile-personal when remote channel sends no project hints', async () => {
    const runtime = createContextEngineRuntime(mockLogRepo);

    const anchor = await runtime.sessionAnchorService.anchorFor({
      sessionId: 'chat-whatsapp-789',
      surface: 'whatsapp',
      profileId: 'user-wa',
    });

    expect(anchor.source).toBe('profile-personal');
    expect(anchor.canonicalScopeId).toBe('profile:user-wa@profile');
  });
});
