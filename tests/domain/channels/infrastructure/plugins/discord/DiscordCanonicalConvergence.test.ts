import { DiscordGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/discord/DiscordGateway.js';
import { DiscordCanonicalAdapter } from '../../../../../../src/domain/channels/infrastructure/plugins/discord/DiscordCanonicalAdapter.js';
import type { CentralChannelRuntimeContract } from '../../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import type { IMessageBroker } from '../../../../../../src/contracts/core/IMessageBroker.js';

describe('Discord Canonical Convergence', () => {
  const originalEnv = process.env.ZAVORTH_CHANNEL_RUNTIME;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.ZAVORTH_CHANNEL_RUNTIME;
    } else {
      process.env.ZAVORTH_CHANNEL_RUNTIME = originalEnv;
    }
  });

  it('builds canonical event from Discord payload correctly', () => {
    const canonicalEvent = DiscordCanonicalAdapter.buildCanonicalEvent({
      userId: 'dc-user-1',
      chatId: 'guild-1:chan-1',
      channelId: 'chan-1',
      threadId: 'thread-10',
      rawText: 'Hello Zavorth Discord',
      isGroup: true,
      messageId: 'dc-msg-123',
    });

    expect(canonicalEvent.channelId).toBe('discord');
    expect(canonicalEvent.surface).toBe('discord');
    expect(canonicalEvent.chatId).toBe('guild-1:chan-1');
    expect(canonicalEvent.threadId).toBe('thread-10');
    expect(canonicalEvent.actor.actorId).toBe('dc-user-1');
    expect(canonicalEvent.message.text).toBe('Hello Zavorth Discord');
    expect(canonicalEvent.metadata?.chatType).toBe('guild');
    expect(canonicalEvent.metadata?.channelId).toBe('chan-1');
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
          responseId: 'resp-dc-1',
          text: 'Hello back from central runtime on Discord!',
          requiresConfirmation: false,
        },
      }),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const gateway = new DiscordGateway(mockBroker, {
      centralChannelRuntime: mockCentralRuntime,
      allowedGuildIds: ['guild-test'],
      allowedChannelIds: ['chan-test'],
    });

    const envelopeSpy = jest.spyOn(gateway as any, 'writeEnvelope').mockReturnValue('env-1');

    await gateway.simulateIncomingMessage({
      userId: 'user-dc',
      guildId: 'guild-test',
      channelId: 'chan-test',
      rawText: 'Hello discord runtime',
      messageId: 'msg-dc-1',
    });

    expect(mockCentralRuntime.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    expect(envelopeSpy).toHaveBeenCalledWith(
      'Hello back from central runtime on Discord!',
      'chan-test',
      expect.objectContaining({ kind: 'reply' }),
    );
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

    const gateway = new DiscordGateway(mockBroker, {
      allowedGuildIds: ['guild-test'],
      allowedChannelIds: ['chan-test'],
    });
    gateway.attachCentralChannelRuntime(mockCentralRuntime);

    await gateway.simulateIncomingMessage({
      userId: 'user-dc',
      guildId: 'guild-test',
      channelId: 'chan-test',
      rawText: 'Hello legacy discord',
      messageId: 'msg-dc-2',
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
      receiveCanonicalEvent: jest.fn().mockRejectedValue(new Error('Central discord failure')),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const gateway = new DiscordGateway(mockBroker, {
      centralChannelRuntime: mockCentralRuntime,
      allowedGuildIds: ['guild-test'],
      allowedChannelIds: ['chan-test'],
    });

    await gateway.simulateIncomingMessage({
      userId: 'user-dc',
      guildId: 'guild-test',
      channelId: 'chan-test',
      rawText: 'Hello discord error',
      messageId: 'msg-dc-3',
    });

    expect(mockCentralRuntime.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    expect(mockBroker.processMessage).toHaveBeenCalledTimes(1);
  });
});
