import { SharedSurfaceRuntimeMaintenanceCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceRuntimeMaintenanceCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function buildCtx(rawText = '/changes') {
  return {
    platform: 'telegram',
    userId: 'telegram-user',
    chatId: 'telegram:chat-1',
    isGroup: false,
    rawText,
    reply: jest.fn(async () => undefined),
    editMessage: jest.fn(async () => undefined),
  };
}

function buildPack(overrides: Record<string, unknown> = {}): SharedSurfaceRuntimeMaintenanceCommandPack {
  return new SharedSurfaceRuntimeMaintenanceCommandPack({
    supervisedRuntimeService: asPartial({
      summarizeRecentChanges: jest.fn(() => 'Recent Zavorth changes'),
      requestReload: jest.fn(async () => ({
        accepted: true,
        summary: 'Reload supervisionado aceito.',
        requestId: 'reload-1',
      })),
    }),
    autoRepairService: asPartial({
      summarizeLastRun: jest.fn(() => 'Ultimo autoreparo: healthy.'),
      run: jest.fn(async () => ({
        success: true,
        status: 'dry_run',
        summary: 'Plano de autoreparo montado.',
        report: {},
      })),
    }),
    renderHelp: jest.fn(() => 'Zavorth operational help'),
    ...overrides,
  });
}

describe('SharedSurfaceRuntimeMaintenanceCommandPack', () => {
  it('renders recent changes through /changes', async () => {
    const summarizeRecentChanges = jest.fn(() => 'Recent Zavorth changes');
    const pack = buildPack({
      supervisedRuntimeService: asPartial({
        summarizeRecentChanges,
        requestReload: jest.fn(),
      }),
    });
    const ctx = buildCtx('/changes');

    const handled = await pack.maybeHandle(asPartial(ctx), '/changes', '');

    expect(handled).toBe(true);
    expect(summarizeRecentChanges).toHaveBeenCalledTimes(1);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Recent Zavorth changes'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('shared-runtime-changes'));
  });

  it('requests a forced reload through /selfupdate force', async () => {
    const requestReload = jest.fn(async () => ({
      accepted: true,
      summary: 'Reload supervisionado forcado aceito.',
      requestId: 'reload-1',
    }));
    const pack = buildPack({
      supervisedRuntimeService: asPartial({
        summarizeRecentChanges: jest.fn(),
        requestReload,
      }),
    });
    const ctx = buildCtx('/reload force');

    const handled = await pack.maybeHandle(asPartial(ctx), '/selfupdate', 'force');

    expect(handled).toBe(true);
    expect(requestReload).toHaveBeenCalledWith(
      expect.objectContaining({
        forceRestart: true,
        requestedBy: 'telegram-user',
        notifyChatId: 'telegram:chat-1',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Reload supervisionado forcado aceito.'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('shared-runtime-reload-reload-1'));
  });

  it('shows the last autorepair summary through /autorepair status', async () => {
    const summarizeLastRun = jest.fn(() => 'Ultimo autoreparo: healthy.');
    const pack = buildPack({
      autoRepairService: asPartial({
        summarizeLastRun,
        run: jest.fn(),
      }),
    });
    const ctx = buildCtx('/autorepair status');

    const handled = await pack.maybeHandle(asPartial(ctx), '/autorepair', 'status');

    expect(handled).toBe(true);
    expect(summarizeLastRun).toHaveBeenCalledTimes(1);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Ultimo autoreparo: healthy.'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('shared-autorepair-status'));
  });

  it('runs an autorepair dry run with the expected operator preface', async () => {
    const run = jest.fn(async () => ({
      success: true,
      status: 'dry_run',
      summary: 'Plano de autoreparo montado.',
      report: {},
    }));
    const pack = buildPack({
      autoRepairService: asPartial({
        summarizeLastRun: jest.fn(),
        run,
      }),
    });
    const ctx = buildCtx('/autorepair dryrun');

    const handled = await pack.maybeHandle(asPartial(ctx), '/autorepair', 'dryrun');

    expect(handled).toBe(true);
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        dryRun: true,
        force: false,
        goal: 'auto',
        requestedBy: 'telegram-user',
      }),
    );
    expect(ctx.reply).toHaveBeenNthCalledWith(1, 'Building a safe autorepair plan right now.');
    expect(ctx.reply).toHaveBeenNthCalledWith(2, expect.stringContaining('Plano de autoreparo montado.'));
    expect(ctx.reply).toHaveBeenNthCalledWith(2, expect.stringContaining('shared-autorepair-dry_run'));
  });

  it('handles natural runtime maintenance intents through the same pack', async () => {
    const requestReload = jest.fn(async () => ({
      accepted: true,
      summary: 'Reload natural aceito.',
      requestId: 'reload-natural',
    }));
    const pack = buildPack({
      supervisedRuntimeService: asPartial({
        summarizeRecentChanges: jest.fn(),
        requestReload,
      }),
    });
    const ctx = buildCtx('reinicie o zavorth');

    await pack.handleRuntimeMaintenanceIntent(asPartial(ctx), {
      action: 'reload',
      force: true,
      dryRun: false,
      improve: false,
    });

    expect(requestReload).toHaveBeenCalledWith(
      expect.objectContaining({
        forceRestart: true,
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Reload natural aceito.'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('shared-runtime-reload-reload-natural'));
  });

  it('ignores unrelated commands', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/platform');

    const handled = await pack.maybeHandle(asPartial(ctx), '/platform', '');

    expect(handled).toBe(false);
    expect(ctx.reply).not.toHaveBeenCalled();
  });
});
