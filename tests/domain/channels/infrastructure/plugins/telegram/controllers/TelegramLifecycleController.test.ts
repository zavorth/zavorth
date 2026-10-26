import { TelegramLifecycleController } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramLifecycleController';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramLifecycleController', () => {
  it('registers the menu before polling', async () => {
    const logRepo = asPartial({
      log: jest.fn(),
    });
    const menuController = asPartial({
      registerTelegramMenu: jest.fn().mockResolvedValue(undefined),
    });
    const bot = asPartial({
      start: jest.fn().mockImplementation(async ({ onStart }: { onStart?: () => void }) => {
        onStart?.();
      }),
    });

    const controller = new TelegramLifecycleController({
      logRepo,
      menuController,
    });

    await controller.start(bot);

    expect(menuController.registerTelegramMenu).toHaveBeenCalled();
    expect(bot.start).toHaveBeenCalled();
  });

  it('resolves startup as soon as long polling fires onStart', async () => {
    const logRepo = asPartial({
      log: jest.fn(),
    });
    const menuController = asPartial({
      registerTelegramMenu: jest.fn().mockResolvedValue(undefined),
    });

    let capturedOnStart: (() => void) | null = null;
    const bot = asPartial({
      start: jest.fn().mockImplementation(async ({ onStart }: { onStart?: () => void }) => {
        capturedOnStart = onStart || null;
        await new Promise(() => undefined);
      }),
    });

    const controller = new TelegramLifecycleController({
      logRepo,
      menuController,
    });

    const startPromise = controller.start(bot);

    await new Promise((resolve) => setImmediate(resolve));
    expect(capturedOnStart).toBeInstanceOf(Function);

    capturedOnStart?.();

    await expect(startPromise).resolves.toBeUndefined();
  });
});
