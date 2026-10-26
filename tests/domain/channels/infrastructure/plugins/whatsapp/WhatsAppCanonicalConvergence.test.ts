import { WhatsAppGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/whatsapp/WhatsAppGateway.js';
import { WhatsAppCanonicalAdapter } from '../../../../../../src/domain/channels/infrastructure/plugins/whatsapp/WhatsAppCanonicalAdapter.js';
import type { CentralChannelRuntimeContract } from '../../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import type { IMessageBroker } from '../../../../../../src/contracts/core/IMessageBroker.js';

describe('WhatsApp Canonical Convergence', () => {
  const originalEnv = process.env.ZAVORTH_CHANNEL_RUNTIME;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.ZAVORTH_CHANNEL_RUNTIME;
    } else {
      process.env.ZAVORTH_CHANNEL_RUNTIME = originalEnv;
    }
  });

  it('builds canonical event from WhatsApp payload correctly', () => {
    const canonicalEvent = WhatsAppCanonicalAdapter.buildCanonicalEvent({
      userId: 'wa-user-1',
      chatId: '5511999999999@s.whatsapp.net',
      rawText: 'Hello Zavorth WhatsApp',
      isGroup: false,
      messageId: 'wa-msg-123',
      inlineData: [{ mimeType: 'image/png', data: 'base64data' }],
    });

    expect(canonicalEvent.channelId).toBe('whatsapp');
    expect(canonicalEvent.surface).toBe('whatsapp');
    expect(canonicalEvent.chatId).toBe('5511999999999@s.whatsapp.net');
    expect(canonicalEvent.actor.actorId).toBe('wa-user-1');
    expect(canonicalEvent.message.text).toBe('Hello Zavorth WhatsApp');
    expect(canonicalEvent.message.attachments).toHaveLength(1);
    expect(canonicalEvent.message.attachments?.[0].mimeType).toBe('image/png');
    expect(canonicalEvent.metadata?.chatType).toBe('private');
  });

  it('dispatches incoming message through CentralChannelRuntime when attached', async () => {
    process.env.ZAVORTH_CHANNEL_RUNTIME = 'central';

    const mockBroker: IMessageBroker = {
      registerGateway: jest.fn(),
      processMessage: jest.fn().mockResolvedValue(undefined),
      broadcast: jest.fn().mockResolvedValue(undefined),
    };

    const mockCentralRuntime: CentralChannelRuntimeContract = {
      receiveCanonicalEvent: jest.fn().mockResolvedValue({
        handled: true,
        status: 'success',
        response: {
          responseId: 'resp-wa-1',
          text: 'Hello back from central runtime on WhatsApp!',
          requiresConfirmation: false,
        },
      }),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const gateway = new WhatsAppGateway(mockBroker, {
      centralChannelRuntime: mockCentralRuntime,
    });

    const replySpy = jest.spyOn(gateway as any, 'replyToChat').mockResolvedValue(undefined);

    await (gateway as any).dispatchIncomingMessage({
      userId: 'user-wa',
      chatId: 'chat-wa',
      rawText: 'Hello runtime',
      isGroup: false,
      messageId: 'msg-1',
    });

    expect(mockCentralRuntime.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    expect(replySpy).toHaveBeenCalledWith('chat-wa', 'Hello back from central runtime on WhatsApp!', 'msg-1');
    expect(mockBroker.processMessage).not.toHaveBeenCalled();
  });

  it('falls back to broker when ZAVORTH_CHANNEL_RUNTIME is legacy', async () => {
    process.env.ZAVORTH_CHANNEL_RUNTIME = 'legacy';

    const mockBroker: IMessageBroker = {
      registerGateway: jest.fn(),
      processMessage: jest.fn().mockResolvedValue(undefined),
      broadcast: jest.fn().mockResolvedValue(undefined),
    };

    const mockCentralRuntime: CentralChannelRuntimeContract = {
      receiveCanonicalEvent: jest.fn(),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const gateway = new WhatsAppGateway(mockBroker);
    gateway.attachCentralChannelRuntime(mockCentralRuntime);

    await (gateway as any).dispatchIncomingMessage({
      userId: 'user-wa',
      chatId: 'chat-wa',
      rawText: 'Hello legacy',
      isGroup: false,
      messageId: 'msg-2',
    });

    expect(mockCentralRuntime.receiveCanonicalEvent).not.toHaveBeenCalled();
    expect(mockBroker.processMessage).toHaveBeenCalledTimes(1);
  });

  it('gracefully degrades to broker if CentralChannelRuntime throws an error', async () => {
    process.env.ZAVORTH_CHANNEL_RUNTIME = 'central';

    const mockBroker: IMessageBroker = {
      registerGateway: jest.fn(),
      processMessage: jest.fn().mockResolvedValue(undefined),
      broadcast: jest.fn().mockResolvedValue(undefined),
    };

    const mockCentralRuntime: CentralChannelRuntimeContract = {
      receiveCanonicalEvent: jest.fn().mockRejectedValue(new Error('Central runtime failure')),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const gateway = new WhatsAppGateway(mockBroker, {
      centralChannelRuntime: mockCentralRuntime,
    });

    await (gateway as any).dispatchIncomingMessage({
      userId: 'user-wa',
      chatId: 'chat-wa',
      rawText: 'Hello error',
      isGroup: false,
      messageId: 'msg-3',
    });

    expect(mockCentralRuntime.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    expect(mockBroker.processMessage).toHaveBeenCalledTimes(1);
  });
});
