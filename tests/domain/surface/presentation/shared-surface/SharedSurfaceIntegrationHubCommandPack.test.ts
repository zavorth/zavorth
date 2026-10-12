import { SharedSurfaceIntegrationHubCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceIntegrationHubCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function buildCtx(rawText = '/integrations') {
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

function buildPack(overrides: Record<string, unknown> = {}): SharedSurfaceIntegrationHubCommandPack {
  return new SharedSurfaceIntegrationHubCommandPack({
    integrationHubService: asPartial({
      renderCatalogReport: jest.fn(() => 'Zavorth integration catalog'),
      renderManifestReport: jest.fn(() => 'Manifesto da integracao Discord'),
      renderConnectReport: jest.fn(() => 'Conexao guiada com Discord'),
    }),
    ...overrides,
  });
}

describe('SharedSurfaceIntegrationHubCommandPack', () => {
  it('renders the integrations catalog without arguments', async () => {
    const renderCatalogReport = jest.fn(() => 'Zavorth integration catalog');
    const pack = buildPack({
      integrationHubService: asPartial({
        renderCatalogReport,
        renderManifestReport: jest.fn(),
        renderConnectReport: jest.fn(),
      }),
    });
    const ctx = buildCtx('/integrations');

    const handled = await pack.maybeHandle(asPartial(ctx), '/integrations', '');

    expect(handled).toBe(true);
    expect(renderCatalogReport).toHaveBeenCalledTimes(1);
    expect(ctx.reply).toHaveBeenCalledWith('Zavorth integration catalog');
  });

  it('renders an integration manifest when a target is provided', async () => {
    const renderManifestReport = jest.fn(() => 'Manifesto da integracao Discord');
    const pack = buildPack({
      integrationHubService: asPartial({
        renderCatalogReport: jest.fn(),
        renderManifestReport,
        renderConnectReport: jest.fn(),
      }),
    });
    const ctx = buildCtx('/integrations discord');

    const handled = await pack.maybeHandle(asPartial(ctx), '/integrations', 'discord');

    expect(handled).toBe(true);
    expect(renderManifestReport).toHaveBeenCalledWith('discord');
    expect(ctx.reply).toHaveBeenCalledWith('Manifesto da integracao Discord');
  });

  it('starts a guided connection with an explicit mode', async () => {
    const renderConnectReport = jest.fn(() => 'Conexao guiada com Discord');
    const pack = buildPack({
      integrationHubService: asPartial({
        renderCatalogReport: jest.fn(),
        renderManifestReport: jest.fn(),
        renderConnectReport,
      }),
    });
    const ctx = buildCtx('/connect discord docker');

    const handled = await pack.maybeHandle(asPartial(ctx), '/connect', 'discord docker');

    expect(handled).toBe(true);
    expect(renderConnectReport).toHaveBeenCalledWith({
      requestedId: 'discord',
      requestedBy: 'telegram-user',
      selectedMode: 'docker',
      persist: true,
    });
    expect(ctx.reply).toHaveBeenCalledWith('Conexao guiada com Discord');
  });

  it('shows usage when /connect has no integration target', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/connect');

    const handled = await pack.maybeHandle(asPartial(ctx), '/connect', '');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(
      'Use /connect <integration>. Examples: /connect discord, /connect slack, /connect whatsapp, /connect openrouter.',
    );
  });

  it('ignores unrelated commands', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/changes');

    const handled = await pack.maybeHandle(asPartial(ctx), '/changes', '');

    expect(handled).toBe(false);
    expect(ctx.reply).not.toHaveBeenCalled();
  });
});
