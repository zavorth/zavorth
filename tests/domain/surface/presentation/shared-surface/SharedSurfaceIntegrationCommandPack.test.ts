import { SharedSurfaceIntegrationCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceIntegrationCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SharedSurfaceIntegrationCommandPack', () => {
  it('routes /plugins actions through the extracted pack', async () => {
    const pluginActionService = {
      execute: jest.fn(async () => ({
        summary: 'OpenRouter marcado como trusted.',
        details: ['Nenhum segredo foi alterado.'],
        snapshot: {
          narrative: {
            operatorSummary: '1 registrado e 1 trusted.',
          },
        },
      })),
    };
    const pack = new SharedSurfaceIntegrationCommandPack({
      channelActionService: asPartial({ execute: jest.fn() }),
      channelMeshService: asPartial({ renderReport: jest.fn() }),
      pluginActionService: asPartial(pluginActionService),
      pluginRegistryService: asPartial({ renderCatalogReport: jest.fn() }),
      remoteTransportActionService: asPartial({ execute: jest.fn() }),
      remoteTransportService: asPartial({ buildSnapshot: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/plugins trust openrouter',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    const handled = await pack.maybeHandle(asPartial(ctx), '/plugins', 'trust openrouter');

    expect(handled).toBe(true);
    expect(pluginActionService.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        pluginId: 'openrouter',
        actionId: 'trust',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('OpenRouter marcado como trusted.'));
  });

  it('uses the late-bound channel action service after rebind', async () => {
    const initialChannelActionService = {
      execute: jest.fn(async () => ({
        summary: 'old',
        details: [],
        snapshot: { narrative: { operatorSummary: 'old summary' } },
      })),
    };
    const reboundChannelActionService = {
      execute: jest.fn(async () => ({
        summary: 'Teste de broadcast enviado para Discord.',
        details: ['Recipientes previstos: 1.'],
        snapshot: {
          narrative: {
            operatorSummary: '1 canal pronto.',
          },
        },
      })),
    };
    const pack = new SharedSurfaceIntegrationCommandPack({
      channelActionService: asPartial(initialChannelActionService),
      channelMeshService: asPartial({ renderReport: jest.fn() }),
      pluginActionService: asPartial({ execute: jest.fn() }),
      pluginRegistryService: asPartial({ renderCatalogReport: jest.fn() }),
      remoteTransportActionService: asPartial({ execute: jest.fn() }),
      remoteTransportService: asPartial({ buildSnapshot: jest.fn() }),
    });
    pack.setChannelActionService(asPartial(reboundChannelActionService));
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/channels broadcast-test discord',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    const handled = await pack.maybeHandle(asPartial(ctx), '/channels', 'broadcast-test discord');

    expect(handled).toBe(true);
    expect(initialChannelActionService.execute).not.toHaveBeenCalled();
    expect(reboundChannelActionService.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'discord',
        actionId: 'broadcast-test',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Teste de broadcast enviado para Discord.'));
  });

  it('routes /channels policy-reload through the existing channel action service', async () => {
    const channelActionService = {
      execute: jest.fn(async () => ({
        summary: 'Policy de Telegram recarregada sem reiniciar gateways ativos.',
        details: ['Canais alterados: telegram.'],
        snapshot: {
          narrative: {
            operatorSummary: '1 canal pronto.',
          },
        },
      })),
    };
    const pack = new SharedSurfaceIntegrationCommandPack({
      channelActionService: asPartial(channelActionService),
      channelMeshService: asPartial({ renderReport: jest.fn() }),
      pluginActionService: asPartial({ execute: jest.fn() }),
      pluginRegistryService: asPartial({ renderCatalogReport: jest.fn() }),
      remoteTransportActionService: asPartial({ execute: jest.fn() }),
      remoteTransportService: asPartial({ buildSnapshot: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/channels policy-reload telegram',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    const handled = await pack.maybeHandle(asPartial(ctx), '/channels', 'policy-reload telegram');

    expect(handled).toBe(true);
    expect(channelActionService.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'telegram',
        actionId: 'policy-reload',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('sem reiniciar gateways ativos'));
  });

  it('renders the transport report through the extracted pack', async () => {
    const remoteTransportService = {
      buildSnapshot: jest.fn(() => ({
        summary: {
          total: 4,
          ready: 2,
          partial: 1,
          disabled: 0,
          live: 2,
          reachable: 1,
          attentionRequired: 1,
          pendingWork: 2,
        },
        selected: {
          id: 'node-host',
          label: 'Node host transport',
          kind: 'node-host',
          transport: 'node-mesh-heartbeat',
          readiness: 'partial',
          endpoint: null,
          operatorSummary: 'Node pareado aguardando heartbeat.',
          telemetry: {
            updatedAt: '2026-04-02T11:59:00.000Z',
            pendingWork: 2,
            lastError: null,
            statusLine: 'Node offline aguardando heartbeat.',
          },
          details: ['Pareados: 1.'],
        },
        suggestedActions: [
          {
            label: 'Preparar node host',
            command: '/nodepair headless',
          },
        ],
        narrative: {
          headline: 'Zavorth expoe 4 transporte(s) remoto(s) no plano atual.',
          operatorSummary: '2 pronto(s), 1 em preparo e 0 desativado(s).',
        },
      })),
    };
    const pack = new SharedSurfaceIntegrationCommandPack({
      channelActionService: asPartial({ execute: jest.fn() }),
      channelMeshService: asPartial({ renderReport: jest.fn() }),
      pluginActionService: asPartial({ execute: jest.fn() }),
      pluginRegistryService: asPartial({ renderCatalogReport: jest.fn() }),
      remoteTransportActionService: asPartial({ execute: jest.fn() }),
      remoteTransportService: asPartial(remoteTransportService),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/transports node-host',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    const handled = await pack.maybeHandle(asPartial(ctx), '/transports', 'node-host');

    expect(handled).toBe(true);
    expect(remoteTransportService.buildSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedId: 'node-host',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth Remote Transport Plane'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Node host transport'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('/nodepair headless'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Telemetry:'));
  });
});
