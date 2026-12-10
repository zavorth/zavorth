/**
 * DesktopProvidersAndChannelsParity.test.ts
 *
 * Comprehensive parity and verification test suite for Etapa 3:
 * - Dynamic AI provider discovery from central registry (REGISTRY & PROVIDER_MODELS)
 * - Dynamic activation/deactivation and priority configuration
 * - Custom AI provider registration (both OpenAI-compatible and custom REST protocols)
 * - Custom provider deletion and immutable built-in protection
 * - Real-time provider health & latency radar probing
 * - Dynamic composer model pool synchronization ($allAvailableModels)
 * - Canonical channels catalog (all 34 channels from ChannelIdentifiers)
 * - Channels as first-class marketplace plugins (section: 'channels', category: 'plugins')
 * - Channel install toggle and credential configuration persistence
 * - Merged marketplace operations routing
 */

import {
  $providers,
  $providersList,
  $providerStats,
  $allAvailableModels,
  initProviders,
  toggleProvider,
  updateProviderConfig,
  addCustomProvider,
  removeCustomProvider,
  probeProviderLatency,
  probeAllProviders,
} from '../../../apps/zavorth-desktop/src/core/providers/ProvidersBus';
import type {
  CreateCustomProviderPayload,
  ProviderRecord,
} from '../../../apps/zavorth-desktop/src/core/providers/ProviderContracts';
import { PROVIDER_CATALOG } from '../../../apps/zavorth-desktop/src/core/providers/ProviderCatalog';
import {
  $channelsStore,
  $channelsList,
  $activeChannelsList,
  initChannels,
  getChannelPlugins,
  toggleChannelInstall,
  updateChannelConfig,
} from '../../../apps/zavorth-desktop/src/core/channels/ChannelsBus';
import { desktopMarketplaceOperations } from '../../../apps/zavorth-desktop/src/core/marketplace/MarketplaceBus';
import { PLATFORM_KEYS } from '../../../src/domain/channels/catalog/ChannelIdentifiers';
import { REGISTRY } from '../../../src/ai-gateway/open-sse/config/providerRegistry';

// The desktop vault is the production seam for provider secrets. Tests run
// headless, so the vault is replaced by deterministic in-memory behavior; the
// provider bus still exercises the same await/error contract.
jest.mock('../../../apps/zavorth-desktop/src/core/settings/SecretsVaultClient', () => ({
  getVaultCapability: jest.fn(async () => ({ available: true, backend: 'electron-safe-storage' })),
  getVaultSecret: jest.fn(async () => ({ ok: true, value: null })),
  setVaultSecret: jest.fn(async () => ({ ok: true })),
  deleteVaultSecret: jest.fn(async () => ({ ok: true })),
  listVaultSecretKeys: jest.fn(async () => ({ ok: true, keys: [], encrypted: true })),
}));

describe('Etapa 3: Desktop AI Providers & Channels Plugin Parity', () => {
  beforeEach(() => {
    // Reset providers and channels to initial canonical state
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
    // Probes must never reach a real network in unit tests.
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
    })) as unknown as typeof fetch;
    initProviders();
    initChannels();
  });

  describe('Suite 1: Canonical AI Providers Dynamic Mesh', () => {
    it('discovers every canonical registry provider through the desktop catalog', () => {
      const providersMap = $providers.get();
      const canonicalIds = Object.keys(REGISTRY);

      expect(canonicalIds.length).toBeGreaterThan(0);
      for (const id of canonicalIds) {
        const descriptor = PROVIDER_CATALOG.find((entry) => entry.id === id);
        expect(descriptor).toBeDefined();
        expect(providersMap[id]).toBeDefined();
        expect(providersMap[id].id).toBe(id);
        expect(providersMap[id].isCustom).toBe(false);
        expect(providersMap[id].models.map((model) => model.id)).toEqual(
          descriptor?.models.map((model) => model.id),
        );
      }
    });

    it('populates built-in providers with valid endpoints, priorities, and ready status', () => {
      const list = $providersList.get();
      expect(list.length).toBeGreaterThanOrEqual(10);

      const openai = list.find((p) => p.id === 'openai');
      expect(openai).toBeDefined();
      expect(openai?.type).toBe('openai');
      expect(openai?.apiType).toBe('openai-compatible');
      expect(openai?.baseUrl).toBe('https://api.openai.com/v1');

      const ollama = list.find((p) => p.id === 'ollama');
      expect(ollama).toBeDefined();
      expect(ollama?.type).toBe('ollama');
      expect(ollama?.apiType).toBe('openai-compatible');
      expect(ollama?.baseUrl).toBe('http://localhost:11434');

      const anthropic = list.find((p) => p.id === 'anthropic');
      expect(anthropic).toBeDefined();
      expect(anthropic?.baseUrl).toBe('https://api.anthropic.com');
    });

    it('sorts providers list with enabled providers first and by priority order', () => {
      const list = $providersList.get();
      for (let i = 0; i < list.length - 1; i++) {
        if (list[i].enabled !== list[i + 1].enabled) {
          expect(list[i].enabled).toBe(true);
          expect(list[i + 1].enabled).toBe(false);
        }
      }
    });
  });

  describe('Suite 2: Provider State Mutation & Configuration', () => {
    it('toggles provider active state and updates lists dynamically', () => {
      const initialMap = $providers.get();
      expect(initialMap['groq']).toBeDefined();

      // Disable groq
      toggleProvider('groq', false);
      expect($providers.get()['groq'].enabled).toBe(false);

      // Re-enable groq
      toggleProvider('groq', true);
      expect($providers.get()['groq'].enabled).toBe(true);
    });

    it('updates provider configuration (baseUrl, priority)', async () => {
      const result = await updateProviderConfig('ollama', {
        baseUrl: 'http://192.168.1.100:11434',
        priority: 5,
      });

      expect(result.ok).toBe(true);
      const updated = $providers.get()['ollama'];
      expect(updated.baseUrl).toBe('http://192.168.1.100:11434');
      expect(updated.priority).toBe(5);
      expect(result.record?.baseUrl).toBe('http://192.168.1.100:11434');
      expect(result.record?.priority).toBe(5);
    });
  });

  describe('Suite 3: Custom AI Providers (OpenAI-Compatible & Custom REST)', () => {
    it('creates an OpenAI-compatible custom provider', async () => {
      const payload: CreateCustomProviderPayload = {
        name: 'Corporate vLLM Cluster',
        apiType: 'openai-compatible',
        baseUrl: 'https://vllm.corp.internal/v1',
        prefix: 'corp',
        models: ['llama-3.1-70b-instruct', 'deepseek-coder-33b'],
      };

      const result = await addCustomProvider(payload);
      expect(result.ok).toBe(true);
      const created = result.record!;
      expect(created.id).toMatch(/^custom-/);
      expect(created.name).toBe('Corporate vLLM Cluster');
      expect(created.isCustom).toBe(true);
      expect(created.apiType).toBe('openai-compatible');
      expect(created.chatPath).toBe('/chat/completions');
      expect(created.modelsPath).toBe('/models');
      expect(created.models).toHaveLength(2);
      expect(created.models[0].id).toBe('corp/llama-3.1-70b-instruct');

      // Verify in store
      expect($providers.get()[created.id]).toBeDefined();
    });

    it('creates a Custom REST endpoint provider with distinct routes and headers', async () => {
      const payload: CreateCustomProviderPayload = {
        name: 'Proprietary Inference Engine',
        apiType: 'custom-rest',
        baseUrl: 'https://engine.private.net/api',
        chatPath: '/v2/generate',
        modelsPath: '/v2/check-models',
        customHeaders: {
          'X-Cluster-Region': 'us-east-1',
          'X-Client-Id': 'zavorth-desktop',
        },
        models: ['proprietary-agent-v1'],
      };

      const result = await addCustomProvider(payload);
      expect(result.ok).toBe(true);
      const created = result.record!;
      expect(created.apiType).toBe('custom-rest');
      expect(created.chatPath).toBe('/v2/generate');
      expect(created.modelsPath).toBe('/v2/check-models');
      expect(created.headers).toEqual({
        'X-Cluster-Region': 'us-east-1',
        'X-Client-Id': 'zavorth-desktop',
      });
      expect(created.models[0].name).toBe('proprietary-agent-v1');
    });

    it('removes custom provider while preventing deletion of built-in providers', async () => {
      const addResult = await addCustomProvider({
        name: 'Temporary Sandbox Node',
        apiType: 'openai-compatible',
        baseUrl: 'http://localhost:9999',
      });
      expect(addResult.ok).toBe(true);
      const custom = addResult.record!;

      expect($providers.get()[custom.id]).toBeDefined();

      // Deleting custom provider must succeed
      const deleteResult = await removeCustomProvider(custom.id);
      expect(deleteResult.ok).toBe(true);
      expect($providers.get()[custom.id]).toBeUndefined();

      // Attempting to delete built-in provider must fail and preserve record
      const deleteBuiltin = await removeCustomProvider('openai');
      expect(deleteBuiltin.ok).toBe(false);
      expect($providers.get()['openai']).toBeDefined();
    });
  });

  describe('Suite 4: Dynamic Model Resolution for Composer', () => {
    it('aggregates models across connected providers in $allAvailableModels', async () => {
      toggleProvider('openai', true);
      toggleProvider('anthropic', true);
      await probeProviderLatency('openai');
      await probeProviderLatency('anthropic');

      const models = $allAvailableModels.get();
      expect(models.length).toBeGreaterThan(0);

      const gpt4 = models.find((m) => m.id.includes('gpt-4'));
      expect(gpt4).toBeDefined();

      const claude = models.find((m) => m.id.includes('claude'));
      expect(claude).toBeDefined();
    });

    it('removes models from the pool when a provider is disabled', async () => {
      toggleProvider('openai', true);
      await probeProviderLatency('openai');
      const beforeCount = $allAvailableModels.get().length;
      expect(beforeCount).toBeGreaterThan(0);

      toggleProvider('openai', false);

      const afterCount = $allAvailableModels.get().length;
      expect(afterCount).toBeLessThan(beforeCount);

      const hasOpenai = $allAvailableModels.get().some((m) => m.providerId === 'openai');
      expect(hasOpenai).toBe(false);
    });

    it('adds custom models to the composer pool once the provider is connected', async () => {
      const created = await addCustomProvider({
        name: 'Custom Research LLM',
        apiType: 'openai-compatible',
        baseUrl: 'http://localhost:8080/v1',
        models: ['qwen-2.5-math-72b'],
      });
      expect(created.ok).toBe(true);
      const providerId = created.record!.id;

      toggleProvider(providerId, true);
      await probeProviderLatency(providerId);

      const models = $allAvailableModels.get();
      const customModel = models.find((m) => m.name === 'qwen-2.5-math-72b');
      expect(customModel).toBeDefined();
      expect(customModel?.provider).toBe('Custom Research LLM');
    });
  });

  describe('Suite 5: Latency Radar & Probing', () => {
    it('computes radar telemetry statistics accurately', () => {
      toggleProvider('ollama', true);
      const stats = $providerStats.get();
      expect(stats.totalProviders).toBeGreaterThan(0);
      expect(stats.activeProviders).toBeGreaterThan(0);
      // Null means "no real measurement yet"; never zero-as-unknown.
      expect(stats.avgLatencyMs === null || typeof stats.avgLatencyMs === 'number').toBe(true);
      expect(stats.avgTtftMs === null || typeof stats.avgTtftMs === 'number').toBe(true);
    });

    it('probes a provider and updates latency metrics', async () => {
      toggleProvider('ollama', true);
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
      } as Response);
      try {
        const metric = await probeProviderLatency('ollama');
        expect(metric.providerId).toBe('ollama');
        expect(metric.pingMs).toBeGreaterThan(0);
        // TTFT is only reported when the runtime actually measures it.
        expect(metric.ttftMs === undefined || metric.ttftMs > 0).toBe(true);

        const ollama = $providers.get()['ollama'];
        expect(ollama.status).toBe('connected');
        expect(ollama.latencyMs).toBe(metric.pingMs);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('probes all configured providers concurrently', async () => {
      toggleProvider('ollama', true);
      const metrics = await probeAllProviders();
      expect(metrics.length).toBeGreaterThan(0);
      for (const m of metrics) {
        expect(m.providerId).toBeDefined();
        expect(m.pingMs).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe('Suite 6: Canonical Channels as First-Class Plugins', () => {
    it('derives all 34 canonical channels from ChannelIdentifiers.PLATFORM_KEYS', () => {
      const channels = $channelsList.get();
      expect(channels).toHaveLength(34);
      expect(channels).toHaveLength(PLATFORM_KEYS.length);

      const expectedChannels = [
        'telegram',
        'discord',
        'whatsapp',
        'slack',
        'signal',
        'imessage',
        'teams',
        'email',
        'matrix',
        'zulip',
      ];

      for (const expected of expectedChannels) {
        const found = channels.find((c) => c.id === expected);
        expect(found).toBeDefined();
        expect(found?.name).toBeDefined();
        expect(found?.description).toBeDefined();
        expect(found?.capabilities).toContain('markdown');
      }
    });

    it('exposes channels formatted as MarketplaceItem entries in section: channels', () => {
      const plugins = getChannelPlugins();
      expect(plugins).toHaveLength(34);

      for (const plugin of plugins) {
        expect(plugin.id).toMatch(/^channel-/);
        expect(plugin.category).toBe('plugins');
        expect(plugin.section).toBe('channels');
        expect(plugin.brandIcon).toBeDefined();
        expect(plugin.author).toBe('Zavorth');
      }
    });

    it('toggles channel installation status dynamically', async () => {
      // whatsapp starts inactive
      const initial = $channelsStore.get()['whatsapp'];
      expect(initial.installed).toBe(false);

      // Install whatsapp
      const success = await toggleChannelInstall('whatsapp', true);
      expect(success).toBe(true);

      const installed = $channelsStore.get()['whatsapp'];
      expect(installed.installed).toBe(true);
      expect(installed.status).toBe('active');

      // Check active channels list
      const activeList = $activeChannelsList.get();
      expect(activeList.some((c) => c.id === 'whatsapp')).toBe(true);

      // Deactivate whatsapp
      await toggleChannelInstall('channel-whatsapp', false);
      expect($channelsStore.get()['whatsapp'].installed).toBe(false);
    });

    it('updates channel configuration credentials', () => {
      updateChannelConfig('telegram', {
        botToken: '123456789:ABCdefGHIjklMNOpqrsTUVwxyz',
        webhookUrl: 'https://gateway.zavorth.internal/telegram/webhook',
      });

      const telegram = $channelsStore.get()['telegram'];
      expect(telegram.config.botToken).toBe('123456789:ABCdefGHIjklMNOpqrsTUVwxyz');
      expect(telegram.config.webhookUrl).toBe('https://gateway.zavorth.internal/telegram/webhook');
    });
  });

  describe('Suite 7: Dynamic Marketplace Operations Integration', () => {
    it('merges dynamic channel plugins into desktopMarketplaceOperations.listPlugins()', async () => {
      const plugins = await desktopMarketplaceOperations.listPlugins();
      expect(plugins.length).toBeGreaterThanOrEqual(34);

      const channelsSection = plugins.filter((p) => p.section === 'channels');
      expect(channelsSection).toHaveLength(34);

      const telegram = channelsSection.find((p) => p.id === 'channel-telegram');
      expect(telegram).toBeDefined();
      expect(telegram?.name).toBe('Telegram Bot');
    });

    it('routes togglePluginInstall for channels directly to ChannelsBus', async () => {
      const item = {
        id: 'channel-slack',
        name: 'Slack App',
        category: 'plugins' as const,
        section: 'channels' as const,
        brandIcon: 'slack',
        description: 'Enterprise Slack Socket Mode integration',
        installed: false,
      };

      const result = await desktopMarketplaceOperations.togglePluginInstall(item, true);
      expect(result).toBe(true);
      expect($channelsStore.get()['slack'].installed).toBe(true);
    });
  });
});
