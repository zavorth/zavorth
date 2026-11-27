import { atom, computed } from 'nanostores';
import type {
  ProviderRecord,
  CreateCustomProviderPayload,
  ProviderLatencyMetric,
  ProviderTelemetryStats,
  ProviderModelItem,
} from './ProviderContracts';
import { REGISTRY } from '../../../../../src/ai-gateway/open-sse/config/providerRegistry';
import { PROVIDER_MODELS } from '../../../../../src/ai-gateway/open-sse/config/providerModels';
import {
  readScopedSetting,
  writeScopedSetting,
  KNOWN_SETTINGS,
} from '../settings/ScopedSettingsStore';
import {
  deleteVaultSecret,
  getVaultCapability,
  getVaultSecret,
  setVaultSecret,
} from '../settings/SecretsVaultClient';

const PROVIDER_VAULT_KEY_PREFIX = 'provider.apikey.';

const PROVIDERS_STORAGE_KEY = 'zavorth:desktop:providers:v1';

/** Model representation exposed to composer selectors. */
export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
}

/** Initial built-in providers derived canonically from central REGISTRY. */
function buildInitialCanonicalProviders(): Record<string, ProviderRecord> {
  const result: Record<string, ProviderRecord> = {};
  const now = new Date().toISOString();

  for (const [key, entry] of Object.entries(REGISTRY)) {
    const rawModels = PROVIDER_MODELS[key] || [];
    const models: ProviderModelItem[] = rawModels.map((m) => ({
      id: m.id,
      name: m.name,
      target: m.target,
      contextLength: m.contextLength,
    }));

    result[entry.id] = {
      id: entry.id,
      name: entry.name,
      type: entry.type as ProviderRecord['type'],
      apiType: entry.type === 'ollama' || entry.type === 'openai' ? 'openai-compatible' : 'custom-rest',
      enabled: entry.enabled,
      isCustom: false,
      baseUrl: entry.baseUrl || '',
      priority: entry.type === 'anthropic' || entry.type === 'openai' ? 10 : 50,
      chatPath: entry.urlSuffix || '/chat/completions',
      modelsPath: entry.modelsUrl || '/models',
      headers: entry.headers,
      models: models.length > 0 ? models : [{ id: `${entry.id}-default`, name: `${entry.name} Default` }],
      status: 'ready',
      latencyMs: undefined,
      ttftMs: undefined,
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
  for (const provider of providers) {
    if (!provider.enabled) continue;
    for (const model of provider.models) {
      result.push({
        id: model.id,
        name: model.name || model.id,
        provider: provider.name,
      });
    }
  }
  return result;
});

/** Initialize and hydrate providers from scoped settings or defaults. */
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
        };
      }
      $providers.set(merged);
      return;
    }
  } catch (err) {
    console.warn('[ProvidersBus] Could not read providers from storage:', err);
  }

  $providers.set(buildInitialCanonicalProviders());
}

/** Persist current providers map to scoped settings (stripping API keys — secrets live in OS vault). */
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
  const res = await setVaultSecret(vaultKey, apiKey);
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
      next[id] = { ...current[id], apiKey: secret.value };
      changed = true;
    }
  }
  if (changed) {
    $providers.set(next);
  }
}

/** Reorder provider fallback priorities using a real ordered list of provider IDs. */
export function reorderProvidersFallback(orderedProviderIds: readonly string[]): void {
  const current = $providers.get();
  const next: Record<string, ProviderRecord> = { ...current };
  const seen = new Set<string>();
  let priorityCursor = 10;

  for (const rawId of orderedProviderIds) {
    const id = rawId.trim();
    if (!id || seen.has(id) || !next[id]) continue;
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
}

export interface ProviderMutationResult {
  readonly ok: boolean;
  readonly errorCode?: string;
}

/** Persists a provider only after its credential mutation succeeds. An empty key explicitly deletes the vault entry. */
export async function updateProviderConfig(
  providerId: string,
  updates: Partial<Omit<ProviderRecord, 'id' | 'type' | 'isCustom'>>,
): Promise<ProviderMutationResult> {
  const current = $providers.get();
  const target = current[providerId];
  if (!target) return { ok: false, errorCode: 'provider.not_found' };

  if (updates.apiKey !== undefined) {
    const secretResult = await setProviderApiKeyInVault(providerId, updates.apiKey);
    if (!secretResult.ok) return secretResult;
  }

  const { apiKey, ...configuration } = updates;
  const updated: ProviderRecord = {
    ...target,
    ...configuration,
    ...(apiKey === undefined ? {} : apiKey.trim() ? { apiKey: apiKey.trim() } : { apiKey: undefined }),
    updatedAt: new Date().toISOString(),
  };
  const next = { ...current, [providerId]: updated };
  $providers.set(next);
  persistProviders(next);
  return { ok: true };
}

/** Create a custom provider only after its optional credential is safely stored. */
export async function addCustomProvider(
  payload: CreateCustomProviderPayload,
): Promise<{ readonly record?: ProviderRecord; readonly ok: boolean; readonly errorCode?: string }> {
  const current = $providers.get();
  const id = payload.id || `custom-${Date.now()}`;
  const now = new Date().toISOString();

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
    latencyMs: undefined,
    ttftMs: undefined,
    updatedAt: now,
  };

  const next = { ...current, [id]: newRecord };
  if (payload.apiKey) {
    const secretResult = await setProviderApiKeyInVault(id, payload.apiKey);
    if (!secretResult.ok) return { ok: false, errorCode: secretResult.errorCode };
  }
  $providers.set(next);
  persistProviders(next);
  return { ok: true, record: newRecord };
}

/** Delete a custom provider without leaving an orphaned credential in the OS vault. */
export async function removeCustomProvider(providerId: string): Promise<ProviderMutationResult> {
  const current = $providers.get();
  const target = current[providerId];
  if (!target || !target.isCustom) return { ok: false, errorCode: 'provider.not_found' };
  if (target.apiKey) {
    const secretResult = await setProviderApiKeyInVault(providerId, '');
    if (!secretResult.ok) return secretResult;
  }

  const next = { ...current };
  delete next[providerId];
  $providers.set(next);
  persistProviders(next);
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
    let pingMs = 0;
    let ttftMs = 0;

    if (target.baseUrl.startsWith('http')) {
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
        pingMs = Math.max(1, Date.now() - startTime);
        ttftMs = pingMs;

        if (!res.ok && res.status !== 401 && res.status !== 404) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
      } catch (networkErr: unknown) {
        clearTimeout(timeoutId);
        throw networkErr;
      }
    } else {
      throw new Error(`Invalid baseUrl protocol: ${target.baseUrl}`);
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
        status: 'offline',
        latencyMs: undefined,
        ttftMs: undefined,
        updatedAt: new Date().toISOString(),
      };
      const next = { ...latest, [providerId]: updated };
      $providers.set(next);
      persistProviders(next);
    }

    return {
      providerId,
      pingMs: 0,
      ttftMs: 0,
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

// Hydration is intentionally awaited by consumers before reporting credentials ready.
initProviders();
void hydrateProviderSecretsFromVault();
