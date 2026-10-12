import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../../../../src/config/index';
import { ProviderControlPlaneService } from '../../../../../src/domain/providers/application/services/ProviderControlPlaneService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ProviderControlPlaneService', () => {
  const originalProvider = config.llmProvider;
  const originalGeminiModel = config.geminiModel;
  const originalGemmaModel = config.gemmaModel;
  const originalOpenAiKey = config.openaiApiKey;
  const originalMiniMaxKey = (asPartial(config)).minimaxApiKey;
  const originalMiniMaxModel = (asPartial(config)).minimaxModel;
  const originalAIGatewayBaseUrl = config.AIGatewayBaseUrl;
  const originalAIGatewayUpstreamBaseUrl = config.AIGatewayUpstreamBaseUrl;
  const originalAIGatewayGatewayStatusFile = config.AIGatewayGatewayStatusFile;
  const originalAIGatewayGatewayEnabled = config.zavorthAIGatewayGatewayEnabled;
  const originalGeminiKeys = [...config.geminiApiKeys];
  const originalGeminiApiKey = config.geminiApiKey;
  const originalModelSelectionFamilyId = (asPartial(config)).modelSelectionFamilyId;
  const originalModelSelectionRouteId = (asPartial(config)).modelSelectionRouteId;
  const originalModelSelectionModelId = (asPartial(config)).modelSelectionModelId;
  const tempDirs: string[] = [];

  afterEach(() => {
    (asPartial(config)).llmProvider = originalProvider;
    (asPartial(config)).geminiModel = originalGeminiModel;
    (asPartial(config)).gemmaModel = originalGemmaModel;
    (asPartial(config)).openaiApiKey = originalOpenAiKey;
    (asPartial(config)).minimaxApiKey = originalMiniMaxKey;
    (asPartial(config)).minimaxModel = originalMiniMaxModel;
    (asPartial(config)).AIGatewayBaseUrl = originalAIGatewayBaseUrl;
    (asPartial(config)).AIGatewayUpstreamBaseUrl = originalAIGatewayUpstreamBaseUrl;
    (asPartial(config)).AIGatewayGatewayStatusFile = originalAIGatewayGatewayStatusFile;
    (asPartial(config)).zavorthAIGatewayGatewayEnabled = originalAIGatewayGatewayEnabled;
    (asPartial(config)).geminiApiKeys = [...originalGeminiKeys];
    (asPartial(config)).geminiApiKey = originalGeminiApiKey;
    (asPartial(config)).modelSelectionFamilyId = originalModelSelectionFamilyId;
    (asPartial(config)).modelSelectionRouteId = originalModelSelectionRouteId;
    (asPartial(config)).modelSelectionModelId = originalModelSelectionModelId;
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
    (asPartial(config)).gemmaModel = 'gemma-2-27b-it';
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
    (asPartial(config)).llmProvider = 'openai';
    (asPartial(config)).openaiApiKey = 'test-openai-key';
    (asPartial(config)).AIGatewayBaseUrl = '';
    (asPartial(config)).zavorthAIGatewayGatewayEnabled = false;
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
    (asPartial(config)).openaiApiKey = 'test-openai-key';
    (asPartial(config)).modelSelectionFamilyId = 'openai';
    (asPartial(config)).modelSelectionRouteId = 'openai';
    (asPartial(config)).modelSelectionModelId = 'gpt-4o';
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
    (asPartial(config)).geminiApiKeys = [];
    (asPartial(config)).geminiApiKey = '';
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
    (asPartial(config)).minimaxApiKey = 'minimax-key';
    (asPartial(config)).minimaxModel = 'MiniMax-M2.7';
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
    (asPartial(config)).llmProvider = 'gemini';
    (asPartial(config)).geminiApiKeys = ['gemini-key'];
    (asPartial(config)).openaiApiKey = 'test-openai-key';
    (asPartial(config)).AIGatewayBaseUrl = '';
    (asPartial(config)).zavorthAIGatewayGatewayEnabled = false;
    const clearProviderCache = jest.fn();
    const service = new ProviderControlPlaneService({
      clearProviderCache,
    });

    const applied = service.applyProfileSelection('coding');

    expect(applied.profile.id).toBe('coding');
    expect(applied.target.id).toBe('openai');
    expect((asPartial(config)).llmProvider).toBe('openai');
    expect(clearProviderCache).toHaveBeenCalled();
  });

  it('marks AIGateway as ready when the Zavorth-owned gateway status is healthy', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-provider-AIGateway-'));
    tempDirs.push(root);
    (asPartial(config)).AIGatewayBaseUrl = 'http://127.0.0.1:21128/v1';
    (asPartial(config)).AIGatewayUpstreamBaseUrl = 'http://127.0.0.1:20128/v1';
    (asPartial(config)).zavorthAIGatewayGatewayEnabled = true;
    (asPartial(config)).AIGatewayGatewayStatusFile = path.join(root, 'ai-gateway.json');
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
