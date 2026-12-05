import { SharedSurfaceCommandService } from '../../../src/domain/workspace/application/SharedSurfaceCommandService.js';
import { ZavorthSmartCommandSurfaceService } from '../../../src/domain/surface/application/ZavorthSmartCommandSurfaceService.js';
import { config } from '../../../src/shared/config/index';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SharedSurfaceCommandService', () => {
  const originalProvider = config.llmProvider;
  const originalGeminiProviderSettings = config.providers.gemini;
  const hadGeminiProviderSettings = Object.prototype.hasOwnProperty.call(config.providers, 'gemini');
  const originalOpenAiKey = config.openaiApiKey;
  const originalOpenRouterKey = config.openRouterApiKey;
  const originalTelegramUserRoles = config.telegramUserRoles;
  const originalSelfmodPolicy = config.zavorthSelfmodPolicy;

  let smartCommandSurfaceSpy: jest.SpyInstance;

  beforeEach(() => {
    smartCommandSurfaceSpy = jest
      .spyOn(ZavorthSmartCommandSurfaceService.prototype, 'canHandle')
      .mockReturnValue(false);
  });

  afterEach(() => {
    smartCommandSurfaceSpy.mockRestore();
    (asPartial(config)).llmProvider = originalProvider;
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    (asPartial(config)).openaiApiKey = originalOpenAiKey;
    (asPartial(config)).openRouterApiKey = originalOpenRouterKey;
    (asPartial(config)).telegramUserRoles = originalTelegramUserRoles;
    (asPartial(config)).zavorthSelfmodPolicy = originalSelfmodPolicy;
  });

  it('supports /channels doctor actions through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/channels doctor discord',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const execute = jest.fn(async () => ({
      ok: true,
      status: 'applied',
      channelId: 'discord',
      actionId: 'doctor',
      generatedAt: '2026-04-14T12:00:00.000Z',
      summary: 'Doctor de Discord preparado.',
      details: ['Doctor ran cleanly.'],
      selected: null,
      loginQr: null,
      snapshot: {
        selected: null,
        narrative: {
          operatorSummary: 'Discord doctor ready.',
          nextAction: 'Review doctor output.',
        },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      channelActionService: asPartial({ execute }),
      channelMeshService: asPartial({
        buildSnapshot: jest.fn(),
        renderReport: jest.fn(),
      }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'discord',
        actionId: 'doctor',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Doctor de Discord preparado.'));
  });

  it('does not keyword-route free-text channel mesh conversation (agent-first purity)', async () => {
    const phrases = [
      'qual canal fica melhor para trabalho',
      'vai com o recomendado',
      'me mostre as opcoes de canal antes de conectar',
      'na verdade o Slack',
      'faz os dois',
    ];
    const buildTurn = jest.fn(async () => ({ naturalReply: 'ok' }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      naturalChannelSetupTurnService: asPartial({ buildTurn }),
      channelActionService: asPartial({ execute: jest.fn() }),
      integrationHubService: asPartial({
        buildIntegrationSnapshot: jest.fn(() => null),
      }),
    });

    for (const rawText of phrases) {
      const ctx = {
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
        isGroup: false,
        rawText,
        reply: jest.fn(async () => undefined),
        editMessage: jest.fn(async () => undefined),
      };
      expect(await service.maybeHandle(asPartial(ctx))).toBe(false);
      expect(ctx.reply).not.toHaveBeenCalled();
    }
    expect(buildTurn).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text plugin requests (agent-first purity)', async () => {
    const phrases = [
      'instale o plugin openrouter',
      'me mostre as opcoes de plugin antes de instalar',
      'qual plugin fica melhor para llm',
      'vai com o recomendado',
      'na verdade o OpenRouter',
      'faz os dois',
    ];
    const pluginActionService = { execute: jest.fn() };
    const pluginRegistryService = {
      renderCatalogReport: jest.fn(() => 'Plugin plane'),
      buildSnapshot: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      pluginActionService: asPartial(pluginActionService),
      pluginRegistryService: asPartial(pluginRegistryService),
    });

    for (const rawText of phrases) {
      const ctx = {
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
        isGroup: false,
        rawText,
        reply: jest.fn(async () => undefined),
        editMessage: jest.fn(async () => undefined),
      };
      expect(await service.maybeHandle(asPartial(ctx))).toBe(false);
      expect(ctx.reply).not.toHaveBeenCalled();
    }
    expect(pluginActionService.execute).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text transport requests (agent-first purity)', async () => {
    const phrases = [
      'repare o transporte do discord',
      'me mostre as opcoes de transporte antes de subir',
      'qual transporte fica melhor para remoto',
      'vai com o recomendado',
      'na verdade o node host',
      'faz os dois',
    ];
    const remoteTransportActionService = { execute: jest.fn() };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      remoteTransportActionService: asPartial(remoteTransportActionService),
    });

    for (const rawText of phrases) {
      const ctx = {
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
        isGroup: false,
        rawText,
        reply: jest.fn(async () => undefined),
        editMessage: jest.fn(async () => undefined),
      };
      expect(await service.maybeHandle(asPartial(ctx))).toBe(false);
      expect(ctx.reply).not.toHaveBeenCalled();
    }
    expect(remoteTransportActionService.execute).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text node pairing requests (agent-first purity)', async () => {
    const phrases = [
      'quero parear um node desktop',
      'me mostre as opcoes de node antes de parear',
      'qual node fica melhor para desktop visual',
      'vai com o recomendado',
      'na verdade o mobile',
      'faz os dois',
    ];
    const sessionNodeService = {
      preparePairing: jest.fn(),
      renderReport: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      sessionNodeService: asPartial(sessionNodeService),
    });

    for (const rawText of phrases) {
      const ctx = {
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
        isGroup: false,
        rawText,
        reply: jest.fn(async () => undefined),
        editMessage: jest.fn(async () => undefined),
      };
      expect(await service.maybeHandle(asPartial(ctx))).toBe(false);
      expect(ctx.reply).not.toHaveBeenCalled();
    }
  });

  it('does not keyword-route free-text session and memory plane requests (agent-first purity)', async () => {
    const phrases = [
      'mostre minhas sessoes',
      'quero ver o replay da sessao web:session-9',
      'mande continue o plano para a sessao web:session-2',
      'mostre a memory plane',
    ];
    const sessionPlaneService = {
      renderReport: jest.fn(),
      buildSnapshot: jest.fn(),
    };
    const layeredMemoryService = {
      buildStatus: jest.fn(),
      search: jest.fn(),
      readProcedures: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      sessionPlaneService: asPartial(sessionPlaneService),
      layeredMemoryService: asPartial(layeredMemoryService),
    });

    for (const rawText of phrases) {
      const ctx = {
        platform: 'telegram',
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
        isGroup: false,
        rawText,
        reply: jest.fn(async () => undefined),
        editMessage: jest.fn(async () => undefined),
      };
      expect(await service.maybeHandle(asPartial(ctx))).toBe(false);
      expect(ctx.reply).not.toHaveBeenCalled();
    }
    expect(sessionPlaneService.renderReport).not.toHaveBeenCalled();
    expect(layeredMemoryService.buildStatus).not.toHaveBeenCalled();
  });
});
