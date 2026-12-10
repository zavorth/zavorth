import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../../../src/shared/config/index';
import { IntegrationHealthService } from '../../../../src/domain/ecosystem/application/IntegrationHealthService.js';
import { IntegrationInstallerService } from '../../../../src/domain/ecosystem/application/IntegrationInstallerService.js';
import { IntegrationProbeService } from '../../../../src/domain/ecosystem/application/IntegrationProbeService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



describe('IntegrationHealthService', () => {
  const originalDbEncryptionKey = config.dbEncryptionKey;
  const originalOpenAiApiKey = config.openaiApiKey;
  const originalOpenRouterApiKey = config.openRouterApiKey;
  const originalMiniMaxApiKey = (asPartial(config)).minimaxApiKey;
  const originalEnvOpenRouterApiKey = process.env.OPENROUTER_API_KEY;
  const originalTunnelHostname = config.cloudflareTunnelPublicHostname;
  const originalGatewayEnabled = config.cloudflareAiGatewayEnabled;
  const originalAIGatewaySidecarEnabled = config.AIGatewaySidecarEnabled;
  const originalGeminiProviderSettings = config.providers.gemini;
  const hadGeminiProviderSettings = Object.prototype.hasOwnProperty.call(config.providers, 'gemini');

  beforeEach(() => {
    (asPartial(config)).dbEncryptionKey = 'integration-health-test-key';
    (asPartial(config)).openaiApiKey = '';
    (asPartial(config)).openRouterApiKey = '';
    (asPartial(config)).minimaxApiKey = '';
    (asPartial(config)).cloudflareTunnelPublicHostname = '';
    (asPartial(config)).cloudflareAiGatewayEnabled = false;
    (asPartial(config)).AIGatewaySidecarEnabled = false;
    config.providers.gemini = { apiKey: '', keyPool: [], baseUrl: '', extra: {} };
    delete process.env.OPENROUTER_API_KEY;
  });

  afterEach(() => {
    (asPartial(config)).dbEncryptionKey = originalDbEncryptionKey;
    (asPartial(config)).openaiApiKey = originalOpenAiApiKey;
    (asPartial(config)).openRouterApiKey = originalOpenRouterApiKey;
    (asPartial(config)).minimaxApiKey = originalMiniMaxApiKey;
    (asPartial(config)).cloudflareTunnelPublicHostname = originalTunnelHostname;
    (asPartial(config)).cloudflareAiGatewayEnabled = originalGatewayEnabled;
    (asPartial(config)).AIGatewaySidecarEnabled = originalAIGatewaySidecarEnabled;
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    if (typeof originalEnvOpenRouterApiKey === 'string') {
      process.env.OPENROUTER_API_KEY = originalEnvOpenRouterApiKey;
    } else {
      delete process.env.OPENROUTER_API_KEY;
    }
  });

  it('reports native providers as healthy when runtime credentials already exist', () => {
    const previous = config.openRouterApiKey;
    const previousEnv = process.env.OPENROUTER_API_KEY;
    (asPartial(config)).openRouterApiKey = 'test-key';
    process.env.OPENROUTER_API_KEY = 'test-key';

    try {
      const service = new IntegrationHealthService();
      const snapshot = service.buildDoctorSnapshot('openrouter');

      expect(snapshot.status).toBe('ok');
      expect(snapshot.findings.some((entry) => entry.title === 'Runtime detected')).toBe(true);
      expect(snapshot.playbook?.headline).toBe('Integration ready for use');
    } finally {
      (asPartial(config)).openRouterApiKey = previous;
      if (typeof previousEnv === 'string') {
        process.env.OPENROUTER_API_KEY = previousEnv;
      } else {
        delete process.env.OPENROUTER_API_KEY;
      }
    }
  });

  it('reports MiniMax direct as healthy when MINIMAX_API_KEY already exists in runtime', () => {
    const previous = (asPartial(config)).minimaxApiKey;
    (asPartial(config)).minimaxApiKey = 'minimax-runtime-key';

    try {
      const service = new IntegrationHealthService();
      const snapshot = service.buildDoctorSnapshot('minimax');

      expect(snapshot.status).toBe('ok');
      expect(snapshot.findings.some((entry) => entry.title === 'Runtime detected')).toBe(true);
      expect(snapshot.playbook?.headline).toBe('Integration ready for use');
    } finally {
      (asPartial(config)).minimaxApiKey = previous;
    }
  });

  it('keeps templates in warning mode', () => {
    const service = new IntegrationHealthService();
    const snapshot = service.buildDoctorSnapshot('custom-api');

    expect(snapshot.status).toBe('warn');
    expect(snapshot.findings.some((entry) => entry.title.includes('Template'))).toBe(true);
    expect(snapshot.playbook?.steps.some((entry) => entry.id === 'onboarding')).toBe(true);
  });

  it('flags missing provider credentials when only a draft exists', () => {
    const installer = new IntegrationInstallerService({
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });
    installer.buildDraft({
      requestedId: 'openai',
      persist: false,
    });

    const service = new IntegrationHealthService({
      installerService: installer,
    });
    const snapshot = service.buildDoctorSnapshot('openai');

    expect(snapshot.status).toBe('warn');
    expect(snapshot.findings.some((entry) => entry.title === 'Pending requirements')).toBe(true);
    expect(snapshot.playbook?.steps.some((entry) => entry.id === 'requirements')).toBe(true);
  });

  it('suggests runtime repair when the hub already stores the secret', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-integration-health-'));
    const installer = new IntegrationInstallerService({
      stateFile: path.join(tempDir, 'state.json'),
      secretsFile: path.join(tempDir, 'secrets.json'),
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });
    installer.buildDraft({
      requestedId: 'openrouter',
      answers: {
        openrouter_api_key: 'sk-health-123',
      },
      persist: true,
    });

    const service = new IntegrationHealthService({
      installerService: installer,
    });
    const snapshot = service.buildDoctorSnapshot('openrouter');

    expect(snapshot.status).toBe('warn');
    expect(snapshot.nextAction.label).toBe('Repair runtime binding');
    expect(snapshot.nextAction.command).toBe('use the Integration Hub assisted flow');
    expect(snapshot.playbook?.steps.some((entry) => entry.actionId === 'repair-runtime' && entry.status === 'next')).toBe(true);
  });

  it('suggests runtime repair for channel configs stored as env-backed non-secret answers', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-integration-health-'));
    const installer = new IntegrationInstallerService({
      stateFile: path.join(tempDir, 'state.json'),
      secretsFile: path.join(tempDir, 'secrets.json'),
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });
    installer.buildDraft({
      requestedId: 'slack',
      answers: {
        slack_enabled: true,
        slack_transport: 'stub',
        slack_workspace_id: 'T-ops',
      },
      persist: true,
    });

    const service = new IntegrationHealthService({
      installerService: installer,
    });
    const snapshot = service.buildDoctorSnapshot('slack');

    expect(snapshot.status).toBe('warn');
    expect(snapshot.nextAction.label).toBe('Repair runtime binding');
    expect(snapshot.findings.some((entry) => entry.title.includes('Configuration saved'))).toBe(true);
    expect(snapshot.playbook?.steps.some((entry) => entry.actionId === 'repair-runtime' && entry.status === 'next')).toBe(true);
  });

  it('escalates the doctor when the last real probe failed', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-integration-health-'));
    const installer = new IntegrationInstallerService({
      stateFile: path.join(tempDir, 'state.json'),
      secretsFile: path.join(tempDir, 'secrets.json'),
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });
    (asPartial(config)).openRouterApiKey = 'sk-live-health';
    process.env.OPENROUTER_API_KEY = 'sk-live-health';
    const probe = new IntegrationProbeService({
      stateFile: path.join(tempDir, 'probes.json'),
      now: () => new Date('2026-04-01T12:00:00.000Z'),
      fetchImpl: asPartial(jest.fn(async () => ({
        ok: false,
        status: 401,
        text: async () => 'invalid api key',
      }))),
    });
    await probe.runProbe('openrouter');

    const service = new IntegrationHealthService({
      installerService: installer,
      probeService: probe,
    });
    const snapshot = service.buildDoctorSnapshot('openrouter');

    expect(snapshot.status).toBe('error');
    expect(snapshot.probe).toEqual(
      expect.objectContaining({
        status: 'failed',
        httpStatus: 401,
      }),
    );
    expect(snapshot.findings.some((entry) => entry.title === 'Live probe failed')).toBe(true);
    expect(snapshot.nextAction.label).toContain('Revalidate');
    expect(snapshot.playbook?.steps.some((entry) => entry.actionId === 'validate-now' && entry.detail.includes('failed'))).toBe(true);
  });

  it('reports when the last real probe succeeded', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-integration-health-'));
    (asPartial(config)).openRouterApiKey = 'sk-live-health';
    process.env.OPENROUTER_API_KEY = 'sk-live-health';
    const probe = new IntegrationProbeService({
      stateFile: path.join(tempDir, 'probes.json'),
      now: () => new Date('2026-04-01T12:00:00.000Z'),
      fetchImpl: asPartial(jest.fn(async () => ({
        ok: true,
        status: 200,
        text: async () => '{"data":[]}',
      }))),
    });
    await probe.runProbe('openrouter');

    const service = new IntegrationHealthService({
      probeService: probe,
    });
    const snapshot = service.buildDoctorSnapshot('openrouter');

    expect(snapshot.status).toBe('ok');
    expect(snapshot.findings.some((entry) => entry.title === 'Live probe passed')).toBe(true);
    expect(snapshot.playbook?.steps.some((entry) => entry.id === 'use-runtime' && entry.status === 'done')).toBe(true);
  });

  it('suggests starting the AIGateway sidecar when the runtime is not ready yet', () => {
    (asPartial(config)).AIGatewaySidecarEnabled = true;

    const service = new IntegrationHealthService({
      sidecarStatusService: asPartial({
        readSummary: () => ({
          AIGateway: {
            id: 'AIGateway',
            name: 'AIGateway',
            enabled: true,
            running: false,
            ready: false,
            spawnedByZavorth: false,
            pid: null,
            baseUrl: 'http://127.0.0.1:20128/v1',
            localUrl: null,
            sourceDir: 'C:/vendor/AIGateway',
            checkedAt: '',
            message: 'Ainda nao iniciou.',
          },
          ZavorthTerminal: asPartial({}),
        }),
      }),
    });

    const snapshot = service.buildDoctorSnapshot('AIGateway');

    expect(snapshot.status).toBe('warn');
    expect(snapshot.nextAction.label).toBe('Start AIGateway sidecar');
    expect(snapshot.playbook?.steps.some((entry) => entry.actionId === 'recipe:AIGateway:start-sidecar')).toBe(true);
  });

  it('suggests starting the ZavorthBridge Remote sidecar when the runtime is not ready yet', () => {
    const service = new IntegrationHealthService({
      sidecarStatusService: asPartial({
        readSummary: () => ({
          AIGateway: asPartial({}),
          ZavorthTerminal: {
            id: 'omni-zavorth-bridge-remote',
            name: 'ZavorthBridge Remote',
            enabled: true,
            running: false,
            ready: false,
            spawnedByZavorth: false,
            pid: null,
            baseUrl: 'http://127.0.0.1:4747',
            localUrl: null,
            sourceDir: 'C:/vendor/agremote',
            checkedAt: '',
            message: 'Ainda nao iniciou.',
          },
        }),
      }),
    });

    const snapshot = service.buildDoctorSnapshot('omni-zavorth-bridge-remote-chat');

    expect(snapshot.status).toBe('warn');
    expect(snapshot.nextAction.label).toBe('Start ZavorthBridge Remote sidecar');
    expect(snapshot.playbook?.steps.some((entry) => entry.actionId === 'recipe:zavorth-bridge-remote:start-sidecar')).toBe(true);
  });

  it('suggests preparing the Ollama host when the draft exists but no host was configured yet', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-integration-health-'));
    const installer = new IntegrationInstallerService({
      stateFile: path.join(tempDir, 'state.json'),
      secretsFile: path.join(tempDir, 'secrets.json'),
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });
    installer.buildDraft({
      requestedId: 'ollama',
      selectedMode: 'docker',
      persist: true,
    });

    const service = new IntegrationHealthService({
      installerService: installer,
    });
    const snapshot = service.buildDoctorSnapshot('ollama');

    expect(snapshot.status).toBe('warn');
    expect(snapshot.nextAction.label).toBe('Prepare local Ollama host');
    expect(snapshot.playbook?.steps.some((entry) => entry.actionId === 'recipe:ollama:prepare-host')).toBe(true);
  });

  it('recognizes the Oracle + Cloudflare + Gemma recipe when the stack markers exist', () => {
    (asPartial(config)).cloudflareTunnelPublicHostname = 'zavorth.example.com';
    (asPartial(config)).cloudflareAiGatewayEnabled = true;
    config.providers.gemini = {
      apiKey: 'AIza-rollout',
      keyPool: ['AIza-rollout'],
      baseUrl: '',
      extra: {},
    };

    const service = new IntegrationHealthService();
    const snapshot = service.buildDoctorSnapshot('oracle-cloudflare-gemma');

    expect(snapshot.status).toBe('ok');
    expect(snapshot.findings.some((entry) => entry.title === 'Runtime detected')).toBe(true);
    expect(snapshot.binding.status).toBe('ready');
  });
});
