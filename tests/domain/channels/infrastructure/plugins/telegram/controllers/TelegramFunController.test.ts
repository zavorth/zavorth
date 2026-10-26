import { TelegramFunController } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramFunController';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramFunController', () => {
  it('renders a joke flow with loading state and message edit', async () => {
    const funGamesService = asPartial({
      tellAJoke: jest.fn().mockResolvedValue('Piada final'),
    });
    const botApi = asPartial({
      editMessageText: jest.fn().mockResolvedValue(undefined),
    });
    const ctx = asPartial({
      chat: { id: 42 },
      message: { message_id: 10 },
      reply: jest.fn().mockResolvedValue({ message_id: 99 }),
    });

    const controller = new TelegramFunController(funGamesService, botApi);
    await controller.handle(ctx, '/joke');

    expect(ctx.reply).toHaveBeenCalledWith('Thinking of something mildly cursed and funny...');
    expect(funGamesService.tellAJoke).toHaveBeenCalledTimes(1);
    expect(botApi.editMessageText).toHaveBeenCalledWith(42, 99, 'Piada final', { parse_mode: 'Markdown' });
  });
});
