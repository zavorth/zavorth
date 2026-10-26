import { TelegramPriorityCommandService } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramPriorityCommandService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramPriorityCommandService (agent-first slash only)', () => {
  function createService() {
    const deps = {
      opsController: {
        parseRuntimeMaintenanceCommand: jest.fn().mockReturnValue(null),
        handleChanges: jest.fn().mockResolvedValue(undefined),
        handleAutoRepair: jest.fn().mockResolvedValue(undefined),
        handleSelfUpdate: jest.fn().mockResolvedValue(undefined),
      },
      zavorthBridgeController: {
        parsePromptCommand: jest.fn().mockReturnValue(null),
        parseControlCommand: jest.fn().mockReturnValue(null),
        handlePrompt: jest.fn().mockResolvedValue(undefined),
        handleControl: jest.fn().mockResolvedValue(undefined),
        handleModelCommand: jest.fn().mockResolvedValue(undefined),
      },
      securityLock: {
        isLocked: jest.fn().mockReturnValue(false),
      },
    };

    return {
      deps,
      service: new TelegramPriorityCommandService(asPartial(deps)),
    };
  }

  it('ignores free text entirely (no NLU steal)', async () => {
    const { deps, service } = createService();
    const handled = await service.handle(asPartial({ reply: jest.fn() }), 'activate remote mode please');
    expect(handled).toBe(false);
    expect(deps.opsController.parseRuntimeMaintenanceCommand).not.toHaveBeenCalled();
  });

  it('blocks priority slash commands while the security lock is active', async () => {
    const { deps, service } = createService();
    deps.securityLock.isLocked.mockReturnValue(true);
    deps.opsController.parseRuntimeMaintenanceCommand.mockReturnValue({
      action: 'autorepair',
    });
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
    });

    const handled = await service.handle(ctx, '/autorepair');

    expect(handled).toBe(true);
    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('Zavorth locked');
    expect(deps.opsController.handleAutoRepair).not.toHaveBeenCalled();
  });

  it('maps autorepair maintenance flags to the legacy handler args', async () => {
    const { deps, service } = createService();
    deps.opsController.parseRuntimeMaintenanceCommand.mockReturnValue({
      action: 'autorepair',
      improve: true,
    });

    const handled = await service.handle(asPartial({ reply: jest.fn() }), '/autorepair improve');

    expect(handled).toBe(true);
    expect(deps.opsController.handleAutoRepair).toHaveBeenCalledWith(
      expect.anything(),
      'improve',
    );
  });

  it('keeps the priority command contract deterministic when parsers overlap', async () => {
    const { deps, service } = createService();
    // Both the maintenance parser and the bridge prompt parser claim the
    // token: the maintenance plane wins deterministically (checked first in
    // handle()), and the bridge handler is never reached.
    deps.opsController.parseRuntimeMaintenanceCommand.mockReturnValue({
      action: 'autorepair',
      force: true,
    });
    deps.zavorthBridgeController.parsePromptCommand.mockReturnValue({
      model: 'gemini',
      prompt: 'overlap',
    });

    const handled = await service.handle(asPartial({ reply: jest.fn() }), '/overlap');

    expect(handled).toBe(true);
    expect(deps.opsController.handleAutoRepair).toHaveBeenCalledWith(
      expect.anything(),
      'force',
    );
    expect(deps.zavorthBridgeController.handlePrompt).not.toHaveBeenCalled();
  });

  it('does not redirect raw free-text model phrases', async () => {
    const { deps, service } = createService();
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
    });

    const handled = await service.handle(ctx, 'use o modelo gemini 3 flash');

    expect(handled).toBe(false);
    expect(deps.zavorthBridgeController.handleModelCommand).not.toHaveBeenCalled();
  });
});
