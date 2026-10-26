import { TelegramMenuController } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramMenuController';

interface MockTelegramApi {
  setMyCommands?: jest.Mock;
}

interface MockContext {
  reply: jest.Mock;
}

describe('TelegramMenuController', () => {
  it('keeps help natural-first with short human menu', () => {
    const controller = new TelegramMenuController({ api: {} } as unknown as { api: MockTelegramApi });
    const help = controller.getHelpText();

    expect(help).toMatch(/Talk normally first/i);
    expect(help).toMatch(/texto livre|free text/i);
    expect(help).toMatch(/what can you do/i);
    expect(help).toMatch(/what did you learn/i);
    expect(help).toMatch(/undo learning/i);
    expect(help).toContain('/status');
    expect(help).toContain('/help');
    expect(help).toMatch(/\/zavorthControl|\/dashboard/);
    expect(help).toContain('/commands');
    expect(help).toMatch(/anyone digest|zavorth learn/);
    expect(help).toMatch(/help advanced/i);
    // Ops jargon out of default help
    expect(help).not.toContain('/swarm');
    expect(help).not.toContain('/setupagent');
    expect(help).not.toContain('/watchmode');
    expect(help).not.toContain('/miniapp');
  });

  it('registers private and group command menus (max 8 human-first)', async () => {
    const setMyCommands = jest.fn().mockResolvedValue(undefined);
    const controller = new TelegramMenuController({
      api: { setMyCommands },
    } as unknown as { api: MockTelegramApi });

    await controller.registerTelegramMenu();

    expect(setMyCommands).toHaveBeenCalledTimes(3);
    expect(setMyCommands.mock.calls[1][1]).toEqual({ scope: { type: 'all_private_chats' } });
    expect(setMyCommands.mock.calls[2][1]).toEqual({ scope: { type: 'all_group_chats' } });
    expect(setMyCommands.mock.calls[1][0].length).toBeLessThanOrEqual(8);
    expect(setMyCommands.mock.calls[2][0].length).toBeLessThanOrEqual(8);
    expect(setMyCommands.mock.calls[1][0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ command: 'help' }),
        expect.objectContaining({ command: 'status' }),
        expect.objectContaining({ command: 'zavorthControl' }),
        expect.objectContaining({ command: 'commands' }),
        expect.objectContaining({ command: 'perm' }),
        expect.objectContaining({ command: 'trust' }),
        expect.objectContaining({ command: 'lock' }),
      ]),
    );
    // Platform slash stays out of the native menu
    expect(setMyCommands.mock.calls[1][0]).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ command: 'setupagent' }),
        expect.objectContaining({ command: 'plan' }),
        expect.objectContaining({ command: 'swarm' }),
        expect.objectContaining({ command: 'automations' }),
        expect.objectContaining({ command: 'watchmode' }),
        expect.objectContaining({ command: 'channels' }),
        expect.objectContaining({ command: 'echoapprovals' }),
        expect.objectContaining({ command: 'ban' }),
      ]),
    );
    expect(setMyCommands.mock.calls[2][0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ command: 'help' }),
        expect.objectContaining({ command: 'status' }),
        expect.objectContaining({ command: 'ban' }),
        expect.objectContaining({ command: 'warn' }),
      ]),
    );
    expect(setMyCommands.mock.calls[2][0]).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ command: 'swarm' }),
        expect.objectContaining({ command: 'plan' }),
      ]),
    );
  });

  it('renders /help through the shared Surface Response Telegram renderer', async () => {
    const controller = new TelegramMenuController({ api: {} } as unknown as { api: MockTelegramApi });
    const ctx: MockContext = {
      reply: jest.fn().mockResolvedValue(undefined),
    };

    await controller.renderHelpCard(ctx as unknown as Parameters<typeof controller.renderHelpCard>[0]);

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toMatch(
      /Zavorth - (Quick Guide|Guia rapido)/,
    );
    expect(ctx.reply.mock.calls[0][0]).toMatch(/Talk normally first/i);
    expect(ctx.reply.mock.calls[0][1]).not.toHaveProperty('parse_mode');
    expect(ctx.reply.mock.calls[0][1].reply_markup.inline_keyboard.flat()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        text: expect.stringMatching(/Status/i),
        callback_data: 'hub:action:status',
      }),
      expect.objectContaining({
        text: expect.stringMatching(/Comandos|Commands/i),
        callback_data: '/commands',
      }),
    ]));
  });
});
