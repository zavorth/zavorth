import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../../../../src/shared/config/index';
import { ProviderControlPlaneService } from '../../../../../src/domain/providers/application/services/ProviderControlPlaneService';


describe('ProviderControlPlaneService', () => {
  const originalProvider = config.llmProvider;
  const originalGeminiModel = config.geminiModel;
  const originalGemmaModel = config.gemmaModel;
  const originalOpenAiKey = config.openaiApiKey;
  const originalMiniMaxKey = config.minimaxApiKey;
  const originalMiniMaxModel = config.minimaxModel;
  const originalAIGatewayBaseUrl = config.AIGatewayBaseUrl;
  const originalAIGatewayUpstreamBaseUrl = config.AIGatewayUpstreamBaseUrl;
  const originalAIGatewayGatewayStatusFile = config.AIGatewayGatewayStatusFile;
  const originalAIGatewayGatewayEnabled = config.zavorthAIGatewayGatewayEnabled;
  const originalGeminiProviderSettings = config.providers.gemini;
  const hadGeminiProviderSettings = Object.prototype.hasOwnProperty.call(config.providers, 'gemini');
  const originalModelSelectionFamilyId = config.modelSelectionFamilyId;
  const originalModelSelectionRouteId = config.modelSelectionRouteId;
  const originalModelSelectionModelId = config.modelSelectionModelId;
  const envKeyNames = [
    'OPENAI_API_KEY',
    'MINIMAX_API_KEY',
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
  ] as const;
  const savedEnv = new Map<string, string | undefined>(envKeyNames.map((name) => [name, process.env[name]]));
  const tempDirs: string[] = [];

  beforeEach(() => {
    for (const name of envKeyNames) {
      delete process.env[name];
    }
  });

  afterEach(() => {
    config.llmProvider = originalProvider;
    config.geminiModel = originalGeminiModel;
    config.gemmaModel = originalGemmaModel;
    config.openaiApiKey = originalOpenAiKey;
    config.minimaxApiKey = originalMiniMaxKey;
    config.minimaxModel = originalMiniMaxModel;
    config.AIGatewayBaseUrl = originalAIGatewayBaseUrl;
    config.AIGatewayUpstreamBaseUrl = originalAIGatewayUpstreamBaseUrl;
    config.AIGatewayGatewayStatusFile = originalAIGatewayGatewayStatusFile;
    config.zavorthAIGatewayGatewayEnabled = originalAIGatewayGatewayEnabled;
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    config.modelSelectionFamilyId = originalModelSelectionFamilyId;
    config.modelSelectionRouteId = originalModelSelectionRouteId;
    config.modelSelectionModelId = originalModelSelectionModelId;
    for (const [name, value] of savedEnv) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  it('resolves the puter alias to the qwen provider', () => {
    const service = new ProviderControlPlaneService({
      clearProviderCache: jest.fn(),
    });

    const selection = service.resolveSelection('puter');

    expect(selection).toEqual(expect.objectContaining({
      selectionKind: 'provider',
      effectiveProviderName: 'qwen',
      replyLabel: 'Qwen via Puter',
    }));
  });

  it('resolves Gemma as a Gemini-hosted model selection', () => {
    config.gemmaModel = 'gemma-2-27b-it';
    const service = new ProviderControlPlaneService({
      clearProviderCache: jest.fn(),
    });

    const selection = service.resolveSelection('gemma');

    expect(selection).toEqual(expect.objectContaining({
      selectionKind: 'model',
      effectiveProviderName: 'gemini',
      modelName: 'gemma-2-27b-it',
    }));
  });

  it('recommends the coding profile for code review flows', () => {
    config.llmProvider = 'openai';
    config.openaiApiKey = 'test-openai-key';
    process.env.OPENAI_API_KEY = 'test-openai-key';
    config.AIGatewayBaseUrl = '';
    config.zavorthAIGatewayGatewayEnabled = false;
    const service = new ProviderControlPlaneService({
      clearProviderCache: jest.fn(),
    });

    const recommendation = service.recommendProfileForTask('code', 'review');

    expect(recommendation.profile.id).toBe('coding');
    expect(recommendation.strategy.providerName).toBe('openai');
    expect(recommendation.selectedModelProfile).toEqual(expect.objectContaining({
      providerName: 'openai',
      routeId: 'openai',
    }));
    expect(recommendation.selectionExplanation?.join(' ')).toContain('Selected family');
  });

  it('resolves SelectedModelProfile from explicit family, route and model config', () => {
    config.openaiApiKey = 'test-openai-key';
    process.env.OPENAI_API_KEY = 'test-openai-key';
    config.modelSelectionFamilyId = 'openai';
    config.modelSelectionRouteId = 'openai';
    config.modelSelectionModelId = 'gpt-4o';
    const service = new ProviderControlPlaneService({
      clearProviderCache: jest.fn(),
    });

    const selection = service.resolveSelectedModelProfile({
      includeAdvanced: true,
      fallbackOrder: ['gemini'],
    });

    expect(selection.primary).toEqual(expect.objectContaining({
      familyId: 'openai',
      routeId: 'openai',
      providerName: 'openai',
      modelName: 'gpt-4o',
    }));
    expect(selection.compatibility).toEqual(expect.objectContaining({
      providerName: 'openai',
      modelName: 'gpt-4o',
    }));
    expect(selection.explanation.join(' ')).toContain('Selected route');
  });

  it('marks Gemma as pending config when Gemini credentials are missing', () => {
    config.providers.gemini = { apiKey: '', keyPool: [], baseUrl: '', extra: {} };
    const envKeyNames = ['GEMINI_API_KEY', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3', 'GEMINI_API_KEY_4', 'GEMINI_API_KEY_5'];
    const savedEnv = new Map<string, string | undefined>(envKeyNames.map((name) => [name, process.env[name]]));
    for (const name of envKeyNames) {
      delete process.env[name];
    }
    try {
      const service = new ProviderControlPlaneService({
        clearProviderCache: jest.fn(),
      });

      const gemma = service.listProviders().find((entry) => entry.id === 'gemma');

      expect(gemma).toEqual(expect.objectContaining({
        readiness: 'needs_config',
        issue: expect.stringContaining('GEMINI_API_KEY'),
      }));
    } finally {
      for (const [name, value] of savedEnv) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
    }
  });

  it('lists MiniMax as a ready optional provider when MINIMAX_API_KEY exists', () => {
    config.minimaxApiKey = 'minimax-key';
    config.minimaxModel = 'MiniMax-M2.7';
    process.env.MINIMAX_API_KEY = 'minimax-key';
    const service = new ProviderControlPlaneService({
      clearProviderCache: jest.fn(),
    });

    const minimax = service.listProviders().find((entry) => entry.id === 'minimax');

    expect(minimax).toEqual(expect.objectContaining({
      readiness: 'ready',
      ready: true,
      currentModel: 'MiniMax-M2.7',
    }));
    expect(service.resolveSelection('minimax')).toEqual(expect.objectContaining({
      effectiveProviderName: 'minimax',
      selectionKind: 'provider',
    }));
  });

  it('applies a profile using the first ready provider in its preferred order', () => {
    config.llmProvider = 'gemini';
    config.providers.gemini = {
      apiKey: 'gemini-key',
      keyPool: ['gemini-key'],
      baseUrl: '',
      extra: {},
    };
    config.openaiApiKey = 'test-openai-key';
    process.env.OPENAI_API_KEY = 'test-openai-key';
    config.AIGatewayBaseUrl = '';
    config.zavorthAIGatewayGatewayEnabled = false;
    const clearProviderCache = jest.fn();
    const service = new ProviderControlPlaneService({
      clearProviderCache,
    });

    const applied = service.applyProfileSelection('coding');

    expect(applied.profile.id).toBe('coding');
    expect(applied.target.id).toBe('openai');
    expect(config.llmProvider).toBe('openai');
    expect(clearProviderCache).toHaveBeenCalled();
  });

  it('marks AIGateway as ready when the Zavorth-owned gateway status is healthy', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-provider-AIGateway-'));
    tempDirs.push(root);
    config.AIGatewayBaseUrl = 'http://127.0.0.1:21128/v1';
    config.AIGatewayUpstreamBaseUrl = 'http://127.0.0.1:20128/v1';
    config.zavorthAIGatewayGatewayEnabled = true;
    config.AIGatewayGatewayStatusFile = path.join(root, 'ai-gateway.json');
    fs.writeFileSync(
      config.AIGatewayGatewayStatusFile,
      JSON.stringify({
        enabled: true,
        ready: true,
        running: true,
        pid: 4512,
        host: '127.0.0.1',
        port: 21128,
        baseUrl: 'http://127.0.0.1:21128/v1',
        upstreamBaseUrl: 'http://127.0.0.1:20128/v1',
        localOnly: true,
        overlayFile: 'C:/repo/config/AIGateway-overlay.json',
        checkedAt: '2026-04-04T16:00:00.000Z',
        message: 'Gateway proprio do AIGateway ativo.',
      }),
      'utf8',
    );

    const service = new ProviderControlPlaneService({
      clearProviderCache: jest.fn(),
    });

    const AIGateway = service.listProviders({ includeAdvanced: true }).find((entry) => entry.id === 'AIGateway');
    const AIGatewayRoute = service.resolveAccessRoutes({ includeAdvanced: true }).routes.find((entry) => entry.id === 'AIGateway');

    expect(AIGateway).toEqual(expect.objectContaining({
      readiness: 'ready',
      ready: true,
      issue: null,
    }));
    expect(AIGatewayRoute).toEqual(expect.objectContaining({
      readinessCode: 'ready',
      routeClass: 'gateway',
      health: expect.objectContaining({
        status: 'healthy',
      }),
    }));
  });
});
