import { WebAppConversationService } from '../../src/domain/surface/application/WebAppConversationService.js';
import { ChannelCommandParser } from '../../src/domain/channels/application/commands/ChannelCommandParser.js';

/**
 * Plugin seam (P8/S2): the cross-surface suite consumes the telegram
 * plugin's gateway through a dynamic import — zero compile-time coupling to
 * the plugin package. Types come from the module's own shape.
 */
type BotGatewayModule = typeof import('../../src/domain/channels/infrastructure/plugins/telegram/BotGateway.js');
type BotGateway = BotGatewayModule['BotGateway'];
let BotGatewayClass: BotGateway;

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createRealtimeMock() {
  const messages: Array<{ role: string; content: string; kind?: string | null }> = [];
  return {
    messages,
    ensureSession: jest.fn(),
    getChatId: jest.fn((sessionId: string) => `web:${sessionId}`),
    recordUserMessage: jest.fn((_sessionId: string, content: string) => {
      messages.push({ role: 'user', content });
      return { id: `msg-user-${messages.length}`, role: 'user', content };
    }),
    recordAssistantMessage: jest.fn((_sessionId: string, content: string, _taskId?: string | null, kind?: string | null) => {
      messages.push({ role: 'assistant', content, kind });
      return messages[messages.length - 1];
    }),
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
    taskManager: {
      getTask: jest.fn(() => null),
    },
    permissionService: {
      listRequests: jest.fn(async () => []),
    },
    parser: {
      parse: jest.fn(),
    },
    taskOrchestrationController: {
      handleTaskMessage: jest.fn(),
    },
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

function createTelegramGateway(sharedSurfaceCommandService: unknown) {
  // Structural partial over the REAL gateway prototype: processTextMessage
  // runs the actual dispatch spine against stubbed controllers, so the
  // runtime class must be loaded (see beforeAll dynamic import).
  const gateway = asPartial<BotGateway>(Object.create(BotGatewayClass.prototype));
  gateway.parser = new ChannelCommandParser();
  gateway.surfaceIdentityService = {
    linkIdentity: jest.fn(),
  };
  gateway.logRepo = {
    log: jest.fn(),
  };
  gateway.recordIncomingMessageTelemetry = jest.fn().mockResolvedValue(undefined);
  gateway.priorityCommandService = {
    handle: jest.fn().mockResolvedValue(false),
  };
  gateway.workspaceProfileService = {
    getProfile: jest.fn(),
  };
  gateway.workspaceCommandService = {
    resolveInvocation: jest.fn(),
  };
  gateway.securityLock = {
    isLocked: jest.fn(() => false),
    isCommandAllowedWhenLocked: jest.fn(() => true),
  };
  gateway.chainController = {
    handleCommandChain: jest.fn(),
  };
  gateway.hubController = {
    handleStartCommand: jest.fn(),
  };
  gateway.opsController = {
    handleStatus: jest.fn(),
    handleReadiness: jest.fn(),
    handleReadinessFixes: jest.fn(),
    handleReadyToGo: jest.fn(),
    handleStayOnline: jest.fn(),
  };
  gateway.capabilityController = {
    handleCommand: jest.fn().mockResolvedValue(false),
  };
  gateway.commandRoutingService = {
    dispatchPrivateCommand: jest.fn().mockResolvedValue(false),
  };
  gateway.sharedSurfaceCommandService = sharedSurfaceCommandService;
  gateway.surfaceTaskDispatcher = {
    dispatchTaskMessage: jest.fn().mockResolvedValue(undefined),
  };
  gateway.unifiedGateway = null;
  return gateway;
}

function createTelegramContext() {
  return asPartial({
    chat: { id: 99, type: 'private' },
    from: { id: 42 },
    msg: { message_id: 777 },
    api: {
      editMessageText: jest.fn().mockResolvedValue(undefined),
    },
    reply: jest.fn().mockResolvedValue(undefined),
  });
}

describe('Cross-surface continuity', () => {
  // The web conversation service constructs its media-understanding pipeline
  // eagerly, which resolves the default LLM provider at construction time.
  // Integration harness config: the local provider satisfies the contract
  // without keys or network access.
  process.env.ZAVORTH_DEFAULT_PROVIDER ??= 'ollama';

  beforeAll(async () => {
    ({ BotGateway: BotGatewayClass } = await import('../../src/domain/channels/infrastructure/plugins/telegram/BotGateway.js'));
  });
  it('projects web and Telegram shared commands into the same canonical boundary contract', async () => {
    const boundaryRequests: Array<{
      surface: string;
      requestedBy: string | null;
      chatId?: string | null;
      threadId?: string | null;
      rawText: string;
    }> = [];
    const surfaceApi = {
      handleCommand: jest.fn(async (input: unknown) => {
        boundaryRequests.push({
          surface: input.request.surface,
          requestedBy: input.request.requestedBy ?? null,
          chatId: input.request.chatId ?? null,
          threadId: input.request.threadId ?? null,
          rawText: input.context.rawText,
        });
        await input.context.reply(`Boundary ${input.request.surface}: ${input.context.rawText}`);
        return {
          ok: true,
          handled: true,
          status: 'ok',
          summary: `Handled by ${input.request.surface}.`,
          messages: [`Boundary ${input.request.surface}: ${input.context.rawText}`],
          correlation: {
            traceId: `trace-${input.request.surface}`,
            runId: `run-${input.request.surface}`,
            sessionId: input.request.threadId || input.request.chatId,
            approvalId: null,
            artifactId: null,
          },
          error: null,
          metadata: {},
        };
      }),
    };

    const realtime = createRealtimeMock();
    const sendToSession = jest.fn(async () => ({ taskId: 'legacy-task-should-not-run' }));
    const webService = new WebAppConversationService({
      runtime: asPartial(createRuntime()),
      realtime: asPartial(realtime),
      getGatewaySessionTools: () => (asPartial({ sendToSession })),
      getSharedSurfaceCommandService: () => asPartial(surfaceApi),
    });

    const webResult = await webService.processChatSend({
      sessionId: 'session-web-cross',
      message: '/codexremote sessions',
    });

    const telegramGateway = createTelegramGateway(surfaceApi);
    const telegramCtx = createTelegramContext();
    await telegramGateway.processTextMessage(telegramCtx, '/codexremote sessions');

    expect(boundaryRequests).toEqual([
      expect.objectContaining({
        surface: 'web',
        requestedBy: 'web-user',
        threadId: 'session-web-cross',
        rawText: '/codexremote sessions',
      }),
      expect.objectContaining({
        surface: 'telegram',
        requestedBy: '42',
        chatId: '99',
        rawText: '/codexremote sessions',
      }),
    ]);
    expect(sendToSession).not.toHaveBeenCalled();
    expect((telegramGateway.surfaceTaskDispatcher.dispatchTaskMessage as jest.Mock)).not.toHaveBeenCalled();
    expect(webResult.taskId).toBeNull();
    expect(realtime.recordAssistantMessage).toHaveBeenCalledWith(
      'session-web-cross',
      'Boundary web: /codexremote sessions',
      null,
      'shared-surface',
    );
    expect(telegramCtx.reply).toHaveBeenCalledWith('Boundary telegram: /codexremote sessions', undefined);
  });
});
