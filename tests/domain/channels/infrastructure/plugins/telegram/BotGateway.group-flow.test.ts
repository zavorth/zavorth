import { BotGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/BotGateway';
import { config } from '../../../../../../src/shared/config/index';
import { TelegramCommandRoutingService } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramCommandRoutingService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


type HandlerMap = Map<string, (...args: unknown[]) => Promise<void> | void>;

/** Telegram context double shape used by the group-flow suites. */
type GroupFlowContext = {
  chat: { id: number; type: string };
  from: { id: number };
  message: { text?: string; photo?: unknown[]; caption?: string; message_id: number };
  api: { getChatMember?: jest.Mock };
  reply: jest.Mock;
};

/**
 * White-box harness surface: the group-flow suites stub every protected
 * controller of BotGatewayState on a bare prototype and drive only the two
 * public register entry points, so this describes exactly what they touch.
 */
type GatewayHarness = {
  registerMiddlewares(): void;
  registerHandlers(): void;
  processTextMessage: jest.Mock;
  bot: { use: jest.Mock; on: jest.Mock; catch: jest.Mock };
  logRepo: { log: jest.Mock };
  menuController: { renderHelpCard: jest.Mock };
  opsController: {
    parseRemoteModeCommand: jest.Mock;
    handleRemoteMode: jest.Mock;
    handleStatus: jest.Mock;
    handleReadiness: jest.Mock;
    handleReadinessFixes: jest.Mock;
    handleReadyToGo: jest.Mock;
    handleStayOnline: jest.Mock;
    handleModels: jest.Mock;
    handleAudit: jest.Mock;
    handleDashboard: jest.Mock;
    handleOperationalMode: jest.Mock;
    handleWslCommand: jest.Mock;
  };
  zavorthBridgeController: {
    parsePromptCommand: jest.Mock;
    parseControlCommand: jest.Mock;
    handlePrompt: jest.Mock;
    handleControl: jest.Mock;
    handleModelCommand: jest.Mock;
    handleWindowAction: jest.Mock;
    handleBridgeStatus: jest.Mock;
    handleSessionAction: jest.Mock;
  };
  securityLock: { isLocked: jest.Mock; isCommandAllowedWhenLocked: jest.Mock };
  chainController: { handleCommandChain: jest.Mock };
  funController: { handle: jest.Mock };
  hubController: { handleStartCommand: jest.Mock; handleSettingsCommand: jest.Mock; handleMenuCommand: jest.Mock };
  groupEventController: {
    handleNewMembers: jest.Mock;
    handleLeftMember: jest.Mock;
    processAntiSpam: jest.Mock;
    processMessageFilter: jest.Mock;
    trackMessage: jest.Mock;
  };
  mediaController: { handlePhoto: jest.Mock; handleVoice: jest.Mock; handleVideo: jest.Mock; handleDocument: jest.Mock };
  groupAdminController: {
    handleBan: jest.Mock;
    handleKick: jest.Mock;
    handleMute: jest.Mock;
    handleUnmute: jest.Mock;
    handleWarn: jest.Mock;
    handleWarns: jest.Mock;
    handleClearWarns: jest.Mock;
    handleRules: jest.Mock;
    handleStats: jest.Mock;
    handleSetWelcome: jest.Mock;
    handleSetBye: jest.Mock;
    handleAntiSpam: jest.Mock;
    handleFilter: jest.Mock;
  };
  callbackController: { handleCallback: jest.Mock };
  securityController: {
    handleCleanup: jest.Mock;
    handleClear: jest.Mock;
    handleLock: jest.Mock;
    handleUnlock: jest.Mock;
    handleHostAuth: jest.Mock;
  };
  providerController: { handleModel: jest.Mock };
  permissionController: {
    handlePermissionCommand: jest.Mock;
    handlePermissionAllowCommand: jest.Mock;
    handlePermissionRevokeCommand: jest.Mock;
    handleApproval: jest.Mock;
    handleRejection: jest.Mock;
  };
  schedulerController: { handleSchedule: jest.Mock; handleReport: jest.Mock; handleListSchedules: jest.Mock; handleUnschedule: jest.Mock };
  researchController: { handleResearch: jest.Mock; handleDeepResearch: jest.Mock };
  knowledgeController: {
    handleSave: jest.Mock;
    handleSnippet: jest.Mock;
    handleSnippets: jest.Mock;
    handleRemember: jest.Mock;
    handleRecall: jest.Mock;
    handleMemory: jest.Mock;
    handleForget: jest.Mock;
  };
  executionController: { handleUndo: jest.Mock };
  fileDeliveryController: { shouldHandleFreeForm: jest.Mock; handleFreeForm: jest.Mock };
  commandRoutingService: unknown;
};

function createGatewayHarness() {
  const handlers: HandlerMap = new Map();
  let middleware: ((ctx: unknown, next: jest.Mock) => Promise<void>) | null = null;

  const gateway = asPartial<GatewayHarness>(Object.create(BotGateway.prototype));
  gateway.bot = {
    use: jest.fn((fn: unknown) => {
      middleware = fn as (ctx: unknown, next: jest.Mock) => Promise<void>;
    }),
    on: jest.fn((event: string | string[], handler: unknown) => {
      const key = Array.isArray(event) ? event.join('|') : event;
      handlers.set(key, handler as (...args: unknown[]) => Promise<void> | void);
    }),
    catch: jest.fn(),
  };

  gateway.logRepo = { log: jest.fn() };
  gateway.opsController = {
    parseRemoteModeCommand: jest.fn(() => null),
    handleRemoteMode: jest.fn(),
    handleStatus: jest.fn(),
    handleReadiness: jest.fn(),
    handleReadinessFixes: jest.fn(),
    handleReadyToGo: jest.fn(),
    handleStayOnline: jest.fn(),
    handleModels: jest.fn(),
    handleAudit: jest.fn(),
    handleDashboard: jest.fn(),
    handleOperationalMode: jest.fn(),
    handleWslCommand: jest.fn(),
  };
  gateway.zavorthBridgeController = {
    parsePromptCommand: jest.fn(() => null),
    parseControlCommand: jest.fn(() => null),
    handlePrompt: jest.fn(),
    handleControl: jest.fn(),
    handleModelCommand: jest.fn(),
    handleWindowAction: jest.fn(),
    handleBridgeStatus: jest.fn(),
    handleSessionAction: jest.fn(),
  };
  gateway.securityLock = {
    isLocked: jest.fn(() => false),
    isCommandAllowedWhenLocked: jest.fn(() => true),
  };
  gateway.chainController = { handleCommandChain: jest.fn() };
  gateway.funController = { handle: jest.fn() };
  gateway.hubController = {
    handleStartCommand: jest.fn(),
    handleSettingsCommand: jest.fn(),
    handleMenuCommand: jest.fn(),
  };
  gateway.menuController = { renderHelpCard: jest.fn() };
  gateway.groupEventController = {
    handleNewMembers: jest.fn(),
    handleLeftMember: jest.fn(),
    processAntiSpam: jest.fn().mockResolvedValue(false),
    processMessageFilter: jest.fn().mockResolvedValue(false),
    trackMessage: jest.fn().mockResolvedValue(undefined),
  };
  gateway.mediaController = {
    handlePhoto: jest.fn(),
    handleVoice: jest.fn(),
    handleVideo: jest.fn(),
    handleDocument: jest.fn(),
  };
  gateway.groupAdminController = {
    handleBan: jest.fn(),
    handleKick: jest.fn(),
    handleMute: jest.fn(),
    handleUnmute: jest.fn(),
    handleWarn: jest.fn(),
    handleWarns: jest.fn(),
    handleClearWarns: jest.fn(),
    handleRules: jest.fn(),
    handleStats: jest.fn(),
    handleSetWelcome: jest.fn(),
    handleSetBye: jest.fn(),
    handleAntiSpam: jest.fn(),
    handleFilter: jest.fn(),
  };
  gateway.callbackController = { handleCallback: jest.fn() };
  gateway.securityController = {
    handleCleanup: jest.fn(),
    handleClear: jest.fn(),
    handleLock: jest.fn(),
    handleUnlock: jest.fn(),
    handleHostAuth: jest.fn(),
  };
  gateway.providerController = { handleModel: jest.fn() };
  gateway.permissionController = {
    handlePermissionCommand: jest.fn(),
    handlePermissionAllowCommand: jest.fn(),
    handlePermissionRevokeCommand: jest.fn(),
    handleApproval: jest.fn(),
    handleRejection: jest.fn(),
  };
  gateway.schedulerController = {
    handleSchedule: jest.fn(),
    handleReport: jest.fn(),
    handleListSchedules: jest.fn(),
    handleUnschedule: jest.fn(),
  };
  gateway.researchController = {
    handleResearch: jest.fn(),
    handleDeepResearch: jest.fn(),
  };
  gateway.knowledgeController = {
    handleSave: jest.fn(),
    handleSnippet: jest.fn(),
    handleSnippets: jest.fn(),
    handleRemember: jest.fn(),
    handleRecall: jest.fn(),
    handleMemory: jest.fn(),
    handleForget: jest.fn(),
  };
  gateway.executionController = {
    handleUndo: jest.fn(),
  };
  gateway.fileDeliveryController = {
    shouldHandleFreeForm: jest.fn().mockReturnValue(false),
    handleFreeForm: jest.fn(),
  };
  gateway.commandRoutingService = new TelegramCommandRoutingService(
    asPartial<ConstructorParameters<typeof TelegramCommandRoutingService>[0]>({
      menuController: gateway.menuController,
      opsController: gateway.opsController,
      hubController: gateway.hubController,
      securityController: gateway.securityController,
      providerController: gateway.providerController,
      permissionController: gateway.permissionController,
      schedulerController: gateway.schedulerController,
      funController: gateway.funController,
      groupAdminController: gateway.groupAdminController,
      researchController: gateway.researchController,
      knowledgeController: gateway.knowledgeController,
      executionController: gateway.executionController,
      zavorthBridgeController: gateway.zavorthBridgeController,
      fileDeliveryController: gateway.fileDeliveryController,
    }),
  );
  gateway.processTextMessage = jest.fn().mockResolvedValue(undefined);
  return { gateway, handlers, getMiddleware: () => middleware };
}

describe('BotGateway group flow', () => {
  const originalAllowedUserIds = [...config.allowedUserIds];

  afterEach(() => {
    config.allowedUserIds = [...originalAllowedUserIds];
  });

  it('lets group text stay in moderation/stats flow without invoking AI', async () => {
    const { gateway, handlers } = createGatewayHarness();
    gateway.registerMiddlewares();
    gateway.registerHandlers();

    const handler = handlers.get('message:text');
    expect(handler).toBeDefined();

    const ctx = asPartial<GroupFlowContext>({
      chat: { id: -100, type: 'supergroup' },
      from: { id: 42 },
      message: { text: 'oi pessoal', message_id: 10 },
      api: {
        getChatMember: jest.fn().mockResolvedValue({ status: 'member' }),
      },
      reply: jest.fn().mockResolvedValue(undefined),
    });

    await handler!(ctx);

    expect(gateway.groupEventController.processAntiSpam).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.processMessageFilter).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.trackMessage).toHaveBeenCalledWith(ctx);
    expect(gateway.processTextMessage).not.toHaveBeenCalled();
  });

  it('reopens natural-language group AI for allowed ids after moderation and stats', async () => {
    config.allowedUserIds = ['42'];

    const { gateway, handlers } = createGatewayHarness();
    gateway.registerMiddlewares();
    gateway.registerHandlers();

    const handler = handlers.get('message:text');
    expect(handler).toBeDefined();

    const ctx = asPartial<GroupFlowContext>({
      chat: { id: -100, type: 'supergroup' },
      from: { id: 42 },
      message: { text: 'continue essa tarefa', message_id: 14 },
      api: {
        getChatMember: jest.fn(),
      },
      reply: jest.fn().mockResolvedValue(undefined),
    });

    await handler!(ctx);

    expect(gateway.groupEventController.processAntiSpam).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.processMessageFilter).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.trackMessage).toHaveBeenCalledWith(ctx);
    expect(gateway.processTextMessage).toHaveBeenCalledWith(ctx, 'continue essa tarefa');
    expect(ctx.api.getChatMember).not.toHaveBeenCalled();
  });

  it('normalizes /ban@bot commands and allows Telegram admins through', async () => {
    const { gateway, handlers, getMiddleware } = createGatewayHarness();
    gateway.registerMiddlewares();
    gateway.registerHandlers();

    const middleware = getMiddleware();
    expect(middleware).toBeDefined();

    const next = jest.fn().mockResolvedValue(undefined);
    const ctx = asPartial<GroupFlowContext>({
      chat: { id: -100, type: 'supergroup' },
      from: { id: 42 },
      message: { text: '/ban@ZavorthBot 123456', message_id: 11 },
      api: {
        getChatMember: jest.fn().mockResolvedValue({ status: 'administrator' }),
      },
      reply: jest.fn().mockResolvedValue(undefined),
    });

    await middleware!(ctx, next);

    expect(ctx.api.getChatMember).toHaveBeenCalledWith(-100, 42);
    expect(next).toHaveBeenCalled();

    const handler = handlers.get('message:text');
    await handler!(ctx);
    expect(gateway.groupAdminController.handleBan).toHaveBeenCalledWith(ctx, '123456');
    expect(gateway.processTextMessage).not.toHaveBeenCalled();
  });

  it('stops media processing when anti-spam or filter blocks a captioned upload', async () => {
    const { gateway, handlers } = createGatewayHarness();
    gateway.groupEventController.processAntiSpam.mockResolvedValueOnce(true);
    gateway.registerMiddlewares();
    gateway.registerHandlers();

    const photoHandler = handlers.get('message:photo');
    expect(photoHandler).toBeDefined();

    const ctx = asPartial<GroupFlowContext>({
      chat: { id: -100, type: 'supergroup' },
      from: { id: 42 },
      message: {
        photo: [{ file_id: 'photo-1' }],
        caption: 'link https://example.com',
        message_id: 12,
      },
      api: {},
      reply: jest.fn().mockResolvedValue(undefined),
    });

    await photoHandler!(ctx);

    expect(gateway.groupEventController.processAntiSpam).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.processMessageFilter).not.toHaveBeenCalled();
    expect(gateway.groupEventController.trackMessage).not.toHaveBeenCalled();
    expect(gateway.mediaController.handlePhoto).not.toHaveBeenCalled();
  });

  it('does not invoke media AI for non-authorized group uploads after moderation and stats', async () => {
    config.allowedUserIds = ['42'];

    const { gateway, handlers } = createGatewayHarness();
    gateway.registerMiddlewares();
    gateway.registerHandlers();

    const photoHandler = handlers.get('message:photo');
    expect(photoHandler).toBeDefined();

    const ctx = asPartial<GroupFlowContext>({
      chat: { id: -100, type: 'supergroup' },
      from: { id: 999 },
      message: {
        photo: [{ file_id: 'photo-2' }],
        message_id: 13,
      },
      api: {
        getChatMember: jest.fn().mockResolvedValue({ status: 'member' }),
      },
      reply: jest.fn().mockResolvedValue(undefined),
    });

    await photoHandler!(ctx);

    expect(gateway.groupEventController.processAntiSpam).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.processMessageFilter).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.trackMessage).toHaveBeenCalledWith(ctx);
    expect(gateway.mediaController.handlePhoto).not.toHaveBeenCalled();
  });

  it('reopens group media AI for Telegram admins after moderation and stats', async () => {
    const { gateway, handlers } = createGatewayHarness();
    gateway.registerMiddlewares();
    gateway.registerHandlers();

    const photoHandler = handlers.get('message:photo');
    expect(photoHandler).toBeDefined();

    const ctx = asPartial<GroupFlowContext>({
      chat: { id: -100, type: 'supergroup' },
      from: { id: 777 },
      message: {
        photo: [{ file_id: 'photo-3' }],
        message_id: 15,
      },
      api: {
        getChatMember: jest.fn().mockResolvedValue({ status: 'administrator' }),
      },
      reply: jest.fn().mockResolvedValue(undefined),
    });

    await photoHandler!(ctx);

    expect(gateway.groupEventController.processAntiSpam).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.processMessageFilter).toHaveBeenCalledWith(ctx);
    expect(gateway.groupEventController.trackMessage).toHaveBeenCalledWith(ctx);
    expect(ctx.api.getChatMember).toHaveBeenCalledWith(-100, 777);
    expect(gateway.mediaController.handlePhoto).toHaveBeenCalledWith(ctx);
  });
});
