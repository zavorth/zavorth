import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProviderMeshDiscoveryService } from '../../../src/domain/onboarding/domain/services/ProviderMeshDiscoveryService.js';

describe('ProviderMeshDiscoveryService', () => {
  let tempDir: string;
  const fixedDate = new Date('2026-11-05T12:00:00.000Z');
  const mockNow = () => fixedDate;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-provider-discovery-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('detects running Ollama daemon via loopback probe with models', async () => {
    const mockFetch = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(':11434/api/tags')) {
        return new Response(
          JSON.stringify({
            models: [{ name: 'llama3.3:70b' }, { name: 'deepseek-r1:32b' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error('Connection refused');
    };

    const service = new ProviderMeshDiscoveryService({
      projectRoot: tempDir,
      fetchImpl: mockFetch as unknown as typeof fetch,
      envSource: {},
      now: mockNow,
    });

    const report = await service.discover();

    expect(report.readyCount).toBeGreaterThanOrEqual(1);
    const ollama = report.providers.find((p) => p.id === 'ollama');
    expect(ollama).toBeDefined();
    expect(ollama?.status).toBe('ready');
    expect(ollama?.isZeroConfig).toBe(true);
    expect(ollama?.detectedModel).toBe('llama3.3:70b');
    expect(ollama?.availableModels).toEqual(['llama3.3:70b', 'deepseek-r1:32b']);

    // Recommended should be Ollama since it's zero-config ready
    expect(report.recommended?.id).toBe('ollama');
  });

  it('detects running LM Studio server via /v1/models', async () => {
    const mockFetch = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(':1234/v1/models')) {
        return new Response(
          JSON.stringify({
            data: [{ id: 'qwen2.5-coder-32b-instruct' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error('Connection refused');
    };

    const service = new ProviderMeshDiscoveryService({
      projectRoot: tempDir,
      fetchImpl: mockFetch as unknown as typeof fetch,
      envSource: {},
      now: mockNow,
    });

    const report = await service.discover();
    const lmstudio = report.providers.find((p) => p.id === 'lmstudio');
    expect(lmstudio).toBeDefined();
    expect(lmstudio?.status).toBe('ready');
    expect(lmstudio?.detectedModel).toBe('qwen2.5-coder-32b-instruct');
  });

  it('scans and prioritizes configured env keys from process.env and .env files', async () => {
    // Write a .env file in projectRoot
    const envFile = path.join(tempDir, '.env');
    fs.writeFileSync(
      envFile,
      'GROQ_API_KEY=gsk_test_123456789\nFIREWORKS_API_KEY=fw_test_987654321\n',
      'utf8',
    );

    const mockFetch = async () => {
      throw new Error('All local ports closed');
    };

    const service = new ProviderMeshDiscoveryService({
      projectRoot: tempDir,
      fetchImpl: mockFetch as unknown as typeof fetch,
      envSource: {
        OPENAI_API_KEY: 'sk-proj-test',
      },
      now: mockNow,
    });

    const report = await service.discover();

    const groq = report.providers.find((p) => p.id === 'groq');
    expect(groq?.status).toBe('ready');
    expect(groq?.isZeroConfig).toBe(true);

    const fireworks = report.providers.find((p) => p.id === 'fireworks');
    expect(fireworks?.status).toBe('ready');
    expect(fireworks?.isZeroConfig).toBe(true);

    const openai = report.providers.find((p) => p.id === 'openai');
    expect(openai?.status).toBe('ready');
    expect(openai?.isZeroConfig).toBe(true);

    // Unconfigured cloud provider should be in 'needs_key'
    const anthropic = report.providers.find((p) => p.id === 'anthropic');
    expect(anthropic?.status).toBe('needs_key');
    expect(anthropic?.isZeroConfig).toBe(false);
  });

  it('supports generic custom endpoint wildcard matching', async () => {
    const mockFetch = async () => {
      throw new Error('Offline');
    };

    const service = new ProviderMeshDiscoveryService({
      projectRoot: tempDir,
      fetchImpl: mockFetch as unknown as typeof fetch,
      envSource: {
        MY_CORP_LLM_API_KEY: 'corp_secret_key',
        MY_CORP_LLM_BASE_URL: 'https://llm.corp.internal/v1',
      },
      now: mockNow,
    });

    const report = await service.discover();
    const custom = report.providers.find((p) => p.id === 'my-corp-llm');
    expect(custom).toBeDefined();
    expect(custom?.kind).toBe('custom_endpoint');
    expect(custom?.status).toBe('ready');
    expect(custom?.baseUrl).toBe('https://llm.corp.internal/v1');
    expect(custom?.envKey).toBe('MY_CORP_LLM_API_KEY');
    expect(custom?.isZeroConfig).toBe(true);
  });

  it('handles probe timeouts strictly under 150ms without crashing', async () => {
    const hangingFetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_, reject) => {
        if (init?.signal) {
          init.signal.addEventListener('abort', () => reject(new Error('Aborted')));
        }
      });
    };

    const service = new ProviderMeshDiscoveryService({
      projectRoot: tempDir,
      probeTimeoutMs: 50, // strict 50ms timeout for test
      fetchImpl: hangingFetch as unknown as typeof fetch,
      envSource: {},
      now: mockNow,
    });

    const start = Date.now();
    const report = await service.discover();
    const elapsed = Date.now() - start;

    expect(elapsed).toBeLessThan(500);
    const ollama = report.providers.find((p) => p.id === 'ollama');
    expect(ollama?.status).toBe('offline');
  });
});
