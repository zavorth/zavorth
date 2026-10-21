import * as fs from 'fs';
import * as path from 'path';
import { UNIVERSAL_PROVIDER_CATALOG, type ProviderCatalogEntry } from './UniversalProviderCatalog.js';
import { resolveZavorthLocalStateFile } from '../../../config/localStatePaths.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

export type RegisteredProvider = ProviderCatalogEntry & {
  baseUrl?: string | null;
  apiKeyEnv?: string | null;
  /** Vault reference of the provider credential (the durable pointer). */
  secretRef?: string | null;
  models?: string[];
  custom: boolean;
};

export type ProviderCatalogRegistration = {
  id: string;
  name: string;
  baseUrl?: string | null;
  apiKeyEnv?: string | null;
  secretRef?: string | null;
  defaultModel?: string | null;
  models?: string[];
  category?: ProviderCatalogEntry['category'];
  envKey?: string;
  protocol?: ProviderCatalogEntry['protocol'];
  runtimeSupported?: boolean;
};

export type ProviderCatalogUpdate = Partial<Omit<ProviderCatalogRegistration, 'id'>>;

export type ProviderReadinessKind = 'ready' | 'awaiting_credentials' | 'missing_configuration' | 'unsupported';

export type ProviderReadiness = {
  providerId: string;
  kind: ProviderReadinessKind;
  reasons: string[];
};

type PersistedProvidersFile = {
  schemaVersion: 1;
  providers: Array<Omit<RegisteredProvider, 'custom'>>;
};

const DEFAULT_CATEGORY: ProviderCatalogEntry['category'] = 'cloud';
const DEFAULT_PROTOCOL: ProviderCatalogEntry['protocol'] = 'openai_compatible';

function normalizeId(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function normalizeEnvKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeModels(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const models = value
    .filter((model): model is string => typeof model === 'string')
    .map((model) => model.trim())
    .filter(Boolean);
  return models.length > 0 ? models : undefined;
}

export class ProviderCatalogRegistry {
  private readonly entries = new Map<string, RegisteredProvider>();
  private filePath: string | null = null;

  constructor(runtime?: { filePath?: string | null; seed?: readonly ProviderCatalogEntry[] }) {
    this.filePath = runtime?.filePath ?? null;
    for (const entry of runtime?.seed ?? UNIVERSAL_PROVIDER_CATALOG) {
      this.entries.set(entry.id.toLowerCase(), { ...entry, custom: false });
    }
    this.loadPersisted();
  }

  configure(options: { filePath?: string | null }): void {
    this.filePath = options.filePath ?? null;
    this.loadPersisted();
  }

  getProvidersFilePath(): string {
    if (this.filePath) {
      return this.filePath;
    }
    return process.env.ZAVORTH_PROVIDERS_FILE || resolveZavorthLocalStateFile('providers.json');
  }

  register(input: ProviderCatalogRegistration): RegisteredProvider {
    const id = normalizeId(input.id);
    if (!id) {
      throw new Error('Provider registration requires an id.');
    }
    if (!input.name?.trim()) {
      throw new Error('Provider registration requires a name.');
    }
    const apiKeyEnv = input.apiKeyEnv ? normalizeEnvKey(input.apiKeyEnv) : null;
    const entry: RegisteredProvider = {
      id,
      name: input.name.trim(),
      category: input.category || DEFAULT_CATEGORY,
      envKey: apiKeyEnv || normalizeEnvKey(input.envKey || `${id}_API_KEY`),
      defaultModel: input.defaultModel || undefined,
      models: normalizeModels(input.models),
      protocol: input.protocol || DEFAULT_PROTOCOL,
      runtimeSupported: input.runtimeSupported ?? true,
      baseUrl: input.baseUrl?.trim() || null,
      apiKeyEnv,
      secretRef: input.secretRef?.trim() || null,
      custom: true,
    };
    this.entries.set(id, entry);
    this.persist();
    return entry;
  }

  /**
   * Registers an official (non-custom) provider entry derived from the remote
   * model catalog. Official entries are in-process only and are never persisted
   * to the operator providers file: their source of truth is the synced remote
   * catalog, re-derived on every sync. Curated and custom entries always win.
   */
  registerOfficial(input: ProviderCatalogRegistration): RegisteredProvider | null {
    const id = normalizeId(input.id);
    if (!id || !input.name?.trim()) {
      return null;
    }
    const apiKeyEnv = input.apiKeyEnv ? normalizeEnvKey(input.apiKeyEnv) : null;
    const entry: RegisteredProvider = {
      id,
      name: input.name.trim(),
      category: input.category || DEFAULT_CATEGORY,
      envKey: apiKeyEnv || normalizeEnvKey(input.envKey || `${id}_API_KEY`),
      defaultModel: input.defaultModel || undefined,
      models: normalizeModels(input.models),
      protocol: input.protocol || DEFAULT_PROTOCOL,
      runtimeSupported: input.runtimeSupported ?? true,
      baseUrl: input.baseUrl?.trim() || null,
      apiKeyEnv,
      custom: false,
    };
    const existing = this.entries.get(id);
    if (existing) {
      return null;
    }
    this.entries.set(id, entry);
    return entry;
  }

  update(id: string, patch: ProviderCatalogUpdate): RegisteredProvider | null {
    const existing = this.get(id);
    if (!existing) {
      return null;
    }
    const merged: ProviderCatalogRegistration = {
      id: existing.id,
      name: patch.name?.trim() || existing.name,
      baseUrl: patch.baseUrl !== undefined ? patch.baseUrl?.trim() || null : existing.baseUrl,
      apiKeyEnv: patch.apiKeyEnv !== undefined ? (patch.apiKeyEnv ? normalizeEnvKey(patch.apiKeyEnv) : null) : existing.apiKeyEnv,
      secretRef: patch.secretRef !== undefined ? (patch.secretRef?.trim() || null) : existing.secretRef,
      defaultModel: patch.defaultModel !== undefined ? patch.defaultModel || null : existing.defaultModel || null,
      models: patch.models !== undefined ? patch.models : existing.models,
      category: patch.category || existing.category,
      envKey: patch.envKey || existing.envKey,
      protocol: patch.protocol || existing.protocol,
      runtimeSupported: patch.runtimeSupported ?? existing.runtimeSupported,
    };
    return this.register(merged);
  }

  /**
   * Registers a config-driven custom provider for the current process only.
   * Ephemeral entries are never persisted: their source of truth is the
   * declaring config file, re-read on every bootstrap (inline credentials
   * would otherwise dangle across processes).
   */
  registerEphemeralCustom(input: ProviderCatalogRegistration): RegisteredProvider | null {
    const id = normalizeId(input.id);
    if (!id || !input.name?.trim()) {
      return null;
    }
    const apiKeyEnv = input.apiKeyEnv ? normalizeEnvKey(input.apiKeyEnv) : null;
    const entry: RegisteredProvider = {
      id,
      name: input.name.trim(),
      category: input.category || DEFAULT_CATEGORY,
      envKey: apiKeyEnv || normalizeEnvKey(input.envKey || `${id}_API_KEY`),
      defaultModel: input.defaultModel || undefined,
      models: normalizeModels(input.models),
      protocol: input.protocol || DEFAULT_PROTOCOL,
      runtimeSupported: input.runtimeSupported ?? true,
      baseUrl: input.baseUrl?.trim() || null,
      apiKeyEnv,
      secretRef: input.secretRef?.trim() || null,
      custom: true,
    };
    this.entries.set(id, entry);
    return entry;
  }

  unregister(id: string): boolean {
    const key = normalizeId(id);
    const existed = this.entries.delete(key);
    if (existed) {
      this.persist();
    }
    return existed;
  }

  get(id: string): RegisteredProvider | null {
    return this.entries.get(normalizeId(id)) || null;
  }

  has(id: string): boolean {
    return this.entries.has(normalizeId(id));
  }

  getAll(): RegisteredProvider[] {
    return Array.from(this.entries.values());
  }

  getCustomProviders(): RegisteredProvider[] {
    return this.getAll().filter((entry) => entry.custom);
  }

  knownKeys(): Set<string> {
    const keys = new Set<string>();
    for (const entry of this.entries.values()) {
      keys.add(entry.id.toLowerCase());
      keys.add(entry.name.toLowerCase());
    }
    return keys;
  }

  readiness(id: string): ProviderReadiness | null {
    const entry = this.get(id);
    if (!entry) {
      return null;
    }
    if (!entry.runtimeSupported) {
      return {
        providerId: entry.id,
        kind: 'unsupported',
        reasons: ['Provider is not marked as runtime supported.'],
      };
    }
    if (!entry.custom) {
      return {
        providerId: entry.id,
        kind: 'ready',
        reasons: ['Provider is registered in the curated catalog and runtime supported.'],
      };
    }
    if (!entry.baseUrl) {
      return {
        providerId: entry.id,
        kind: 'missing_configuration',
        reasons: ['No base URL is configured for this provider.'],
      };
    }
    if (entry.secretRef) {
      // A vault reference is the durable credential pointer: the catalog holds
      // references, it does not resolve secrets. Resolution belongs to the
      // runtime, which fails closed when the reference cannot be resolved.
      return { providerId: entry.id, kind: 'ready', reasons: [] };
    }
    if (entry.apiKeyEnv && !process.env[entry.apiKeyEnv]) {
      return {
        providerId: entry.id,
        kind: 'awaiting_credentials',
        reasons: [`Credential ${entry.apiKeyEnv} is not present in the environment.`],
      };
    }
    return { providerId: entry.id, kind: 'ready', reasons: [] };
  }

  async probeReadiness(
    id: string,
    options?: { fetchImpl?: typeof globalThis.fetch; timeoutMs?: number },
  ): Promise<(ProviderReadiness & { endpointReachable: boolean; probeMs: number; probeError?: string }) | null> {
    const base = this.readiness(id);
    if (!base) {
      return null;
    }
    if (base.kind === 'unsupported' || base.kind === 'missing_configuration') {
      return { ...base, endpointReachable: false, probeMs: 0 };
    }
    const entry = this.get(id);
    if (!entry?.baseUrl) {
      return { ...base, endpointReachable: false, probeMs: 0 };
    }
    const fetchFn = options?.fetchImpl ?? globalThis.fetch;
    const timeoutMs = options?.timeoutMs ?? 5000;
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetchFn(entry.baseUrl, {
        method: 'HEAD',
        signal: controller.signal,
        redirect: 'follow',
      });
      clearTimeout(timer);
      const probeMs = Date.now() - start;
      return {
        ...base,
        endpointReachable: res.status < 500,
        probeMs,
        probeError: res.status >= 500 ? `HTTP ${res.status}` : undefined,
      };
    } catch (error: unknown) {
      const probeMs = Date.now() - start;
      const err = asErrorLike(error);
      return {
        ...base,
        endpointReachable: false,
        probeMs,
        probeError: err.message || 'Network error',
      };
    }
  }

  reload(): void {
    this.loadPersisted();
  }

  private loadPersisted(): void {
    const filePath = this.getProvidersFilePath();
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const data = JSON.parse(raw) as Partial<PersistedProvidersFile>;
        const providers = Array.isArray(data?.providers) ? data.providers : [];
        for (const provider of providers) {
          const id = normalizeId(provider.id);
          if (!id || !provider.name?.trim()) {
            continue;
          }
          const apiKeyEnv = provider.apiKeyEnv ? normalizeEnvKey(provider.apiKeyEnv) : null;
          this.entries.set(id, {
            id,
            name: provider.name.trim(),
            category: provider.category || DEFAULT_CATEGORY,
            envKey: provider.envKey || apiKeyEnv || normalizeEnvKey(`${id}_API_KEY`),
            defaultModel: provider.defaultModel || undefined,
            models: normalizeModels(provider.models),
            protocol: provider.protocol || DEFAULT_PROTOCOL,
            runtimeSupported: provider.runtimeSupported ?? true,
            baseUrl: provider.baseUrl || null,
            apiKeyEnv,
            custom: true,
          });
        }
      } catch (error: unknown) {
        const err = asErrorLike(error);
        logger.warn('[ProviderCatalogRegistry] Failed to load persisted providers; using curated catalog only.', {
          filePath,
          error: err.message,
        });
      }
    }

    this.loadRemoteOfficials();
  }

  private getRemoteOfficialsFilePath(): string {
    const providersFile = this.getProvidersFilePath();
    return path.join(path.dirname(providersFile), 'remote-official-providers.json');
  }

  private loadRemoteOfficials(): void {
    const filePath = this.getRemoteOfficialsFilePath();
    if (!fs.existsSync(filePath)) {
      return;
    }
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const data = JSON.parse(raw) as Partial<PersistedProvidersFile>;
      const providers = Array.isArray(data?.providers) ? data.providers : [];
      for (const provider of providers) {
        const id = normalizeId(provider.id);
        if (!id || !provider.name?.trim() || this.entries.has(id)) {
          continue;
        }
        const apiKeyEnv = provider.apiKeyEnv ? normalizeEnvKey(provider.apiKeyEnv) : null;
        this.entries.set(id, {
          id,
          name: provider.name.trim(),
          category: provider.category || DEFAULT_CATEGORY,
          envKey: provider.envKey || apiKeyEnv || normalizeEnvKey(`${id}_API_KEY`),
          defaultModel: provider.defaultModel || undefined,
          models: normalizeModels(provider.models),
          protocol: provider.protocol || DEFAULT_PROTOCOL,
          runtimeSupported: provider.runtimeSupported ?? true,
          baseUrl: provider.baseUrl || null,
          apiKeyEnv,
          custom: false,
        });
      }
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[ProviderCatalogRegistry] Failed to load remote official providers; keeping curated only.', {
        filePath,
        error: err.message,
      });
    }
  }

  private persist(): void {
    const filePath = this.getProvidersFilePath();
    const providers = this.getCustomProviders().map(({ custom: _custom, ...rest }) => rest);
    const payload: PersistedProvidersFile = { schemaVersion: 1, providers };
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.error('[ProviderCatalogRegistry] Failed to persist providers.', { filePath, error: err.message });
    }
  }
}

export const providerCatalogRegistry = new ProviderCatalogRegistry();
