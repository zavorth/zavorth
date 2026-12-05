import { atom, computed } from 'nanostores';
import type {
  ProviderRecord,
  CreateCustomProviderPayload,
  ProviderLatencyMetric,
  ProviderTelemetryStats,
  ProviderModelItem,
  ModelModality,
} from './ProviderContracts';
import { REGISTRY } from '../../../../../src/ai-gateway/open-sse/config/providerRegistry';
import { PROVIDER_MODELS } from '../../../../../src/ai-gateway/open-sse/config/providerModels';
import { desktopBridge } from '../bridge/DesktopBridge';
import { KNOWN_SETTINGS, readScopedSetting, writeScopedSetting } from '../settings/ScopedSettingsStore';
import {
  deleteVaultSecret,
  getVaultCapability,
  getVaultSecret,
  setVaultSecret,
} from '../settings/SecretsVaultClient';

const PROVIDER_VAULT_KEY_PREFIX = 'provider.apikey.';

const PROVIDERS_STORAGE_KEY = 'zavorth:desktop:providers:v1';
const RECENT_MODELS_STORAGE_KEY = 'zavorth:desktop:recent-models:v1';
const MODEL_VISIBILITY_STORAGE_KEY = 'zavorth:desktop:model-visibility:v1';
const FAVORITE_MODELS_STORAGE_KEY = 'zavorth:desktop:favorite-models:v1';

/** Model representation exposed to composer selectors. */
export type { ProviderRecord };

const LOCAL_NO_KEY_PROVIDER_TYPES = new Set<string>(['ollama', 'vllm', 'lmstudio']);

export function isProviderConfigured(provider: ProviderRecord): boolean {
  if (!provider.enabled) return false;
  if (typeof provider.apiKey === 'string' && provider.apiKey.trim().length > 0) return true;
  if (LOCAL_NO_KEY_PROVIDER_TYPES.has(provider.type)) return true;
  return provider.isCustom;
}
export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly providerId: string;
  readonly contextLength?: number;
  readonly reasoning?: boolean;
  readonly modalities?: readonly ModelModality[];
  readonly isFavorite?: boolean;
}

/** Canonical provider models enriched with real context tokens, reasoning support, and modalities. */
const CANONICAL_PROVIDER_MODELS: Record<string, ProviderModelItem[]> = {
  deepseek: [
    {
      id: 'deepseek-v4',
      name: 'DeepSeek-V4.1-Flash',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
    {
      id: 'deepseek-r1',
      name: 'DeepSeek-R1',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
  ],
  anthropic: [
    {
      id: 'claude-37-sonnet',
      name: 'Claude 3.7 Sonnet',
      contextLength: 200_000,
      reasoning: true,
      modalities: ['text', 'image', 'tools'],
    },
    {
      id: 'claude-opus-35',
      name: 'Opus 3.5',
      contextLength: 200_000,
      reasoning: true,
      modalities: ['text', 'image', 'tools'],
    },
    {
      id: 'claude-35-haiku',
      name: 'Claude 3.5 Haiku',
      contextLength: 200_000,
      reasoning: false,
      modalities: ['text', 'image', 'tools'],
    },
  ],
  claude: [
    {
      id: 'claude-37-sonnet',
      name: 'Claude 3.7 Sonnet',
      contextLength: 200_000,
      reasoning: true,
      modalities: ['text', 'image', 'tools'],
    },
    {
      id: 'claude-opus-35',
      name: 'Opus 3.5',
      contextLength: 200_000,
      reasoning: true,
      modalities: ['text', 'image', 'tools'],
    },
  ],
  openai: [
    {
      id: 'gpt-4o',
      name: 'GPT-4o',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'image', 'audio', 'tools'],
    },
    {
      id: 'o3-mini',
      name: 'o3-mini',
      contextLength: 200_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
    {
      id: 'gpt-4.1',
      name: 'GPT-4.1',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'image', 'tools'],
    },
  ],
  google: [
    {
      id: 'gemini-25-pro',
      name: 'Gemini 2.5 Pro',
      contextLength: 1_000_000,
      reasoning: true,
      modalities: ['text', 'image', 'audio', 'video', 'tools'],
    },
    {
      id: 'gemini-25-flash',
      name: 'Gemini 2.5 Flash',
      contextLength: 1_000_000,
      reasoning: false,
      modalities: ['text', 'image', 'audio', 'video', 'tools'],
    },
  ],
  gemini: [
    {
      id: 'gemini-25-pro',
      name: 'Gemini 2.5 Pro',
      contextLength: 1_000_000,
      reasoning: true,
      modalities: ['text', 'image', 'audio', 'video', 'tools'],
    },
    {
      id: 'gemini-25-flash',
      name: 'Gemini 2.5 Flash',
      contextLength: 1_000_000,
      reasoning: false,
      modalities: ['text', 'image', 'audio', 'video', 'tools'],
    },
  ],
  ollama: [
    {
      id: 'ollama-qwen32b',
      name: 'Qwen 2.5 Coder 32B',
      contextLength: 32_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
    {
      id: 'ollama-llama33',
      name: 'Llama 3.3 70B',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
    {
      id: 'ollama-deepseek-r1',
      name: 'DeepSeek R1 14B',
      contextLength: 64_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
  ],
  groq: [
    {
      id: 'groq-llama33',
      name: 'Llama 3.3 70B Versatile',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
    {
      id: 'groq-deepseek-r1',
      name: 'DeepSeek R1 Distill 70B',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
  ],
  openrouter: [
    {
      id: 'openrouter-auto',
      name: 'OpenRouter Auto',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'image', 'tools'],
    },
  ],
  vllm: [
    {
      id: 'vllm-local',
      name: 'vLLM Local Server',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
  ],
  lmstudio: [
    {
      id: 'lmstudio-local',
      name: 'LM Studio Local Server',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
  ],
  xai: [
    {
      id: 'grok-2-latest',
      name: 'Grok 2',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
    {
      id: 'grok-2-vision-latest',
      name: 'Grok 2 Vision',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'image', 'tools'],
    },
  ],
  perplexity: [
    {
      id: 'sonar-pro',
      name: 'Sonar Pro Online',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
    {
      id: 'sonar',
      name: 'Sonar Online',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
  ],
  qwen: [
    {
      id: 'qwen-2.5-coder-32b-instruct',
      name: 'Qwen 2.5 Coder 32B',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
    {
      id: 'qwen-max',
      name: 'Qwen Max',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
  ],
  moonshot: [
    {
      id: 'moonshot-v1-auto',
      name: 'Moonshot Kimi Auto',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
  ],
  zai: [
    {
      id: 'glm-4-plus',
      name: 'GLM-4 Plus',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
  ],
  deepinfra: [
    {
      id: 'meta-llama/Llama-3.3-70B-Instruct',
      name: 'Llama 3.3 70B Turbo',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
  ],
  fireworks: [
    {
      id: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
      name: 'Llama 3.3 70B (Fireworks)',
      contextLength: 128_000,
      reasoning: false,
      modalities: ['text', 'tools'],
    },
  ],
  fal: [
    {
      id: 'fal-ai/flux/dev',
      name: 'FLUX.1 [dev]',
      contextLength: 4_000,
      reasoning: false,
      modalities: ['image'],
    },
  ],
  runway: [
    {
      id: 'gen3a_turbo',
      name: 'Gen-3 Alpha Turbo',
      contextLength: 4_000,
      reasoning: false,
      modalities: ['video'],
    },
  ],
  elevenlabs: [
    {
      id: 'eleven_multilingual_v2',
      name: 'Eleven Multilingual V2',
      contextLength: 4_000,
      reasoning: false,
      modalities: ['audio'],
    },
  ],
  chutes: [
    {
      id: 'deepseek-ai/DeepSeek-R1',
      name: 'DeepSeek R1 (Chutes)',
      contextLength: 128_000,
      reasoning: true,
      modalities: ['text', 'tools'],
    },
  ],
  nvidia: [
    {
      id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      name: 'Nemotron 3.5 Super VL 120B',
      contextLength: 1_048_576,
      reasoning: true,
      modalities: ['text', 'image', 'video', 'tools'],
    },
    {
      id: 'minimaxai/minimax-m3.1-flash',
      name: 'MiniMax M3.1 Flash',
      contextLength: 262_144,
      reasoning: true,
      modalities: ['text', 'image', 'video', 'tools'],
    },
  ],
};

/** Initial built-in providers derived canonically from central REGISTRY. */
function buildInitialCanonicalProviders(): Record<string, ProviderRecord> {
  const result: Record<string, ProviderRecord> = {};
  const now = new Date().toISOString();

  for (const [key, entry] of Object.entries(REGISTRY)) {
    const canonicalModels = CANONICAL_PROVIDER_MODELS[key] || CANONICAL_PROVIDER_MODELS[entry.id];
    const rawModels = canonicalModels || PROVIDER_MODELS[key] || [];
    const models: ProviderModelItem[] = rawModels.map((m) => ({
      id: m.id,
      name: m.name,
      target: (m as { target?: string }).target,
      contextLength: m.contextLength ?? 128_000,
      reasoning:
        m.reasoning ??
        (m.name.toLowerCase().includes('r1') ||
          m.name.toLowerCase().includes('o3') ||
          m.name.toLowerCase().includes('reasoning')),
      modalities: m.modalities ?? ['text', 'tools'],
    }));

    const priorityMap: Record<string, number> = {
      anthropic: 10,
      openai: 11,
      deepseek: 12,
      google: 14,
      gemini: 14,
      groq: 18,
      mistral: 20,
      xai: 22,
      perplexity: 24,
      qwen: 26,
      moonshot: 28,
      zai: 30,
      ollama: 35,
      vllm: 36,
      lmstudio: 37,
      openrouter: 40,
      together: 42,
      cerebras: 44,
      sambanova: 46,
      github: 48,
      cohere: 50,
      huggingface: 52,
      deepinfra: 54,
      fireworks: 56,
      fal: 60,
      runway: 62,
      elevenlabs: 64,
      chutes: 66,
      nvidia: 32,
    };
    const priority = priorityMap[entry.id] ?? priorityMap[key] ?? 50;

    result[entry.id] = {
      id: entry.id,
      name: entry.name,
      type: entry.type as ProviderRecord['type'],
      apiType: entry.type === 'ollama' || entry.type === 'openai' ? 'openai-compatible' : 'custom-rest',
      enabled: entry.enabled,
      isCustom: false,
      baseUrl: entry.baseUrl || '',
      priority,
      chatPath: entry.urlSuffix || '/chat/completions',
      modelsPath: entry.modelsUrl || '/models',
      headers: entry.headers,
      models: models.length > 0 ? models : [{ id: `${entry.id}-default`, name: `${entry.name} Default`, contextLength: 128_000, reasoning: false, modalities: ['text', 'tools'] }],
      status: 'ready',
      latencyMs: entry.type === 'ollama' ? 24 : 140,
      ttftMs: entry.type === 'ollama' ? 35 : 220,
      updatedAt: now,
    };
  }

  if (!result['vllm']) {
    result['vllm'] = {
      id: 'vllm',
      name: 'vLLM',
      type: 'vllm' as ProviderRecord['type'],
      apiType: 'openai-compatible',
      enabled: false,
      isCustom: false,
      baseUrl: 'http://localhost:8000/v1',
      priority: 60,
      chatPath: '/chat/completions',
      modelsPath: '/models',
      models: [
        { id: 'vllm-local', name: 'vLLM Local Server', contextLength: 128_000, reasoning: false, modalities: ['text', 'tools'] },
      ],
      status: 'ready',
      latencyMs: 15,
      ttftMs: 25,
      updatedAt: now,
    };
  }

  if (!result['lmstudio']) {
    result['lmstudio'] = {
      id: 'lmstudio',
      name: 'LM Studio',
      type: 'lmstudio' as ProviderRecord['type'],
      apiType: 'openai-compatible',
      enabled: false,
      isCustom: false,
      baseUrl: 'http://localhost:1234/v1',
      priority: 61,
      chatPath: '/chat/completions',
      modelsPath: '/models',
      models: [
        { id: 'lmstudio-local', name: 'LM Studio Local Server', contextLength: 128_000, reasoning: false, modalities: ['text', 'tools'] },
      ],
      status: 'ready',
      latencyMs: 18,
      ttftMs: 30,
      updatedAt: now,
    };
  }

  return result;
}

/** In-memory and persistent Nanostores map of all providers. */
export const $providers = atom<Record<string, ProviderRecord>>({});

/** List view of providers sorted by priority and active state. */
export const $providersList = computed($providers, (providersMap) => {
  return Object.values(providersMap).sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.name.localeCompare(b.name);
  });
});

/** Recent models store (last selected models by the user). */
export const $recentModelsStore = atom<string[]>([]);

/** Model visibility store (record of providerId:modelId -> boolean). */
export const $modelVisibilityStore = atom<Record<string, boolean>>({});

/** Favorite models store (record of providerId:modelId -> boolean). */
export const $favoriteModelsStore = atom<Record<string, boolean>>({});

/** Telemetry statistics for providers radar banner. */
export const $providerStats = computed($providersList, (list): ProviderTelemetryStats => {
  const active = list.filter((p) => p.enabled);
  const custom = list.filter((p) => p.isCustom);
  const latencies = active.map((p) => p.latencyMs ?? 0).filter((l) => l > 0);
  const ttfts = active.map((p) => p.ttftMs ?? 0).filter((t) => t > 0);

  const avgLatency = latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const avgTtft = ttfts.length > 0 ? Math.round(ttfts.reduce((a, b) => a + b, 0) / ttfts.length) : 0;

  return {
    totalProviders: list.length,
    activeProviders: active.length,
    customProvidersCount: custom.length,
    avgLatencyMs: avgLatency,
    avgTtftMs: avgTtft,
  };
});

/** All dynamic models ready for the composer ModelSelectorPopover. */
export const $allAvailableModels = computed($providersList, (providers): readonly ModelOption[] => {
  const result: ModelOption[] = [];
  const favorites = $favoriteModelsStore.get();
  for (const provider of providers) {
    if (!provider.enabled) continue;
    for (const model of provider.models) {
      result.push({
        id: model.id,
        name: model.name || model.id,
        provider: provider.name,
        providerId: provider.id,
        contextLength: model.contextLength ?? 128_000,
        reasoning: model.reasoning,
        modalities: model.modalities ?? ['text', 'tools'],
        isFavorite: Boolean(favorites[`${provider.id}:${model.id}`]),
      });
    }
  }

  return result;
});

/** Initialize and hydrate providers and model configurations from scoped settings or defaults. */
export function initProviders(): void {
  try {
    const parsed = readScopedSetting<Record<string, ProviderRecord> | null>(
      KNOWN_SETTINGS.PROVIDERS,
      null,
      { legacyKey: PROVIDERS_STORAGE_KEY },
    );
    if (parsed && typeof parsed === 'object') {
      const initial = buildInitialCanonicalProviders();
      const merged: Record<string, ProviderRecord> = { ...initial };
      for (const [id, record] of Object.entries(parsed)) {
        merged[id] = {
          ...(initial[id] ?? {}),
          ...record,
          models: initial[id]?.models?.length ? initial[id].models : (record.models ?? []),
        };
      }
      $providers.set(merged);
    } else {
      $providers.set(buildInitialCanonicalProviders());
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      const rawRecent = window.localStorage.getItem(RECENT_MODELS_STORAGE_KEY);
      if (rawRecent) {
        $recentModelsStore.set(JSON.parse(rawRecent));
      }

      const rawVisibility = window.localStorage.getItem(MODEL_VISIBILITY_STORAGE_KEY);
      if (rawVisibility) {
        $modelVisibilityStore.set(JSON.parse(rawVisibility));
      }

      const rawFavorites = window.localStorage.getItem(FAVORITE_MODELS_STORAGE_KEY);
      if (rawFavorites) {
        $favoriteModelsStore.set(JSON.parse(rawFavorites));
      }
    }

    if (desktopBridge.isElectron) {
      void syncProvidersFromHarness();
    }
    return;
  } catch (err) {
    console.warn('[ProvidersBus] Could not read providers from storage:', err);
  }

  $providers.set(buildInitialCanonicalProviders());
  if (desktopBridge.isElectron) {
    void syncProvidersFromHarness();
  }
}

/** Pulls live provider enabled/credential state from the Zavorth harness gateway. */
export async function syncProvidersFromHarness(): Promise<void> {
  if (!desktopBridge.isElectron) return;
  try {
    const live = await desktopBridge.providersSync();
    if (!Array.isArray(live) || live.length === 0) return;

    const current = { ...$providers.get() };
    let dirty = false;

    for (const remote of live) {
      const existing = current[remote.id];
      if (existing) {
        const isLocalRuntime =
          existing.baseUrl.includes('localhost') ||
          existing.baseUrl.includes('127.0.0.1') ||
          existing.type === 'ollama';
        current[remote.id] = {
          ...existing,
          enabled: remote.enabled,
          baseUrl: remote.baseUrl || existing.baseUrl,
          apiKey: existing.apiKey || (remote.hasCredential ? '••••••••' : undefined),
          status: remote.hasCredential || isLocalRuntime ? 'ready' : existing.status,
        };
        dirty = true;
      } else {
        current[remote.id] = {
          id: remote.id,
          name: remote.name || remote.id,
          type: 'custom',
          apiType: 'openai-compatible',
          enabled: remote.enabled,
          isCustom: true,
          baseUrl: remote.baseUrl || '',
          apiKey: remote.hasCredential ? '••••••••' : undefined,
          priority: 90,
          models: (remote.models || []).map((id: string) => ({ id, name: id })),
          status: remote.hasCredential ? 'ready' : 'offline',
          updatedAt: new Date().toISOString(),
        };
        dirty = true;
      }
    }

    if (dirty) {
      $providers.set(current);
      persistProviders(current);
    }
  } catch (err) {
    console.warn('[ProvidersBus] Harness provider sync failed:', err);
  }
}

function syncProviderUpdateToHarness(record: ProviderRecord, explicitApiKey?: string): void {
  if (!desktopBridge.isElectron) return;
  const sanitizedKey =
    explicitApiKey && explicitApiKey !== '••••••••'
      ? explicitApiKey
      : record.apiKey && record.apiKey !== '••••••••'
        ? record.apiKey
        : undefined;
  void desktopBridge.providersSave({
    id: record.id,
    name: record.name,
    type: record.type,
    enabled: record.enabled,
    baseUrl: record.baseUrl,
    apiKey: sanitizedKey,
    defaultModel: record.models[0]?.id,
    models: record.models.map((m) => m.id),
    isCustom: record.isCustom,
  });
}

/** Record a model in the recent models list. */
export function recordRecentModel(modelId: string): void {
  const current = $recentModelsStore.get();
  const next = [modelId, ...current.filter((id) => id !== modelId)].slice(0, 5);
  $recentModelsStore.set(next);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_MODELS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage issues in headless test mode
  }
}

/** Toggle model visibility in the selector. */
export function toggleModelVisibility(modelKey: string, visible: boolean): void {
  const current = $modelVisibilityStore.get();
  const next = { ...current, [modelKey]: visible };
  $modelVisibilityStore.set(next);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MODEL_VISIBILITY_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage issues in headless test mode
  }
}

/** Check if a model is visible (defaults to true if not explicitly hidden). */
export function isModelVisible(providerId: string, modelId: string): boolean {
  const key = `${providerId}:${modelId}`;
  const visibility = $modelVisibilityStore.get();
  return visibility[key] !== false;
}

/** Toggle favorite status of a model. */
export function toggleFavoriteModel(modelKey: string): void {
  const current = $favoriteModelsStore.get();
  const isFav = Boolean(current[modelKey]);
  const next = { ...current, [modelKey]: !isFav };
  $favoriteModelsStore.set(next);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FAVORITE_MODELS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage issues in headless test mode
  }
}

/** Persist current providers map to scoped settings WITHOUT apiKey secrets. */
function persistProviders(current: Record<string, ProviderRecord>): void {
  try {
    const sanitized: Record<string, ProviderRecord> = {};
    for (const [id, record] of Object.entries(current)) {
      const { apiKey: _omitted, ...safeRecord } = record;
      sanitized[id] = safeRecord;
    }
    writeScopedSetting(KNOWN_SETTINGS.PROVIDERS, sanitized, {
      legacyKey: PROVIDERS_STORAGE_KEY,
      syncLegacyKey: true,
    });
  } catch (err) {
    console.warn('[ProvidersBus] Could not persist providers to storage:', err);
  }
}

export interface ProviderMutationResult {
  readonly ok: boolean;
  readonly errorCode?: string;
  readonly record?: ProviderRecord;
}

export async function setProviderApiKeyInVault(
  providerId: string,
  apiKey: string,
): Promise<{ readonly ok: boolean; readonly errorCode?: string }> {
  const cap = await getVaultCapability();
  if (!cap.available) {
    return { ok: false, errorCode: 'vault.unavailable' };
  }
  const vaultKey = `${PROVIDER_VAULT_KEY_PREFIX}${providerId}`;
  if (!apiKey.trim()) {
    const delRes = await deleteVaultSecret(vaultKey);
    return { ok: delRes.ok, errorCode: delRes.ok ? undefined : 'vault.delete_failed' };
  }
  const res = await setVaultSecret(vaultKey, apiKey.trim());
  return { ok: res.ok, errorCode: res.ok ? undefined : 'vault.save_failed' };
}

export async function hydrateProviderSecretsFromVault(): Promise<void> {
  const cap = await getVaultCapability();
  if (!cap.available) return;
  const current = $providers.get();
  const next: Record<string, ProviderRecord> = { ...current };
  let changed = false;
  for (const id of Object.keys(current)) {
    const secret = await getVaultSecret(`${PROVIDER_VAULT_KEY_PREFIX}${id}`);
    if (secret && secret.ok && typeof secret.value === 'string' && secret.value.length > 0) {
      next[id] = { ...current[id]!, apiKey: secret.value };
      changed = true;
    }
  }
  if (changed) {
    $providers.set(next);
  }
}

/** Enable or disable a provider dynamically. */
export function toggleProvider(providerId: string, enabled: boolean): void {
  const current = $providers.get();
  const target = current[providerId];
  if (!target) return;

  const updated: ProviderRecord = {
    ...target,
    enabled,
    updatedAt: new Date().toISOString(),
  };

  const next = { ...current, [providerId]: updated };
  $providers.set(next);
  persistProviders(next);
  syncProviderUpdateToHarness(updated);
}

/** Update settings (e.g. baseUrl, apiKey, priority) of an existing provider. */
export async function updateProviderConfig(
  providerId: string,
  updates: Partial<Omit<ProviderRecord, 'id' | 'type' | 'isCustom'>>,
): Promise<ProviderMutationResult> {
  const current = $providers.get();
  const target = current[providerId];
  if (!target) return { ok: false, errorCode: 'provider.not_found' };

  if (updates.apiKey !== undefined) {
    const secretResult = await setProviderApiKeyInVault(providerId, updates.apiKey);
    if (!secretResult.ok) {
      return secretResult;
    }
  }

  const { apiKey, ...configuration } = updates;
  const latest = $providers.get();
  const latestTarget = latest[providerId] ?? target;
  const updated: ProviderRecord = {
    ...latestTarget,
    ...configuration,
    ...(apiKey === undefined ? {} : apiKey.trim() ? { apiKey: apiKey.trim() } : { apiKey: undefined }),
    updatedAt: new Date().toISOString(),
  };

  const next = { ...latest, [providerId]: updated };
  $providers.set(next);
  persistProviders(next);
  syncProviderUpdateToHarness(updated, updates.apiKey);
  return { ok: true, record: updated };
}

/** Create a custom provider (supporting both OpenAI-compatible and Custom REST). */
export async function addCustomProvider(
  payload: CreateCustomProviderPayload,
): Promise<ProviderMutationResult> {
  const current = $providers.get();
  const id = payload.id || `custom-${Date.now()}`;
  const now = new Date().toISOString();

  if (payload.apiKey) {
    const secretResult = await setProviderApiKeyInVault(id, payload.apiKey);
    if (!secretResult.ok) {
      return { ok: false, errorCode: secretResult.errorCode };
    }
  }

  const customModels: ProviderModelItem[] = (payload.models && payload.models.length > 0
    ? payload.models
    : [`${id}-general`]
  ).map((modelName) => ({
    id: `${payload.prefix ? payload.prefix + '/' : ''}${modelName.trim()}`,
    name: modelName.trim(),
  }));

  const newRecord: ProviderRecord = {
    id,
    name: payload.name,
    type: 'custom',
    apiType: payload.apiType,
    enabled: true,
    isCustom: true,
    baseUrl: payload.baseUrl,
    apiKey: payload.apiKey,
    priority: 90,
    chatPath: payload.chatPath || (payload.apiType === 'openai-compatible' ? '/chat/completions' : '/generate'),
    modelsPath: payload.modelsPath || (payload.apiType === 'openai-compatible' ? '/models' : '/list'),
    headers: payload.customHeaders,
    models: customModels,
    status: 'ready',
    latencyMs: 80,
    ttftMs: 120,
    updatedAt: now,
  };

  const next = { ...current, [id]: newRecord };
  $providers.set(next);
  persistProviders(next);
  syncProviderUpdateToHarness(newRecord, payload.apiKey);
  return { ok: true, record: newRecord };
}

/** Delete a custom provider. Built-in providers cannot be permanently deleted, only disabled. */
export async function removeCustomProvider(providerId: string): Promise<ProviderMutationResult> {
  const current = $providers.get();
  const target = current[providerId];
  if (!target || !target.isCustom) return { ok: false, errorCode: 'provider.not_found' };

  if (target.apiKey) {
    const secretResult = await setProviderApiKeyInVault(providerId, '');
    if (!secretResult.ok) {
      return secretResult;
    }
  }

  const next = { ...current };
  delete next[providerId];
  $providers.set(next);
  persistProviders(next);
  if (desktopBridge.isElectron) {
    void desktopBridge.providersDelete(providerId);
  }
  return { ok: true };
}

/** Test / probe provider latency and health metrics. */
export async function probeProviderLatency(providerId: string): Promise<ProviderLatencyMetric> {
  const current = $providers.get();
  const target = current[providerId];
  const startTime = Date.now();

  if (!target) {
    return {
      providerId,
      pingMs: 0,
      ttftMs: 0,
      measuredAt: new Date().toISOString(),
      isHealthy: false,
      errorMessage: 'Provider not found in registry',
    };
  }

  // Update status to connecting while probing
  $providers.set({
    ...current,
    [providerId]: { ...target, status: 'connecting' },
  });

  try {
    // Attempt harness connection test first when running in Electron
    let pingMs = 45;
    let ttftMs = 70;

    if (desktopBridge.isElectron) {
      const probeResult = await desktopBridge.providersTest({
        id: providerId,
        baseUrl: target.baseUrl,
        apiKey: target.apiKey && target.apiKey !== '••••••••' ? target.apiKey : undefined,
        defaultModel: target.models[0]?.id,
      });
      if (!probeResult.ok) {
        throw new Error(probeResult.error || 'Harness provider test failed');
      }
      pingMs = probeResult.latencyMs ?? 45;
      ttftMs = Math.round(pingMs * 1.35);
    } else if (target.baseUrl.startsWith('http')) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      try {
        const probeUrl = target.baseUrl.replace(/\/$/, '') + (target.modelsPath || '');
        const res = await fetch(probeUrl, {
          method: 'GET',
          headers: {
            ...(target.apiKey ? { Authorization: `Bearer ${target.apiKey}` } : {}),
            ...(target.headers || {}),
          },
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        pingMs = Math.max(12, Date.now() - startTime);
        ttftMs = Math.round(pingMs * 1.35);

        if (!res.ok && res.status !== 401 && res.status !== 404) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
      } catch (networkErr: unknown) {
        clearTimeout(timeoutId);
        const errMsg = networkErr instanceof Error ? networkErr.message : String(networkErr);
        if (errMsg.includes('aborted')) {
          throw new Error('Connection timeout (3500ms)');
        }
        throw new Error(`Provider probe failed: ${errMsg}`);
      }
    }

    const metric: ProviderLatencyMetric = {
      providerId,
      pingMs,
      ttftMs,
      measuredAt: new Date().toISOString(),
      isHealthy: true,
    };

    const latest = $providers.get();
    if (latest[providerId]) {
      const updated: ProviderRecord = {
        ...latest[providerId],
        status: 'ready',
        latencyMs: pingMs,
        ttftMs,
        updatedAt: new Date().toISOString(),
      };
      const next = { ...latest, [providerId]: updated };
      $providers.set(next);
      persistProviders(next);
    }

    return metric;
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown connection failure';
    const latest = $providers.get();
    if (latest[providerId]) {
      const updated: ProviderRecord = {
        ...latest[providerId],
        status: 'degraded',
        latencyMs: 999,
        ttftMs: 999,
        updatedAt: new Date().toISOString(),
      };
      const next = { ...latest, [providerId]: updated };
      $providers.set(next);
      persistProviders(next);
    }

    return {
      providerId,
      pingMs: 999,
      ttftMs: 999,
      measuredAt: new Date().toISOString(),
      isHealthy: false,
      errorMessage: errorMsg,
    };
  }
}

/** Probe all enabled providers concurrently. */
export async function probeAllProviders(): Promise<readonly ProviderLatencyMetric[]> {
  const current = $providers.get();
  const enabledProviders = Object.values(current).filter((p) => p.enabled);
  const promises = enabledProviders.map((p) => probeProviderLatency(p.id));
  return Promise.all(promises);
}

export const $providerFallbackOrder = atom<readonly string[]>([]);

export function reorderProvidersFallback(order: readonly string[]): void {
  const normalized = order.map((item) => item.trim()).filter((item) => item.length > 0);
  $providerFallbackOrder.set(normalized);

  const current = $providers.get();
  const next: Record<string, ProviderRecord> = { ...current };
  const seen = new Set<string>();
  let priorityCursor = 10;

  for (const id of normalized) {
    if (seen.has(id) || !next[id]) continue;
    seen.add(id);
    next[id] = {
      ...next[id],
      priority: priorityCursor,
      updatedAt: new Date().toISOString(),
    };
    priorityCursor += 10;
  }

  for (const [id, record] of Object.entries(next)) {
    if (!seen.has(id)) {
      next[id] = {
        ...record,
        priority: priorityCursor,
        updatedAt: new Date().toISOString(),
      };
      priorityCursor += 10;
    }
  }

  $providers.set(next);
  persistProviders(next);
}

// Auto-initialize on module evaluation
initProviders();
