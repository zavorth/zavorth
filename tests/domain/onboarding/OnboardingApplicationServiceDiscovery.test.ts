import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { OnboardingApplicationService } from '../../../src/domain/onboarding/application/services/OnboardingApplicationService.js';
import { ProviderMeshDiscoveryService } from '../../../src/domain/onboarding/domain/services/ProviderMeshDiscoveryService.js';

describe('OnboardingApplicationService Discovery Integration', () => {
  let tempDir: string;
  const fixedDate = new Date('2026-11-05T12:00:00.000Z');
  const mockNow = () => fixedDate;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-app-discovery-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('automatically links best discovered zero-config provider to aggregate in 1-click', async () => {
    const mockFetch = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(':11434/api/tags')) {
        return new Response(
          JSON.stringify({
            models: [{ name: 'llama3.3:70b' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error('Offline');
    };

    const providerDiscovery = new ProviderMeshDiscoveryService({
      projectRoot: tempDir,
      fetchImpl: mockFetch as unknown as typeof fetch,
      envSource: {},
      now: mockNow,
    });

    const appService = new OnboardingApplicationService({
      projectRoot: tempDir,
      providerDiscovery,
      now: mockNow,
    });

    const report = await appService.discoverProviders();
    expect(report.readyCount).toBeGreaterThanOrEqual(1);
    expect(report.recommended?.id).toBe('ollama');

    // Auto-link best provider
    const snapshot = await appService.autoLinkBestProvider('local-user');
    expect(snapshot).not.toBeNull();
    expect(snapshot?.linkedProvider?.providerId).toBe('ollama');
    expect(snapshot?.linkedProvider?.modelId).toBe('llama3.3:70b');
    expect(snapshot?.linkedProvider?.source).toBe('discovered_loopback');
    expect(snapshot?.currentStep).toBe(3);

    // Verify persisted state reflects the linkage
    const saved = appService.getSnapshot('local-user');
    expect(saved.linkedProvider?.providerId).toBe('ollama');
  });

  it('returns null when no zero-config provider is ready', async () => {
    const mockFetch = async () => {
      throw new Error('All closed');
    };

    const providerDiscovery = new ProviderMeshDiscoveryService({
      projectRoot: tempDir,
      fetchImpl: mockFetch as unknown as typeof fetch,
      envSource: {}, // no keys
      now: mockNow,
    });

    const appService = new OnboardingApplicationService({
      projectRoot: tempDir,
      providerDiscovery,
      now: mockNow,
    });

    const report = await appService.discoverProviders();
    expect(report.recommended).toBeNull();

    const snapshot = await appService.autoLinkBestProvider('local-user');
    expect(snapshot).toBeNull();

    const current = appService.getSnapshot('local-user');
    expect(current.linkedProvider).toBeNull();
  });
});
