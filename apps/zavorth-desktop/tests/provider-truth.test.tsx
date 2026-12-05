// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { desktopBridge } from '../src/core/bridge/DesktopBridge';
import {
  $availableModels,
  $catalogModels,
  $providerStats,
  $providerSyncError,
  $providers,
  addCustomProvider,
  initProviders,
  probeProviderLatency,
  syncProvidersFromHarness,
  updateProviderConfig,
  type ProviderRecord,
} from '../src/core/providers/ProvidersBus';

const originalDesktop = window.zavorthDesktop;

function installDesktopStub(): void {
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke: async () => null,
    ipcSend: async () => {},
    ipcOn: () => () => {},
    ipcOff: () => {},
  };
}

function removeDesktopStub(): void {
  window.zavorthDesktop = undefined;
}

function catalogProvider(id = 'openai'): ProviderRecord {
  const provider = $providers.get()[id];
  if (!provider) throw new Error(`Missing catalog provider: ${id}`);
  return provider;
}

function seedProvider(patch: Partial<ProviderRecord>, id = 'openai'): void {
  const current = $providers.get();
  $providers.set({ ...current, [id]: { ...catalogProvider(id), ...patch } });
}

beforeEach(() => {
  localStorage.clear();
  $providerSyncError.set(null);
  initProviders();
});

afterEach(() => {
  window.zavorthDesktop = originalDesktop;
  vi.restoreAllMocks();
});

describe('Provider truth contract', () => {
  it('starts from an explicit unconfigured catalog with no fabricated health', () => {
    const providers = Object.values($providers.get());

    expect(providers.length).toBeGreaterThan(10);
    expect(providers.every((provider) => provider.status === 'unconfigured')).toBe(true);
    expect(providers.every((provider) => provider.latencyMs === undefined)).toBe(true);
    expect(providers.every((provider) => provider.ttftMs === undefined)).toBe(true);

    const stats = $providerStats.get();
    expect(stats.connectedProviders).toBe(0);
    expect(stats.avgLatencyMs).toBeNull();
    expect(stats.avgTtftMs).toBeNull();

    expect($availableModels.get()).toEqual([]);
    const catalog = $catalogModels.get();
    expect(catalog.length).toBeGreaterThan(0);
    expect(catalog.every((model) => model.availability === 'catalog')).toBe(true);
  });

  it('discards persisted connected status and latency on reload', () => {
    localStorage.setItem(
      'zavorth.settings.providers',
      JSON.stringify({
        openai: {
          id: 'openai',
          name: 'OpenAI',
          type: 'openai',
          apiType: 'openai-compatible',
          enabled: true,
          isCustom: false,
          baseUrl: 'https://api.openai.com/v1',
          credentialState: 'present',
          priority: 11,
          models: [{ id: 'gpt-4o', name: 'GPT-4o' }],
          status: 'connected',
          latencyMs: 140,
          ttftMs: 220,
          lastProbeAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      }),
    );
    removeDesktopStub();
    initProviders();

    const openai = catalogProvider();
    expect(openai.enabled).toBe(true);
    expect(openai.status).toBe('unconfigured');
    expect(openai.latencyMs).toBeUndefined();
    expect(openai.ttftMs).toBeUndefined();
    expect(openai.lastProbeAt).toBeUndefined();
    expect($availableModels.get()).toEqual([]);
  });

  it('keeps catalog models selectable only after a probe, never when merely configured', () => {
    seedProvider({
      enabled: true,
      credentialState: 'present',
      status: 'configured',
      models: [{ id: 'gpt-4o-mini', name: 'GPT-4o mini' }],
    });

    expect($availableModels.get()).toEqual([]);
    const reference = $catalogModels.get().find((model) => model.id === 'gpt-4o-mini');
    expect(reference?.availability).toBe('catalog');
  });

  it('treats the gateway answer as configuration, never as connectivity', async () => {
    installDesktopStub();
    vi.spyOn(desktopBridge, 'providersSync').mockResolvedValue([
      {
        id: 'openai',
        name: 'OpenAI',
        enabled: true,
        hasCredential: true,
        models: ['gpt-4o-mini'],
      },
    ]);

    await syncProvidersFromHarness();

    const openai = catalogProvider();
    expect(openai.enabled).toBe(true);
    expect(openai.credentialState).toBe('present');
    expect(openai.status).toBe('configured');
    expect(openai.latencyMs).toBeUndefined();
    expect($availableModels.get()).toEqual([]);
    expect($catalogModels.get().some((model) => model.id === 'gpt-4o-mini')).toBe(true);
  });

  it('reports an empty gateway response without inventing providers', async () => {
    installDesktopStub();
    vi.spyOn(desktopBridge, 'providersSync').mockResolvedValue([]);

    await syncProvidersFromHarness();

    expect($providerSyncError.get()).toBe('gateway.providers.empty');
    expect(Object.values($providers.get()).every((provider) => !provider.enabled)).toBe(true);
    expect($availableModels.get()).toEqual([]);
  });

  it('records only a measured latency and never derives TTFT from a probe', async () => {
    installDesktopStub();
    seedProvider({
      enabled: true,
      credentialState: 'present',
      status: 'configured',
      models: [{ id: 'gpt-4o-mini', name: 'GPT-4o mini' }],
    });
    vi.spyOn(desktopBridge, 'providersTest').mockResolvedValue({ ok: true, latencyMs: 37 });

    const metric = await probeProviderLatency('openai');

    expect(metric.isHealthy).toBe(true);
    expect(metric.pingMs).toBe(37);
    expect(metric.ttftMs).toBeUndefined();

    const openai = catalogProvider();
    expect(openai.status).toBe('connected');
    expect(openai.latencyMs).toBe(37);
    expect(openai.ttftMs).toBeUndefined();

    const models = $availableModels.get();
    expect(models).toHaveLength(1);
    expect(models[0]?.availability).toBe('available');

    const stats = $providerStats.get();
    expect(stats.connectedProviders).toBe(1);
    expect(stats.avgLatencyMs).toBe(37);
    expect(stats.avgTtftMs).toBeNull();
  });

  it('clears stale health when a probe fails instead of showing a fake 999 ms', async () => {
    installDesktopStub();
    seedProvider({
      enabled: true,
      credentialState: 'present',
      status: 'connected',
      latencyMs: 140,
      ttftMs: 220,
      models: [{ id: 'gpt-4o-mini', name: 'GPT-4o mini' }],
    });
    vi.spyOn(desktopBridge, 'providersTest').mockResolvedValue({
      ok: false,
      error: 'ECONNREFUSED',
    });

    const metric = await probeProviderLatency('openai');

    expect(metric.isHealthy).toBe(false);
    expect(metric.pingMs).toBeUndefined();

    const openai = catalogProvider();
    expect(openai.status).toBe('error');
    expect(openai.latencyMs).toBeUndefined();
    expect(openai.ttftMs).toBeUndefined();
    expect(openai.healthError).toBe('ECONNREFUSED');
    expect($availableModels.get()).toEqual([]);
    expect($providerStats.get().avgLatencyMs).toBeNull();
    expect($providerStats.get().connectedProviders).toBe(0);
  });

  it('drops measured health when configuration changes so it must be probed again', async () => {
    removeDesktopStub();
    seedProvider({
      enabled: true,
      credentialState: 'present',
      status: 'connected',
      latencyMs: 88,
      ttftMs: 120,
    });

    const result = await updateProviderConfig('openai', {
      baseUrl: 'https://proxy.example.test/v1',
    });

    expect(result.ok).toBe(true);
    expect(result.record?.status).toBe('configured');
    expect(result.record?.latencyMs).toBeUndefined();
    expect(result.record?.ttftMs).toBeUndefined();
    expect($availableModels.get()).toEqual([]);
  });

  it('creates a custom provider without inventing latency or readiness', async () => {
    removeDesktopStub();

    const result = await addCustomProvider({
      id: 'custom-truth',
      name: 'Custom Truth',
      apiType: 'openai-compatible',
      baseUrl: 'http://localhost:9999/v1',
      models: ['local-model'],
    });

    expect(result.ok).toBe(true);
    expect(result.record?.status).toBe('configured');
    expect(result.record?.latencyMs).toBeUndefined();
    expect(result.record?.ttftMs).toBeUndefined();
    expect($availableModels.get()).toEqual([]);
  });
});
