import { TelegramSchedulerBootstrap } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramSchedulerSupport';
import { SmartOutputService } from '../../../../../../src/domain/channels/infrastructure/telegram/presentation/SmartOutputService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function buildEngine() {
  let channelDispatcher: ((command: string, userId: string) => Promise<void>) | null = null;
  const engine = asPartial({
    registerDeliveryDispatcher: jest.fn((_delivery: string, dispatcher: (command: string, userId: string) => Promise<void>) => {
      channelDispatcher = dispatcher;
    }),
    isTicking: jest.fn().mockReturnValue(false),
    start: jest.fn(),
  });
  return { engine, channelDispatcher: () => channelDispatcher };
}

describe('TelegramSchedulerBootstrap', () => {
  it('binds the canonical engine and routes scheduled replies back to the bot', async () => {
    const { engine, channelDispatcher } = buildEngine();
    const botApi = {
      sendMessage: jest.fn().mockResolvedValue(undefined),
    };
    const processTextMessage = jest.fn(async (ctx: unknown, text: string) => {
      expect(text).toBe('/wsl status');
      await ctx.reply('ok');
    });
    const onReady = jest.fn();
    const bootstrap = new TelegramSchedulerBootstrap({
      botApi,
      processTextMessage,
      onReady,
      allowedUserIds: ['99'],
      resolveEngine: () => engine,
      logger: { error: jest.fn() },
    });

    await bootstrap.init();
    expect(onReady).toHaveBeenCalledWith(engine);
    // The bot never starts its own ticking engine; it registers a dispatch
    // path and (when nothing else ticks) nudges the canonical one.
    expect(engine.registerDeliveryDispatcher).toHaveBeenCalledWith('telegram', expect.any(Function));
    expect(engine.start).toHaveBeenCalledWith(null);

    await channelDispatcher()!('/wsl status', '42');

    expect(processTextMessage).toHaveBeenCalled();
    // Scheduled replies route to the canonical actor, not the allowlist fallback.
    expect(botApi.sendMessage).toHaveBeenCalledWith('42', '[SCHEDULED]\nok', {
      parse_mode: 'Markdown',
    });
  });

  it('does not nudge the engine when a surface is already ticking', async () => {
    const { engine } = buildEngine();
    (engine.isTicking as ReturnType<typeof jest.fn>).mockReturnValue(true);

    const bootstrap = new TelegramSchedulerBootstrap({
      botApi: { sendMessage: jest.fn() },
      processTextMessage: jest.fn(),
      onReady: jest.fn(),
      resolveEngine: () => engine,
      logger: { error: jest.fn() },
    });

    await bootstrap.init();

    expect(engine.start).not.toHaveBeenCalled();
  });

  it('supports long scheduled replies through document fallback', async () => {
    const { engine, channelDispatcher } = buildEngine();
    const botApi = {
      sendMessage: jest.fn().mockResolvedValue(undefined),
      sendDocument: jest.fn().mockResolvedValue(undefined),
    };
    const processTextMessage = jest.fn(async (ctx: unknown) => {
      await SmartOutputService.reply(ctx, 'B'.repeat(6000), { includeDeleteAction: false });
    });
    const bootstrap = new TelegramSchedulerBootstrap({
      botApi,
      processTextMessage,
      onReady: jest.fn(),
      allowedUserIds: ['99'],
      resolveEngine: () => engine,
      logger: { error: jest.fn() },
    });

    await bootstrap.init();
    await channelDispatcher()!('/task teste', '42');

    expect(botApi.sendDocument).toHaveBeenCalled();
  }, 15000);
});
