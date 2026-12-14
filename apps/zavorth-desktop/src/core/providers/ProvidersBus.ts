import { atom, computed } from 'nanostores';
import type {
  ProviderRecord,
  CreateCustomProviderPayload,
  ProviderLatencyMetric,
  ProviderTelemetryStats,
  ProviderModelItem,
  ProviderCredentialState,
  ModelModality,
} from './ProviderContracts';
import { findCatalogProvider, PROVIDER_CATALOG } from './ProviderCatalog';
import type { CatalogProviderDescriptor } from './ProviderCatalog';
import type { HarnessProviderModelDetail } from '../contracts/IpcContracts.js';
import { desktopBridge } from '../bridge/DesktopBridge';
import { fetchGatewayHttpJson } from '../gateway/gatewayHttpClient';
import { KNOWN_SETTINGS, readScopedSetting, writeScopedSetting } from '../settings/ScopedSettingsStore';
import {
  deleteVaultSecret,
  getVaultCapability,
  getVaultSecret,
  setVaultSecret,
} from '../settings/SecretsVaultClient';
import { rendererLogger } from '../logging/rendererLogger.js';

const PROVIDER_VAULT_KEY_PREFIX = 'provider.apikey.';

const PROVIDERS_STORAGE_KEY = 'zavorth:desktop:providers:v1';
const RECENT_MODELS_STORAGE_KEY = 'zavorth:desktop:recent-models:v1';
const MODEL_VISIBILITY_STORAGE_KEY = 'zavorth:desktop:model-visibility:v1';
const FAVORITE_MODELS_STORAGE_KEY = 'zavorth:desktop:favorite-models:v1';

const LOCAL_PROVIDER_TYPES = new Set(['ollama', 'vllm', 'lmstudio']);

/** Model representation exposed to composer selectors. */
export type { ProviderRecord };

export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly providerId: string;
  readonly contextLength?: number;
  readonly reasoning?: boolean;
  readonly reasoningEfforts?: readonly string[];
  readonly modalities?: readonly ModelModality[];
  readonly isFavorite?: boolean;
  /**
   * `available` means the provider passed a real probe and the model may be
   * selected. `catalog` means the model is known reference data only.
   */
  readonly availability: 'available' | 'catalog';
}

export type ProviderSyncState = 'idle' | 'syncing' | 'ready' | 'error';

export interface ProviderMutationResult {
  readonly ok: boolean;
  readonly errorCode?: string;
  readonly record?: ProviderRecord;
}

export function isLocalProvider(provider: Pick<ProviderRecord, 'type' | 'baseUrl'>): boolean {
  return (
    LOCAL_PROVIDER_TYPES.has(provider.type) ||
    provider.baseUrl.includes('localhost') ||
    provider.baseUrl.includes('127.0.0.1')
  );
}

function requiresCredential(provider: Pick<ProviderRecord, 'type' | 'baseUrl'>): boolean {
  return !isLocalProvider(provider);
}

function credentialStateFor(
  provider: Pick<ProviderRecord, 'type' | 'baseUrl'>,
  hasCredential: boolean,
): ProviderCredentialState {
  if (hasCredential) return 'present';
  return isLocalProvider(provider) ? 'not-required' : 'missing';
}

/**
 * A provider can be probed when the user enabled it and the app has either a
 * credential, a no-credential local runtime, or an explicitly configured
 * custom endpoint. A successful probe is still required for `connected`.
 */
export function isProviderConfigured(provider: ProviderRecord): boolean {
  if (!provider.enabled) return false;
  if (provider.credentialState === 'present' || provider.credentialState === 'not-required') {
    return true;
  }
  return provider.isCustom;
}

export function isProviderConnected(provider: ProviderRecord): boolean {
  return provider.enabled && provider.status === 'connected';
}

function statusAfterConfiguration(provider: ProviderRecord): ProviderRecord['status'] {
  return isProviderConfigured(provider) ? 'configured' : 'unconfigured';
}

function clearMeasuredHealth(provider: ProviderRecord): ProviderRecord {
  return {
    ...provider,
    status: statusAfterConfiguration(provider),
    latencyMs: undefined,
    ttftMs: undefined,
    lastProbeAt: undefined,
    healthError: undefined,
  };
}

function descriptorToRecord(
  descriptor: CatalogProviderDescriptor,
  now: string,
): ProviderRecord {
  return {
    id: descriptor.id,
    name: descriptor.name,
    type: descriptor.type,
    apiType: descriptor.apiType,
    enabled: false,
    isCustom: false,
    baseUrl: descriptor.baseUrl,
    credentialState: descriptor.local ? 'not-required' : 'unknown',
    priority: descriptor.priority,
    chatPath: descriptor.chatPath,
    modelsPath: descriptor.modelsPath,
    headers: descriptor.headers ? { ...descriptor.headers } : undefined,
    models: descriptor.models,
    status: 'unconfigured',
    updatedAt: now,
  };
}

/** Builds the catalog into runtime records with no fabricated health. */
function buildInitialProviders(): Record<string, ProviderRecord> {
  const now = new Date().toISOString();
  return Object.fromEntries(
    PROVIDER_CATALOG.map((descriptor) => [descriptor.id, descriptorToRecord(descriptor, now)]),
  );
}

function buildCustomRecordFromPersisted(
  id: string,
  persisted: Partial<ProviderRecord>,
  now: string,
): ProviderRecord {
  const type = persisted.type ?? 'custom';
  const baseUrl = persisted.baseUrl ?? '';
  const base = {
    id,
    name: persisted.name ?? id,
    type,
    baseUrl,
  } as Pick<ProviderRecord, 'type' | 'baseUrl'>;
  return {
    id,
    name: persisted.name ?? id,
    type,
    apiType: persisted.apiType ?? 'openai-compatible',
    enabled: Boolean(persisted.enabled),
    isCustom: true,
    baseUrl,
    credentialState: persisted.credentialState ?? credentialStateFor(base, false),
    priority: persisted.priority ?? 90,
    chatPath: persisted.chatPath,
    modelsPath: persisted.modelsPath,
    headers: persisted.headers,
    models: persisted.models ?? [],
    status: 'unconfigured',
    updatedAt: now,
  };
}

/**
 * Merges a persisted record onto a catalog record without trusting persisted
 * runtime health. Only user intent and configuration survive a reload; any
 * status, latency or error from a previous session is discarded and must be
 * measured again.
 */
function mergePersistedRecord(
  base: ProviderRecord,
  persisted: Partial<ProviderRecord>,
  now: string,
): ProviderRecord {
  return {
    ...base,
    name: persisted.name ?? base.name,
    enabled: Boolean(persisted.enabled),
    baseUrl: persisted.baseUrl ?? base.baseUrl,
    priority: persisted.priority ?? base.priority,
    chatPath: persisted.chatPath ?? base.chatPath,
    modelsPath: persisted.modelsPath ?? base.modelsPath,
    headers: persisted.headers ?? base.headers,
    // Catalog models win for built-ins; a persisted list is only authoritative
    // for a custom provider whose models the user typed or the gateway found.
    models: base.isCustom
      ? persisted.models?.length
        ? persisted.models
        : base.models
      : base.models.length
        ? base.models
        : (persisted.models ?? []),
    apiKey: undefined,
    credentialState: base.credentialState,
    status: 'unconfigured',
    latencyMs: undefined,
    ttftMs: undefined,
    lastProbeAt: undefined,
    healthError: undefined,
    updatedAt: now,
  };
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

/** State of the last attempt to reconcile providers with the live gateway. */
export const $providerSyncState = atom<ProviderSyncState>('idle');
export const $providerSyncError = atom<string | null>(null);

/** Telemetry statistics derived only from measured values. */
export const $providerStats = computed($providersList, (list): ProviderTelemetryStats => {
  const active = list.filter(isProviderConfigured);
  const connected = list.filter(isProviderConnected);
  const custom = list.filter((provider) => provider.isCustom);
  const latencies = connected
    .map((provider) => provider.latencyMs)
    .filter((value): value is number => typeof value === 'number' && value > 0);
  const ttfts = connected
    .map((provider) => provider.ttftMs)
    .filter((value): value is number => typeof value === 'number' && value > 0);

  const average = (values: readonly number[]): number | null =>
    values.length > 0 ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;

  return {
    totalProviders: list.length,
    activeProviders: active.length,
    connectedProviders: connected.length,
    customProvidersCount: custom.length,
    avgLatencyMs: average(latencies),
    avgTtftMs: average(ttfts),
  };
});

function toModelOption(
  provider: ProviderRecord,
  model: ProviderModelItem,
  favorites: Readonly<Record<string, boolean>>,
  availability: ModelOption['availability'],
): ModelOption {
  return {
    id: model.id,
    name: model.name || model.id,
    provider: provider.name,
    providerId: provider.id,
    contextLength: model.contextLength,
    reasoning: model.reasoning,
    ...(model.reasoningEfforts && model.reasoningEfforts.length > 0
      ? { reasoningEfforts: model.reasoningEfforts }
      : {}),
    modalities: model.modalities,
    isFavorite: Boolean(favorites[`${provider.id}:${model.id}`]),
    availability,
  };
}

/**
 * Models that may actually be selected: the provider is enabled and its most
 * recent real probe succeeded. Catalog entries without a probe never appear
 * here, no matter how well-known the provider is.
 */
export const $availableModels = computed($providersList, (providers): readonly ModelOption[] => {
  const favorites = $favoriteModelsStore.get();
  const result: ModelOption[] = [];
  for (const provider of providers) {
    if (!isProviderConnected(provider)) continue;
    for (const model of provider.models) {
      result.push(toModelOption(provider, model, favorites, 'available'));
    }
  }
  return result;
});

/** Backwards-compatible alias. New code should use `$availableModels`. */
export const $allAvailableModels = $availableModels;

/**
 * Reference models known to the catalog. This list is for discovery and
 * management only; it is never selectable.
 */
export const $catalogModels = computed($providersList, (providers): readonly ModelOption[] => {
  const favorites = $favoriteModelsStore.get();
  const result: ModelOption[] = [];
  for (const provider of providers) {
    for (const model of provider.models) {
      result.push(toModelOption(provider, model, favorites, 'catalog'));
    }
  }
  return result;
});

let runtimeRefresh: Promise<void> | null = null;

/**
 * Reconciles the local provider records with the gateway and probes every
 * provider that is configured. Safe to call repeatedly.
 */
export async function refreshProvidersFromRuntime(): Promise<void> {
  if (runtimeRefresh) return runtimeRefresh;

  runtimeRefresh = (async () => {
    $providerSyncState.set('syncing');
    $providerSyncError.set(null);
    try {
      if (desktopBridge.isElectron) {
        await hydrateProviderSecretsFromVault();
        await syncProvidersFromHarness();
        await probeConfiguredProviders();
      } else {
        await syncProvidersFromWebGateway();
      }
      $providerSyncState.set('ready');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      $providerSyncError.set(message);
      $providerSyncState.set('error');
    } finally {
      runtimeRefresh = null;
    }
  })();

  return runtimeRefresh;
}

/** Initialize and hydrate providers from scoped settings or catalog defaults. */
export function initProviders(): void {
  const now = new Date().toISOString();
  try {
    const parsed = readScopedSetting<Record<string, ProviderRecord> | null>(
      KNOWN_SETTINGS.PROVIDERS,
      null,
      { legacyKey: PROVIDERS_STORAGE_KEY },
    );

    const initial = buildInitialProviders();
    if (parsed && typeof parsed === 'object') {
      for (const [id, record] of Object.entries(parsed)) {
        if (!record || typeof record !== 'object') continue;
        const base = initial[id] ?? buildCustomRecordFromPersisted(id, record, now);
        initial[id] = mergePersistedRecord(base, record, now);
      }
    }
    $providers.set(initial);
  } catch (err) {
    rendererLogger.warn('[ProvidersBus] Could not read providers from storage:', err);
    $providers.set(buildInitialProviders());
  }

  try {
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
  } catch (error) { rendererLogger.debug('Preferences are optional; a malformed preference must not break providers.', error); }

  if (typeof window !== 'undefined') {
    void refreshProvidersFromRuntime();
  }
}

/**
 * Pulls live provider enabled/credential state from the Zavorth harness.
 *
 * The gateway answer is configuration, not health: a provider arrives as
 * `configured` at most. Only `probeProviderLatency` can move it to
 * `connected`.
 */
interface RemoteProviderSyncEntry {
  readonly id: string;
  readonly name?: string;
  readonly enabled: boolean;
  readonly baseUrl?: string;
  readonly hasCredential: boolean;
  readonly models?: readonly string[];
  readonly modelDetails?: readonly HarnessProviderModelDetail[];
}

function reconcileRemoteProviders(
  live: readonly RemoteProviderSyncEntry[],
  options: { readonly markReadyAsConnected?: boolean } = {},
): void {
  const current = { ...$providers.get() };
  let dirty = false;

  for (const remote of live) {
    const existing = current[remote.id];
    const base = existing
      ?? (() => {
        const catalog = findCatalogProvider(remote.id);
        return catalog
          ? descriptorToRecord(catalog, new Date().toISOString())
          : buildCustomRecordFromPersisted(
              remote.id,
              {
                name: remote.name ?? remote.id,
                enabled: false,
                baseUrl: remote.baseUrl ?? '',
                models: (remote.models ?? []).map((id: string) => ({ id, name: id })),
              },
              new Date().toISOString(),
            );
      })();

    const credentialState = credentialStateFor(base, Boolean(remote.hasCredential));
    const configured = remote.enabled && (credentialState === 'present'
      || credentialState === 'not-required'
      || base.isCustom);

    const baseById = new Map(base.models.map((entry) => [entry.id, entry]));
    const detailById = new Map<string, HarnessProviderModelDetail>(
      (remote.modelDetails ?? []).map((entry: HarnessProviderModelDetail) => [entry.id, entry]),
    );
    const nextModels = remote.models?.length
      ? remote.models.map((id: string) => {
          const baseEntry = baseById.get(id);
          const detail = detailById.get(id);
          return {
            ...(baseEntry ?? { id, name: id }),
            id,
            name: detail?.name || baseEntry?.name || id,
            ...(detail?.contextLength !== undefined ? { contextLength: detail.contextLength } : {}),
            ...(detail?.reasoning !== undefined ? { reasoning: detail.reasoning } : {}),
            ...(detail?.reasoningEfforts && detail.reasoningEfforts.length > 0
              ? { reasoningEfforts: detail.reasoningEfforts }
              : {}),
          };
        })
      : base.models;

    const nextStatus = configured
      ? options.markReadyAsConnected
        ? 'connected'
        : 'configured'
      : 'unconfigured';

    current[remote.id] = {
      ...base,
      name: remote.name || base.name,
      enabled: remote.enabled,
      baseUrl: remote.baseUrl || base.baseUrl,
      credentialState,
      models: nextModels,
      status: nextStatus,
      latencyMs: undefined,
      ttftMs: undefined,
      lastProbeAt: undefined,
      healthError: undefined,
      updatedAt: new Date().toISOString(),
    };
    dirty = true;
  }

  if (dirty) {
    $providers.set(current);
    persistProviders(current);
  }
}

interface WebModelPickerRoute {
  readonly providerId?: string;
  readonly providerName?: string;
  readonly ready?: boolean;
  readonly models?: ReadonlyArray<{
    readonly modelId?: string;
    readonly id?: string;
    readonly label?: string;
    readonly modalities?: readonly ModelModality[];
  }>;
}

async function syncProvidersFromWebGateway(): Promise<void> {
  const res = await fetchGatewayHttpJson<{
    readonly picker?: { readonly routes?: readonly WebModelPickerRoute[] } | null;
  }>('/api/onboarding/model-picker?includeAdvanced=true');

  if (!res.ok || !res.data?.picker?.routes?.length) {
    return;
  }

  const byProvider = new Map<
    string,
    {
      name: string;
      ready: boolean;
      models: Set<string>;
      details: Map<string, HarnessProviderModelDetail>;
    }
  >();

  for (const route of res.data.picker.routes) {
    const providerId = String(route.providerId || '').trim();
    if (!providerId) continue;
    const entry = byProvider.get(providerId) ?? {
      name: String(route.providerName || providerId),
      ready: false,
      models: new Set<string>(),
      details: new Map<string, HarnessProviderModelDetail>(),
    };
    if (route.ready) entry.ready = true;
    for (const m of route.models ?? []) {
      const modelId = String(m.modelId || m.id || '').trim();
      if (!modelId) continue;
      entry.models.add(modelId);
      if (!entry.details.has(modelId)) {
        entry.details.set(modelId, {
          id: modelId,
          name: String(m.label || modelId),
        });
      }
    }
    byProvider.set(providerId, entry);
  }

  const entries: RemoteProviderSyncEntry[] = [];
  for (const [id, info] of byProvider.entries()) {
    if (!info.ready) continue;
    entries.push({
      id,
      name: info.name,
      enabled: true,
      hasCredential: true,
      models: Array.from(info.models),
      modelDetails: Array.from(info.details.values()),
    });
  }

  if (entries.length > 0) {
    reconcileRemoteProviders(entries, { markReadyAsConnected: true });
  }
  $providerSyncError.set(null);
}

export async function syncProvidersFromHarness(): Promise<void> {
  if (!desktopBridge.isElectron) {
    await syncProvidersFromWebGateway();
    return;
  }

  try {
    const live = await desktopBridge.providersSync();
    if (!Array.isArray(live) || live.length === 0) {
      $providerSyncError.set('gateway.providers.empty');
      return;
    }
    reconcileRemoteProviders(live);
    $providerSyncError.set(null);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    $providerSyncError.set(message);
    throw error;
  }
}

async function syncProviderUpdateToHarness(record: ProviderRecord, explicitApiKey?: string): Promise<void> {
  if (!desktopBridge.isElectron) return;
  const sanitizedKey =
    explicitApiKey && explicitApiKey !== '••••••••'
      ? explicitApiKey
      : record.apiKey && record.apiKey !== '••••••••'
        ? record.apiKey
        : undefined;
  try {
    const res = await desktopBridge.providersSave({
      id: record.id,
      name: record.name,
      type: record.type,
      enabled: record.enabled,
      baseUrl: record.baseUrl,
      apiKey: sanitizedKey,
      defaultModel: record.models[0]?.id,
      models: record.models.map((model) => model.id),
      isCustom: record.isCustom,
    });
    if (res && res.success === false) {
      rendererLogger.warn(`[ProvidersBus] Failed to persist provider "${record.id}": ${res.error || 'unknown error'}`);
    }
  } catch (err) {
    rendererLogger.warn(`[ProvidersBus] Provider save IPC failed for "${record.id}":`, err);
  }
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
  } catch (error) { rendererLogger.debug('Ignore storage issues in headless test mode', error); }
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
  } catch (error) { rendererLogger.debug('Ignore storage issues in headless test mode', error); }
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
  } catch (error) { rendererLogger.debug('Ignore storage issues in headless test mode', error); }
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
    rendererLogger.warn('[ProvidersBus] Could not persist providers to storage:', err);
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
  const res = await setVaultSecret(vaultKey, apiKey.trim());
  return { ok: res.ok, errorCode: res.ok ? undefined : 'vault.save_failed' };
}

/**
 * Restores secrets from the vault into memory.
 *
 * A missing secret is not silently treated as present: the credential state
 * is downgraded so the selector stops offering the provider until a gateway
 * sync or a new save proves otherwise.
 */
export async function hydrateProviderSecretsFromVault(): Promise<void> {
  const cap = await getVaultCapability();
  if (!cap.available) return;

  const current = $providers.get();
  const next: Record<string, ProviderRecord> = { ...current };
  let changed = false;

  for (const [id, provider] of Object.entries(current)) {
    const secret = await getVaultSecret(`${PROVIDER_VAULT_KEY_PREFIX}${id}`);
    if (secret.ok && typeof secret.value === 'string' && secret.value.length > 0) {
      next[id] = {
        ...provider,
        apiKey: secret.value,
        credentialState: 'present',
        status: statusAfterConfiguration({ ...provider, credentialState: 'present' }),
        updatedAt: new Date().toISOString(),
      };
      changed = true;
      continue;
    }

    if (secret.ok && provider.apiKey !== '••••••••') {
      const credentialState = credentialStateFor(provider, false);
      if (provider.credentialState !== credentialState) {
        next[id] = {
          ...provider,
          apiKey: undefined,
          credentialState,
          updatedAt: new Date().toISOString(),
        };
        changed = true;
      }
    }
  }

  if (changed) {
    $providers.set(next);
  }
}

/** Enable or disable a provider without inventing a health state. */
export function toggleProvider(providerId: string, enabled: boolean): void {
  const current = $providers.get();
  const target = current[providerId];
  if (!target) return;

  const updated = clearMeasuredHealth({
    ...target,
    enabled,
    updatedAt: new Date().toISOString(),
  });

  const next = { ...current, [providerId]: updated };
  $providers.set(next);
  persistProviders(next);
  syncProviderUpdateToHarness(updated);

  if (desktopBridge.isElectron && isProviderConfigured(updated)) {
    void probeProviderLatency(providerId);
  }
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

  const nextCredentialState: ProviderCredentialState =
    apiKey === undefined
      ? latestTarget.credentialState
      : apiKey.trim()
        ? 'present'
        : isLocalProvider(latestTarget)
          ? 'not-required'
          : 'missing';

  const updated = clearMeasuredHealth({
    ...latestTarget,
    ...configuration,
    ...(apiKey === undefined
      ? {}
      : apiKey.trim()
        ? { apiKey: apiKey.trim() }
        : { apiKey: undefined }),
    credentialState: nextCredentialState,
    updatedAt: new Date().toISOString(),
  });

  const next = { ...latest, [providerId]: updated };
  $providers.set(next);
  persistProviders(next);
  await syncProviderUpdateToHarness(updated, updates.apiKey);

  if (desktopBridge.isElectron && isProviderConfigured(updated)) {
    await probeProviderLatency(providerId);
  }
  return { ok: true, record: $providers.get()[providerId] ?? updated };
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
    : []
  ).map((modelName) => ({
    id: `${payload.prefix ? `${payload.prefix}/` : ''}${modelName.trim()}`,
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
    credentialState: payload.apiKey?.trim()
      ? 'present'
      : payload.baseUrl.includes('localhost') || payload.baseUrl.includes('127.0.0.1')
        ? 'not-required'
        : 'unknown',
    priority: 90,
    chatPath: payload.chatPath || (payload.apiType === 'openai-compatible' ? '/chat/completions' : '/generate'),
    modelsPath: payload.modelsPath || (payload.apiType === 'openai-compatible' ? '/models' : '/list'),
    headers: payload.customHeaders,
    models: customModels,
    status: 'configured',
    updatedAt: now,
  };

  const next = { ...current, [id]: newRecord };
  $providers.set(next);
  persistProviders(next);
  await syncProviderUpdateToHarness(newRecord, payload.apiKey);

  if (desktopBridge.isElectron) {
    await probeProviderLatency(id);
  }
  return { ok: true, record: $providers.get()[id] ?? newRecord };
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

function applyProbeResult(providerId: string, update: Partial<ProviderRecord>): void {
  const latest = $providers.get();
  const target = latest[providerId];
  if (!target) return;
  const next = {
    ...latest,
    [providerId]: {
      ...target,
      ...update,
      updatedAt: new Date().toISOString(),
    },
  };
  $providers.set(next);
  persistProviders(next);
}

function normalizeProbeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * Probes a provider and records only measured values.
 *
 * A failed probe produces `status: 'error'` and no latency. The previous
 * implementation stored 999 ms and a TTFT derived from ping, which made an
 * unreachable provider look measurable. Unknown stays unknown.
 */
export async function probeProviderLatency(providerId: string): Promise<ProviderLatencyMetric> {
  const current = $providers.get();
  const target = current[providerId];
  const measuredAt = new Date().toISOString();

  if (!target) {
    return {
      providerId,
      measuredAt,
      isHealthy: false,
      errorMessage: 'provider.not_found',
    };
  }

  $providers.set({
    ...current,
    [providerId]: { ...target, status: 'connecting', healthError: undefined },
  });

  const startedAt = Date.now();

  try {
    let pingMs: number | undefined;
    let ttftMs: number | undefined;

    if (desktopBridge.isElectron) {
      const result = await desktopBridge.providersTest({
        id: providerId,
        baseUrl: target.baseUrl,
        apiKey: target.apiKey && target.apiKey !== '••••••••' ? target.apiKey : undefined,
        defaultModel: target.models[0]?.id,
      });
      if (!result.ok) {
        throw new Error(result.error || 'provider.probe.failed');
      }
      pingMs = typeof result.latencyMs === 'number' ? result.latencyMs : Date.now() - startedAt;
      const measuredTtft = (result as { ttftMs?: unknown }).ttftMs;
      ttftMs = typeof measuredTtft === 'number' ? measuredTtft : undefined;
    } else {
      if (!/^https?:\/\//i.test(target.baseUrl)) {
        throw new Error('provider.probe.requires_desktop');
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      try {
        const probeUrl = `${target.baseUrl.replace(/\/$/, '')}${target.modelsPath ?? ''}`;
        const response = await fetch(probeUrl, {
          method: 'GET',
          headers: {
            ...(target.apiKey && target.apiKey !== '••••••••'
              ? { Authorization: `Bearer ${target.apiKey}` }
              : {}),
            ...(target.headers ?? {}),
          },
          signal: controller.signal,
        });
        pingMs = Math.max(1, Date.now() - startedAt);

        if (response.status === 401 || response.status === 403) {
          throw new Error(`provider.probe.credential_rejected (HTTP ${response.status})`);
        }
        if (!response.ok) {
          throw new Error(`provider.probe.http_${response.status}`);
        }
      } catch (error: unknown) {
        if (error instanceof Error && error.name === 'AbortError') {
          throw new Error('provider.probe.timeout');
        }
        throw error;
      } finally {
        clearTimeout(timeoutId);
      }
    }

    const metric: ProviderLatencyMetric = {
      providerId,
      pingMs,
      ttftMs,
      measuredAt,
      isHealthy: true,
    };

    applyProbeResult(providerId, {
      status: 'connected',
      latencyMs: pingMs,
      ttftMs,
      lastProbeAt: measuredAt,
      healthError: undefined,
    });

    return metric;
  } catch (error: unknown) {
    const errorMessage = normalizeProbeError(error);
    applyProbeResult(providerId, {
      status: 'error',
      latencyMs: undefined,
      ttftMs: undefined,
      lastProbeAt: measuredAt,
      healthError: errorMessage,
    });

    return {
      providerId,
      measuredAt,
      isHealthy: false,
      errorMessage,
    };
  }
}

/** Probes every provider that is enabled and configured. */
export async function probeConfiguredProviders(): Promise<readonly ProviderLatencyMetric[]> {
  const current = $providers.get();
  const probeable = Object.values(current).filter(isProviderConfigured);
  return Promise.all(probeable.map((provider) => probeProviderLatency(provider.id)));
}

/** Backwards-compatible alias. New code should use `probeConfiguredProviders`. */
export const probeAllProviders = probeConfiguredProviders;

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
