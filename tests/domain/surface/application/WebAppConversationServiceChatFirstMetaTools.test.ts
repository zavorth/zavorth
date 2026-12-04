import { WebAppConversationService } from '../../../../src/domain/surface/application/WebAppConversationService.js';
import { FirstRunPersonalizationService } from '../../../../src/application/services/FirstRunPersonalizationService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createRealtimeMock() {
  const messages: Array<{ role: string; content: string; kind?: string | null }> = [];
  return {
    messages,
    createSession: jest.fn(() => 'web-session-1'),
    ensureSession: jest.fn(),
    getChatId: jest.fn((sessionId: string) => `web:${sessionId}`),
    recordUserMessage: jest.fn((_sessionId: string, content: string) => {
      messages.push({ role: 'user', content });
      return { id: `msg-user-${messages.length}`, role: 'user', content };
    }),
    recordAssistantMessage: jest.fn(
      (_sessionId: string, content: string, _taskId?: string | null, kind?: string | null) => {
        messages.push({ role: 'assistant', content, kind });
        return messages[messages.length - 1];
      },
    ),
    getResolvedSnapshot: jest.fn(async (sessionId: string) => ({
      sessionId,
      chatId: `web:${sessionId}`,
      messages,
      tasks: [],
      permissions: [],
      continuity: null,
      replay: null,
      handoff: null,
      workflowRuns: [],
    })),
    captureBaseline: jest.fn(async () => undefined),
  };
}

function createRuntime() {
  return {
    webUserId: 'web-user',
    taskManager: { getTask: jest.fn(() => null) },
    permissionService: { listRequests: jest.fn(async () => []) },
    parser: { parse: jest.fn() },
    taskOrchestrationController: { handleTaskMessage: jest.fn() },
    permissionController: {
      resolvePermissionReference: jest.fn(),
      shortPermissionId: jest.fn(),
      handlePermissionCallback: jest.fn(),
      handleApproval: jest.fn(),
      handleRejection: jest.fn(),
      formatPermissionCreatedMessage: jest.fn(),
    },
    surfaceTaskDispatcher: null,
  };
}

function createModeEscalation() {
  return {
    evaluateChatRequest: jest.fn(() => ({
      allowed: true,
      request: null,
      snapshot: null,
    })),
    buildSnapshot: jest.fn(() => ({ effectiveMode: { id: 'chat' } })),
  };
}

function createMetaIntent(toolName: string) {
  return {
    category: 'knowledge',
    actionType: 'read',
    toolName,
    confidence: 0.9,
    summary: 'Recalling project knowledge.',
    parameters: { query: 'commit guidelines' },
  };
}

describe('WebAppConversationService chat-first meta-tools', () => {
  let personalizationSpy: jest.SpyInstance;

  beforeEach(() => {
    personalizationSpy = jest.spyOn(FirstRunPersonalizationService.prototype, 'getStatus').mockReturnValue({
      pending: false,
      reasons: [],
      files: {
        identity: '',
        soul: '',
        user: '',
        bootstrap: '',
        domain: '',
        learningStyle: '',
        errorHandling: '',
        outputFormat: '',
        timeAutomation: '',
      },
      bootstrapExists: false,
      missingUserFields: [],
      identityName: 'Zavorth',
    });
  });

  afterEach(() => {
    personalizationSpy.mockRestore();
  });

  it('executes a meta-tool instead of forwarding the turn to the model', async () => {
    const realtime = createRealtimeMock();
    const bridge = {
      evaluateChatFirstTurn: jest.fn(async () => ({
        version: 'chat-first-meta-tools/v1' as const,
        intent: createMetaIntent('knowledge_recall'),
        executionPosture: 'fast-path-immediate' as const,
        canExecuteDirectly: true,
        approvalRequestId: null,
      })),
      executeMetaAction: jest.fn(async () => ({
        success: true,
        toolName: 'knowledge_recall',
        output: 'Found 2 facts: rate limit policy is active.',
        receiptId: 'proof-42',
      })),
    };
    const service = new WebAppConversationService({
      runtime: asPartial(createRuntime()),
      realtime: asPartial(realtime),
      getGatewaySessionTools: () => asPartial({ sendToSession: jest.fn() }),
      getSharedSurfaceCommandService: () => asPartial({ maybeHandle: jest.fn(async () => false) }),
      modeEscalation: asPartial(createModeEscalation()),
      chatFirstMetaTools: bridge,
    });

    const result = await service.processChatSend({
      sessionId: 'session-meta-1',
      message: 'O que decidimos sobre o rate limit?',
    });

    expect(bridge.evaluateChatFirstTurn).toHaveBeenCalledWith(expect.objectContaining({
      text: 'O que decidimos sobre o rate limit?',
      currentMode: 'chat',
      sessionId: 'session-meta-1',
    }));
    expect(bridge.executeMetaAction).toHaveBeenCalledWith(expect.objectContaining({
      toolName: 'knowledge_recall',
    }));
    expect(realtime.recordAssistantMessage).toHaveBeenCalledWith(
      'session-meta-1',
      'Found 2 facts: rate limit policy is active.',
      null,
      'chat-first-meta-tools-response',
    );
    expect(result.taskId).toBeNull();
  });

  it('surfaces the pending mode escalation instead of executing a mutation', async () => {
    const realtime = createRealtimeMock();
    const bridge = {
      evaluateChatFirstTurn: jest.fn(async () => ({
        version: 'chat-first-meta-tools/v1' as const,
        intent: createMetaIntent('remember_fact'),
        executionPosture: 'mode-escalation-required' as const,
        requiredMode: 'builder' as const,
        escalationReason: 'Executing knowledge modification requires builder mode.',
        canExecuteDirectly: false,
        approvalRequestId: 'mode-req-1',
      })),
      executeMetaAction: jest.fn(),
    };
    const service = new WebAppConversationService({
      runtime: asPartial(createRuntime()),
      realtime: asPartial(realtime),
      getGatewaySessionTools: () => asPartial({ sendToSession: jest.fn() }),
      getSharedSurfaceCommandService: () => asPartial({ maybeHandle: jest.fn(async () => false) }),
      modeEscalation: asPartial(createModeEscalation()),
      chatFirstMetaTools: bridge,
    });

    await service.processChatSend({
      sessionId: 'session-meta-2',
      message: 'Lembre-se que em testes usamos jest',
    });

    expect(bridge.executeMetaAction).not.toHaveBeenCalled();
    expect(realtime.recordAssistantMessage).toHaveBeenCalledWith(
      'session-meta-2',
      expect.stringContaining('requires builder mode'),
      null,
      'chat-first-meta-tools-escalation',
    );
    expect(realtime.recordAssistantMessage).toHaveBeenCalledWith(
      'session-meta-2',
      expect.stringContaining('mode-req-1'),
      null,
      'chat-first-meta-tools-escalation',
    );
  });

  it('reports a failed meta action without pretending it succeeded', async () => {
    const realtime = createRealtimeMock();
    const bridge = {
      evaluateChatFirstTurn: jest.fn(async () => ({
        version: 'chat-first-meta-tools/v1' as const,
        intent: createMetaIntent('system_config'),
        executionPosture: 'fast-path-immediate' as const,
        canExecuteDirectly: true,
        approvalRequestId: null,
      })),
      executeMetaAction: jest.fn(async () => ({
        success: false,
        toolName: 'system_config',
        output: null,
        error: 'subsystem registry unavailable',
      })),
    };
    const service = new WebAppConversationService({
      runtime: asPartial(createRuntime()),
      realtime: asPartial(realtime),
      getGatewaySessionTools: () => asPartial({ sendToSession: jest.fn() }),
      getSharedSurfaceCommandService: () => asPartial({ maybeHandle: jest.fn(async () => false) }),
      modeEscalation: asPartial(createModeEscalation()),
      chatFirstMetaTools: bridge,
    });

    await service.processChatSend({
      sessionId: 'session-meta-3',
      message: 'Quais provedores de IA estão configurados?',
    });

    expect(realtime.recordAssistantMessage).toHaveBeenCalledWith(
      'session-meta-3',
      'Meta action system_config failed: subsystem registry unavailable',
      null,
      'chat-first-meta-tools-failure',
    );
  });
});
