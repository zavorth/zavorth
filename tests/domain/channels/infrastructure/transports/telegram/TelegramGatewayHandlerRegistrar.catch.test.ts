import { TelegramGatewayHandlerRegistrar } from '../../../../../../src/domain/channels/infrastructure/transports/telegram/TelegramGatewayHandlerRegistrar.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createRegistrarHarness() {
  const logRepo = { log: jest.fn() };
  const caught = { error: null as unknown, ctx: null as ContextLike | null };
  const bot = asPartial({
    api: { config: { use: jest.fn() } },
    use: jest.fn(),
    on: jest.fn(),
    catch: jest.fn((handler: (error: unknown, ctx?: ContextLike) => void) => {
      caught.handler = handler;
    }),
  });

  const registrar = new TelegramGatewayHandlerRegistrar({
    bot,
    logRepo,
    chatCleanup: { trackMessage: jest.fn() },
    groupEventController: asPartial({
      handleNewMembers: jest.fn(),
      handleLeftMember: jest.fn(),
      processAntiSpam: jest.fn(),
      processMessageFilter: jest.fn(),
      trackMessage: jest.fn(),
    }),
    mediaController: {
      handlePhoto: jest.fn(),
      handleVoice: jest.fn(),
      handleVideo: jest.fn(),
      handleDocument: jest.fn(),
    },
    callbackController: { handleCallback: jest.fn() },
    hostIdentityService: {},
    processTextMessage: jest.fn(),
    processGroupCommand: jest.fn(),
    canUseInteractiveGroupAi: jest.fn(),
  });

  registrar.registerHandlers();
  const handler = caught.handler;

  return {
    registrar,
    logRepo,
    bot,
    handler,
    invoke: (error: unknown, ctx?: ContextLike) => handler(error, ctx),
  };
}

type ContextLike = {
  chat?: { id: number | string };
  reply: jest.Mock;
};

describe('TelegramGatewayHandlerRegistrar.bot.catch — phase U4', () => {
  it('replies to the chat with composed copy when ctx.chat exists, never the raw message', async () => {
    const { invoke, logRepo } = createRegistrarHarness();
    const ctx: ContextLike = {
      chat: { id: 'chat-42' },
      reply: jest.fn().mockResolvedValue(undefined),
    };
    const rawMessage = 'connect ECONNREFUSED 127.0.0.1:4311 raw';
    const error = new Error(rawMessage);

    await invoke(error, ctx);

    expect(ctx.reply).toHaveBeenCalledTimes(1);
    const reply = String(ctx.reply.mock.calls[0][0]);
    expect(reply).toContain('What happened:');
    expect(reply).toContain('Likely cause:');
    expect(reply).toContain('Next step:');
    expect(reply).toMatch(/Reference: err_[0-9a-f]{8}/);
    // The raw caller message never reaches the chat (LEI ZERO).
    expect(reply).not.toContain(rawMessage);
    expect(reply).not.toContain('ECONNREFUSED');
    // The log repo keeps a diagnostic signal without the raw message.
    expect(logRepo.log).toHaveBeenCalled();
    const logged = String(logRepo.log.mock.calls[0][2]);
    expect(logged).not.toContain(rawMessage);
    expect(logged).not.toContain('ECONNREFUSED');
    expect(logged).toContain('class=');
  });

  it('does not reply and does not crash when there is no chat (update-less error)', async () => {
    const { invoke, logRepo } = createRegistrarHarness();

    await invoke(new Error('boom'), undefined);

    expect(logRepo.log).toHaveBeenCalled();
  });

  it('does not reply when ctx exists but has no chat', async () => {
    const { invoke } = createRegistrarHarness();
    const ctx: ContextLike = { reply: jest.fn().mockResolvedValue(undefined) };

    await invoke(new Error('boom'), ctx);

    expect(ctx.reply).not.toHaveBeenCalled();
  });
});
