import os from 'node:os';
import path from 'node:path';
import { config } from '../../../../../src/shared/config/index';
import { ProviderControlPlaneService } from '../../../../../src/domain/providers/application/services/ProviderControlPlaneService';
import { ProviderDoctorService } from '../../../../../src/domain/providers/application/services/ProviderDoctorService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ProviderDoctorService', () => {
  const originalProvider = config.llmProvider;
  const originalGeminiProviderSettings = config.providers.gemini;
  const hadGeminiProviderSettings = Object.prototype.hasOwnProperty.call(config.providers, 'gemini');
  const originalOpenAiKey = config.openaiApiKey;
  const originalOpenRouterKey = config.openRouterApiKey;
  const originalAIGatewayBaseUrl = config.AIGatewayBaseUrl;
  const originalAIGatewayGatewayStatusFile = config.AIGatewayGatewayStatusFile;

  beforeEach(() => {
    // Keep the probe branch independent from a developer machine that already
    // ran the AI Gateway: the status file is live state, not a test fixture.
    (asPartial(config)).AIGatewayGatewayStatusFile = path.join(
      os.tmpdir(),
      'zavorth-provider-doctor-missing-status.json',
    );
  });

  afterEach(() => {
    (asPartial(config)).llmProvider = originalProvider;
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    (asPartial(config)).openaiApiKey = originalOpenAiKey;
    (asPartial(config)).openRouterApiKey = originalOpenRouterKey;
    (asPartial(config)).AIGatewayBaseUrl = originalAIGatewayBaseUrl;
    (asPartial(config)).AIGatewayGatewayStatusFile = originalAIGatewayGatewayStatusFile;
  });

  it('builds a readiness report with ready, pending and probe providers', () => {
    (asPartial(config)).llmProvider = 'gemini';
    config.providers.gemini = {
      apiKey: 'gemini-key',
      keyPool: ['gemini-key'],
      baseUrl: '',
      extra: {},
    };
    (asPartial(config)).openaiApiKey = '';
    (asPartial(config)).openRouterApiKey = '';
    (asPartial(config)).AIGatewayBaseUrl = 'http://127.0.0.1:20128/v1';
    (asPartial(config)).AIGatewayGatewayStatusFile = path.join(os.tmpdir(), `zavorth-provider-doctor-${Date.now()}.json`);

    const controlPlane = new ProviderControlPlaneService({
      clearProviderCache: jest.fn(),
    });
    const service = new ProviderDoctorService({
      providerControlPlane: controlPlane,
    });

    const report = service.inspect({
      taskKind: 'research',
      taskSubtype: 'web_research',
    });

    expect(report.readyProviders.map((entry) => entry.id)).toEqual(expect.arrayContaining(['gemini', 'gemma']));
    expect(report.pendingConfigProviders.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(['openai', 'openrouter']),
    );
    expect(report.probeProviders.map((entry) => entry.id)).toContain('AIGateway');
    expect(report.recommendedProfile.profile.id).toBe('research');
    expect(report.modelPicker.selected.source).toBe('current-config');
    expect(report.modelPicker.selected.providerLabel).toBe('Gemini');
    expect(report.modelPicker.selected.ready).toBe(true);
  });

  it('renders an operator-facing report with profile and recommendation sections', () => {
    (asPartial(config)).llmProvider = 'gemini';
    config.providers.gemini = {
      apiKey: 'gemini-key',
      keyPool: ['gemini-key'],
      baseUrl: '',
      extra: {},
    };
    const service = new ProviderDoctorService({
      providerControlPlane: new ProviderControlPlaneService({
        clearProviderCache: jest.fn(),
      }),
    });

    const text = service.renderStatusReport({
      taskKind: 'code',
      taskSubtype: 'debugging',
      preferredZavorthBridgeModel: 'gemini-2.5-pro',
    });

    expect(text).toContain('Providers ready now');
    expect(text).toContain('Recommended profile for this stage: Coding');
    expect(text).toContain('Preferred ZavorthBridge model: gemini-2.5-pro');
    expect(text).toContain('Recommendations:');
  });

  describe('auditUniversalProviders', () => {
    it('audits universal catalog with empty environment', () => {
      const service = new ProviderDoctorService();
      const report = service.auditUniversalProviders({});

      expect(report.ready).toBe(false);
      expect(report.configuredCount).toBe(0);
      expect(report.totalProvidersCount).toBeGreaterThan(30);
      expect(report.recommendations).toContain('No AI provider credentials detected in environment.');
      expect(report.contentNegotiation.active).toBe(false);
    });

    it('identifies configured multimodal provider and activates vision posture', () => {
      const service = new ProviderDoctorService();
      const report = service.auditUniversalProviders({
        GEMINI_API_KEY: 'test-gemini-key',
      });

      expect(report.ready).toBe(true);
      expect(report.configuredCount).toBeGreaterThanOrEqual(1);
      expect(report.contentNegotiation.active).toBe(true);
      expect(report.contentNegotiation.multimodalReadyProviders).toContain('Gemini');
      expect(report.nextActions).toContain('zavorth chat');
    });

    it('identifies text-only provider and recommends multimodal capability when missing', () => {
      const service = new ProviderDoctorService();
      const report = service.auditUniversalProviders({
        COHERE_API_KEY: 'test-cohere-key',
      });

      expect(report.ready).toBe(true);
      expect(report.contentNegotiation.active).toBe(false);
      expect(report.contentNegotiation.textOnlyProviders).toContain('Cohere');
      expect(report.contentNegotiation.recommendations[0]).toContain('No native multimodal provider is active');
    });
  });
});
