import type { Context } from 'grammy';
import { TelegramCanonicalAdapter } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramCanonicalAdapter.js';
import { TelegramChannelContractService } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramChannelContractService.js';
import { processTextMessage } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/bot-gateway/support/BotGatewayMessageProcessing.js';
import type { BotGatewaySupportRuntime } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/bot-gateway/BotGatewaySupportTypes.js';
import type { CentralChannelRuntimeContract } from '../../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';

describe('Telegram Canonical Convergence', () => {
  const originalEnv = process.env.ZAVORTH_CHANNEL_RUNTIME;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.ZAVORTH_CHANNEL_RUNTIME;
    } else {
      process.env.ZAVORTH_CHANNEL_RUNTIME = originalEnv;
    }
  });

  function createMockContext(text: string, chatId = '12345', userId = '67890'): Context {
    return {
      chat: { id: chatId, type: 'private' },
      from: { id: userId, is_bot: false, first_name: 'Test' },
      message: { message_id: 1, text },
      reply: jest.fn().mockResolvedValue(undefined),
    } as unknown as Context;
  }

  function createMockRuntime(overrides: Partial<BotGatewaySupportRuntime> = {}): BotGatewaySupportRuntime {
    return {
      parser: { parse: (text: string) => ({ command_type: text.startsWith('/') ? text.split(' ')[0] : 'unknown', command_args: '' }) },
      securityLock: { isLocked: () => false, isCommandAllowedWhenLocked: () => true },
      priorityCommandService: { handle: jest.fn().mockResolvedValue(false) },
      chainController: { handleCommandChain: jest.fn() },
      hubController: { handleStartCommand: jest.fn() },
      opsController: { handleStatus: jest.fn() },
      capabilityController: { handleCommand: jest.fn().mockResolvedValue(false) },
      commandRoutingService: { dispatchPrivateCommand: jest.fn().mockResolvedValue(false) },
      surfaceIdentityService: { linkIdentity: jest.fn() },
      telemetryRuntime: { record: jest.fn().mockResolvedValue(undefined) },
      getSharedSurfaceCommandService: jest.fn().mockReturnValue(null),
      sharedSurfaceCommandService: null,
      telegramChannelContractService: new TelegramChannelContractService(),
      logRepo: { log: jest.fn() },
      state: {} as any,
      ...overrides,
    } as unknown as BotGatewaySupportRuntime;
  }

  it('builds canonical event from Telegram context correctly', () => {
    const ctx = createMockContext('Hello Zavorth', 'chat-99', 'user-100');
    const canonicalEvent = TelegramCanonicalAdapter.buildCanonicalEvent(ctx, 'Hello Zavorth');

    expect(canonicalEvent.channelId).toBe('telegram');
    expect(canonicalEvent.surface).toBe('telegram');
    expect(canonicalEvent.chatId).toBe('chat-99');
    expect(canonicalEvent.actor.actorId).toBe('user-100');
    expect(canonicalEvent.message.text).toBe('Hello Zavorth');
  });

  it('dispatches natural Telegram message through CentralChannelRuntime when attached', async () => {
    process.env.ZAVORTH_CHANNEL_RUNTIME = 'central';

    const ctx = createMockContext('Hello Zavorth Central');
    const mockCentralRuntime: CentralChannelRuntimeContract = {
      receiveCanonicalEvent: jest.fn().mockResolvedValue({
        handled: true,
        status: 'success',
        response: {
          responseId: 'resp-1',
          text: 'Response from central runtime',
          requiresConfirmation: false,
        },
      }),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const runtime = createMockRuntime({
      centralChannelRuntime: mockCentralRuntime,
    });

    await processTextMessage(runtime, ctx, 'Hello Zavorth Central');

    expect(mockCentralRuntime.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    expect(ctx.reply).toHaveBeenCalledWith('Response from central runtime');
  });

  it('falls back to legacy orchestrator when ZAVORTH_CHANNEL_RUNTIME is legacy', async () => {
    process.env.ZAVORTH_CHANNEL_RUNTIME = 'legacy';

    const ctx = createMockContext('Hello Legacy');
    const mockCentralRuntime: CentralChannelRuntimeContract = {
      receiveCanonicalEvent: jest.fn(),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const mockOrchestrator = {
      processMessage: jest.fn().mockResolvedValue(undefined),
    };

    const runtime = createMockRuntime({
      centralChannelRuntime: mockCentralRuntime,
      coreOrchestrator: mockOrchestrator,
    });

    await processTextMessage(runtime, ctx, 'Hello Legacy');

    expect(mockCentralRuntime.receiveCanonicalEvent).not.toHaveBeenCalled();
    expect(mockOrchestrator.processMessage).toHaveBeenCalledTimes(1);
  });

  it('gracefully degrades to legacy orchestrator if central runtime throws an error', async () => {
    process.env.ZAVORTH_CHANNEL_RUNTIME = 'central';

    const ctx = createMockContext('Hello Error Handling');
    const mockCentralRuntime: CentralChannelRuntimeContract = {
      receiveCanonicalEvent: jest.fn().mockRejectedValue(new Error('Simulated central failure')),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const mockOrchestrator = {
      processMessage: jest.fn().mockResolvedValue(undefined),
    };

    const runtime = createMockRuntime({
      centralChannelRuntime: mockCentralRuntime,
      coreOrchestrator: mockOrchestrator,
    });

    await processTextMessage(runtime, ctx, 'Hello Error Handling');

    expect(mockCentralRuntime.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    expect(runtime.logRepo.log).toHaveBeenCalledWith(
      'warn',
      'Telegram',
      expect.stringContaining('Simulated central failure'),
    );
    expect(mockOrchestrator.processMessage).toHaveBeenCalledTimes(1);
  });
});
