import fs from 'fs';
import path from 'path';
import { safeParseInt } from '../../../ai-gateway/shared/utils/safeParseInt.js';
import {
  buildCloudflareAiGatewayBaseUrl,
  normalizeBearerToken,
  normalizeUrl,
  parseList,
  parseStringMap,
} from '../configHelpers';
import { loadZavorthYaml, type PersistedProviderSettings, type ProviderSettings, ProviderSettingsSchema } from '../zavorthYaml';
import { loadBridgeYaml, loadGatewayYaml } from '../gatewayGate.js';
import { yamlFirst } from '../yamlPrecedence.js';
import { loadAutomationsYaml } from '../automationsGate.js';

export type { ProviderSettings };
export { ProviderSettingsSchema };

/**
 * Lazy vault resolver for persisted `secretRef` / `keyPoolRefs` values.
 *
 * The store lives in the provider domain tier and is reached through a lazy
 * dynamic require (same pattern as the runtime config port) so this shared
 * config module keeps no static dependency on the domain. Resolution must
 * happen lazily: `buildProviderConfig` runs while `config` is still being
 * constructed, and the secret store's database singleton reads `config`,
 * which would close a require cycle if resolved eagerly.
 */
type ProviderSecretStoreModule = {
  LocalEncryptedProviderSecretStore: {
    getInstance(): { getSecretSync(secretRef: string): string | null };
  };
};

let cachedSecretStoreModule: ProviderSecretStoreModule | null = null;

/**
 * Plaintext credentials resolved per secretRef, cached for the process
 * lifetime. Secret refs are immutable (saving a new key mints a new ref), so
 * a per-ref cache never goes stale — and it keeps repeated ladder resolutions
 * from paying the PBKDF2 decryption cost on every call.
 */
const resolvedSecretRefCache = new Map<string, string>();

function loadProviderSecretStoreModule(): ProviderSecretStoreModule | null {
  if (cachedSecretStoreModule) {
    return cachedSecretStoreModule;
  }
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    return null;
  }
  try {
    cachedSecretStoreModule = dynamicRequire(
      '../../../domain/providers/application/services/ProviderSecretStore.js',
    ) as ProviderSecretStoreModule;
    return cachedSecretStoreModule;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[providerConfig] Provider secret store module failed to load: ${message}`);
    return null;
  }
}

/**
 * Resolves a persisted vault reference to its plaintext credential.
 * Fail-closed: an unresolvable ref yields an empty credential (the runtime
 * then reports missing credentials for the provider) and the failure is
 * logged, never silently dropped.
 */
export function resolveProviderSecretRefSync(secretRef: string | undefined): string {
  const cleanRef = String(secretRef || '').trim();
  if (!cleanRef) {
    return '';
  }
  const cached = resolvedSecretRefCache.get(cleanRef);
  if (cached !== undefined) {
    return cached;
  }
  const storeModule = loadProviderSecretStoreModule();
  if (!storeModule) {
    console.warn('[providerConfig] Provider secret store unavailable; cannot resolve secretRef.');
    return '';
  }
  try {
    const resolved = storeModule.LocalEncryptedProviderSecretStore.getInstance().getSecretSync(cleanRef) || '';
    resolvedSecretRefCache.set(cleanRef, resolved);
    return resolved;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[providerConfig] Failed to resolve provider secretRef: ${message}`);
    return '';
  }
}

export function resolveProviderSecretRefsSync(secretRefs: string[] | undefined): string[] {
  if (!secretRefs || secretRefs.length === 0) {
    return [];
  }
  return secretRefs
    .map((ref) => resolveProviderSecretRefSync(ref))
    .filter((key) => key.length > 0);
}

function parseBooleanFlag(rawValue: string | undefined, fallback: boolean): boolean {
  const normalized = String(rawValue ?? '').trim().toLowerCase();
  if (!normalized) {
    return fallback;
  }
  return !['0', 'false', 'no', 'off', 'disabled'].includes(normalized);
}

function parsePositiveInt(rawValue: string | undefined, fallback: number): number {
  const parsed = safeParseInt(rawValue, fallback);
  return parsed > 0 ? parsed : fallback;
}

function getEnv(key: string, fallback = ''): string {
  return process.env[key] || fallback;
}

function getEnvBool(key: string, fallback = false): boolean {
  return parseBooleanFlag(process.env[key], fallback);
}

function getEnvInt(key: string, fallback: number): number {
  return parsePositiveInt(process.env[key], fallback);
}

function getEnvUrl(key: string, fallback = ''): string {
  return normalizeUrl(process.env[key] || fallback);
}

/** Per-vendor primary credential env fallbacks (declared data, not behavior branches). */
const PRIMARY_KEY_ENV_FALLBACKS: Record<string, string> = {
  GEMINI: 'GOOGLE_API_KEY',
  ELEVENLABS: 'XI_API_KEY',
};

/**
 * Generic provider key pool collection.
 * Reads primary [PREFIX]_API_KEY, declared env fallbacks and rotated [PREFIX]_API_KEY_2..10.
 */
export function collectProviderKeyPool(
  vendorKeyPrefix: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const pool: string[] = [];
  const seen = new Set<string>();
  const prefix = vendorKeyPrefix.toUpperCase();

  const candidates: (string | undefined)[] = [
    env[`${prefix}_API_KEY`],
    env[PRIMARY_KEY_ENV_FALLBACKS[prefix] || ''],
  ];

  for (let i = 2; i <= 10; i += 1) {
    candidates.push(env[`${prefix}_API_KEY_${i}`]);
  }

  for (const raw of candidates) {
    const key = String(raw || '').trim();
    if (key.length >= 10 && !seen.has(key)) {
      seen.add(key);
      pool.push(key);
    }
  }

  return pool;
}

/**
 * Env-only provider settings. Used for boot-time snapshots (the deprecated
 * accessors) where vault resolution must NOT happen: the config root is still
 * being constructed, and the secret store reads `config` — resolving there
 * would close a require cycle.
 */
function readEnvProviderSettings(providerId: string, env: NodeJS.ProcessEnv): ProviderSettings {
  const normalized = providerId.trim().toLowerCase();
  const prefix = normalized.toUpperCase();
  const rawKey = env[`${prefix}_API_KEY`] || env[PRIMARY_KEY_ENV_FALLBACKS[prefix] || ''];
  const apiKey = String(rawKey || '').trim();
  const keyPool = collectProviderKeyPool(prefix, env);
  const baseUrl = String(env[`${prefix}_BASE_URL`] || env[`${prefix}_API_BASE_URL`] || '').trim();
  return {
    apiKey,
    keyPool,
    baseUrl,
    extra: {},
    secretRef: undefined,
    keyPoolRefs: [],
  };
}

/**
 * Reads the persisted (vault-reference) settings of a provider from
 * zavorth.yml. Returns null when the file carries no entry for that provider.
 *
 * A plaintext-credential file is reported loudly and treated as "no persisted
 * settings": the plaintext key can never be read (the persisted schema rejects
 * it), so the provider simply falls back to ambient env credentials.
 */
function readPersistedProviderSettings(providerId: string): PersistedProviderSettings | null {
  try {
    const yamlConfig = loadZavorthYaml();
    const settings = yamlConfig.providers?.settings as Record<string, PersistedProviderSettings> | undefined;
    return settings?.[providerId.trim().toLowerCase()] ?? null;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[providerConfig] Persisted provider settings unavailable for '${providerId}': ${message}`);
    return null;
  }
}

export function getProviderSettings(
  providerId: string,
  env: NodeJS.ProcessEnv = process.env,
): ProviderSettings {
  const envSettings = readEnvProviderSettings(providerId, env);
  const normalized = providerId.trim().toLowerCase();

  // Phase 3: a persisted vault reference is an explicit operator act and
  // outranks ambient env credentials, mirroring the old "YAML apiKey beats
  // env" precedence.
  const persisted = readPersistedProviderSettings(normalized);
  const vaultApiKey = resolveProviderSecretRefSync(persisted?.secretRef);
  const vaultKeyPool = resolveProviderSecretRefsSync(persisted?.keyPoolRefs);

  return {
    apiKey: vaultApiKey || envSettings.apiKey,
    keyPool: vaultKeyPool.length > 0 ? vaultKeyPool : envSettings.keyPool,
    baseUrl: persisted?.baseUrl || envSettings.baseUrl,
    extra: persisted?.extra || {},
    secretRef: persisted?.secretRef,
    keyPoolRefs: persisted?.keyPoolRefs || [],
  };
}

/**
 * Explicit operator selection, read live (unlike the snapshot config): an
 * explicitly set provider/model env outranks a persisted picker default but
 * never request-level or mid-session explicit choices.
 */
export function readExplicitProviderSelection(
  env: Readonly<Record<string, string | undefined>> = process.env,
): { provider: string; model: string } {
  const provider = String(
    env.LLM_PROVIDER || env.ZAVORTH_PROVIDER || env.ZAVORTH_LLM_PROVIDER || '',
  ).trim().toLowerCase();
  const model = String(env.ZAVORTH_MODEL_ID || env.ZAVORTH_MODEL || '').trim();
  return { provider, model };
}

/** Empty by default — fallbacks only when the user configures them. */
export const DEFAULT_ECHO_LLM_FALLBACK_ORDER = [] as const;

export function parseEchoLlmFallbackOrder(rawValue: string | undefined): string[] {
  const seen = new Set<string>();
  return parseList(rawValue || '')
    .map((provider) => provider.trim().toLowerCase())
    .filter((provider) => {
      if (!provider || seen.has(provider)) {
        return false;
      }
      seen.add(provider);
      return true;
    });
}

type PersistedProviderPreference = {
  providerId: string;
  modelId: string | null;
  secondaryModelId: string | null;
  routeId: string | null;
  familyId: string | null;
};

function readPersistedProviderPreference(projectRoot?: string): PersistedProviderPreference | null {
  if (!projectRoot) {
    return null;
  }
  const preferencePath = path.join(projectRoot, 'data', 'runtime', 'provider-selection-preferences.json');
  try {
    const parsed = JSON.parse(fs.readFileSync(preferencePath, 'utf8')) as Partial<PersistedProviderPreference>;
    const providerId = String(parsed.providerId || '').trim().toLowerCase();
    if (!providerId) {
      return null;
    }
    return {
      providerId,
      modelId: String(parsed.modelId || '').trim() || null,
      secondaryModelId: String(parsed.secondaryModelId || '').trim() || null,
      routeId: String(parsed.routeId || '').trim() || null,
      familyId: String(parsed.familyId || '').trim() || null,
    };
  } catch {
    return null;
  }
}

export function buildProviderConfig(projectRoot?: string) {
  const persistedPreference = readPersistedProviderPreference(projectRoot);
  const directProviderDebug = getEnvBool('ZAVORTH_DIRECT_PROVIDER_DEBUG', false);
  const envProvider = getEnv('LLM_PROVIDER', getEnv('ZAVORTH_PROVIDER', getEnv('ZAVORTH_LLM_PROVIDER', ''))).trim().toLowerCase();
  const preferredProvider = String(persistedPreference?.providerId || '').trim().toLowerCase();
  const selectedProvider = String(envProvider || preferredProvider || '').trim();
  const selectedModel = String(getEnv('ZAVORTH_MODEL_ID', getEnv('ZAVORTH_MODEL', persistedPreference?.modelId || ''))).trim();

  const yamlConfig = loadZavorthYaml(projectRoot);
  const yamlCustomProviders = yamlConfig.providers?.settings || {};

  // Generic provider settings dynamic store
  const providers: Record<string, ProviderSettings> = {};

  // Scan environment for dynamically configured providers (e.g. *_API_KEY)
  for (const envKey of Object.keys(process.env)) {
    if (
      envKey.endsWith('_API_KEY') &&
      !envKey.includes('_INTERACTIONS_') &&
      !envKey.includes('_TRANSCRIPTION_') &&
      !envKey.includes('_VOICE_')
    ) {
      const vendorId = envKey.replace(/_API_KEY(_\d+)?$/, '').toLowerCase();
      if (vendorId && !providers[vendorId]) {
        providers[vendorId] = {
          apiKey: getEnv(envKey),
          keyPool: collectProviderKeyPool(vendorId),
          baseUrl: getEnvUrl(`${vendorId.toUpperCase()}_BASE_URL`),
          extra: {},
          secretRef: undefined,
          keyPoolRefs: [],
        };
      }
    }
  }

  // Merge any custom providers declared in zavorth.yml.
  // Phase 3: persisted settings carry vault references (`secretRef` /
  // `keyPoolRefs`), never plaintext credentials. References are stored on the
  // runtime entry and resolved lazily inside getProviderSettings, after the
  // config root is fully constructed.
  for (const [providerId, customSettings] of Object.entries(
    (yamlCustomProviders || {}) as Record<string, PersistedProviderSettings>,
  )) {
    const norm = providerId.trim().toLowerCase();
    const existing = providers[norm] || { apiKey: '', keyPool: [], baseUrl: '', extra: {}, secretRef: undefined, keyPoolRefs: [] as string[] };
    providers[norm] = {
      apiKey: existing.apiKey,
      keyPool: existing.keyPool,
      baseUrl: customSettings.baseUrl || existing.baseUrl,
      extra: { ...existing.extra, ...(customSettings.extra || {}) },
      secretRef: customSettings.secretRef || existing.secretRef,
      keyPoolRefs: customSettings.keyPoolRefs?.length ? customSettings.keyPoolRefs : existing.keyPoolRefs,
    };
  }

  const getProviderSettings = (providerId: string): ProviderSettings => {
    const normalized = providerId.trim().toLowerCase();
    const prefix = normalized.toUpperCase();
    const mapped = providers[normalized];
    if (mapped) {
      // Vault references outrank ambient env credentials, mirroring the
      // previous precedence where an explicit zavorth.yml apiKey overrode env.
      const vaultApiKey = resolveProviderSecretRefSync(mapped.secretRef);
      const vaultKeyPool = resolveProviderSecretRefsSync(mapped.keyPoolRefs);
      return {
        apiKey: vaultApiKey || mapped.apiKey || '',
        keyPool: vaultKeyPool.length > 0 ? vaultKeyPool : mapped.keyPool,
        baseUrl: mapped.baseUrl || '',
        extra: mapped.extra || {},
        secretRef: mapped.secretRef,
        keyPoolRefs: mapped.keyPoolRefs || [],
      };
    }
    return {
      apiKey: getEnv(`${prefix}_API_KEY`),
      keyPool: collectProviderKeyPool(prefix),
      baseUrl: getEnvUrl(`${prefix}_BASE_URL`),
      extra: {},
      secretRef: undefined,
      keyPoolRefs: [],
    };
  };

  /**
   * Resolve settings for a provider derived from its primary credential env name.
   * Boot-time snapshot: env only, no vault resolution (the config root is still
   * under construction here).
   */
  const settingsForEnvKey = (envKey: string): ProviderSettings =>
    readEnvProviderSettings(envKey.replace(/_API_KEY$/u, '').toLowerCase(), process.env);


  const hasEnvEchoOverride =
    process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER !== undefined ||
    process.env.ZAVORTH_ECHO_FALLBACK_ORDER !== undefined ||
    process.env.ZAVORTH_PROVIDER_FALLBACK_ORDER !== undefined;

  const configuredEchoOrder = hasEnvEchoOverride
    ? parseEchoLlmFallbackOrder(
        getEnv(
          'ZAVORTH_ECHO_LLM_FALLBACK_ORDER',
          getEnv('ZAVORTH_ECHO_FALLBACK_ORDER', getEnv('ZAVORTH_PROVIDER_FALLBACK_ORDER')),
        ),
      )
    : yamlConfig.providers?.echoFallbackOrder && yamlConfig.providers.echoFallbackOrder.length > 0
      ? yamlConfig.providers.echoFallbackOrder
      : [...DEFAULT_ECHO_LLM_FALLBACK_ORDER];

  return {
    // Generic Providers Map & Resolution
    providers,
    getProviderSettings,

    // LLM Provider selection
    llmProvider: selectedProvider,
    providerConfigured: Boolean(selectedProvider),
    secondaryModelId:
      String(
        getEnv(
          'ZAVORTH_SECONDARY_MODEL_ID',
          getEnv('ZAVORTH_SECONDARY_MODEL', persistedPreference?.secondaryModelId || ''),
        ),
      ).trim() || null,
    directProviderDebug,
    echoLlmFallbackOrder: configuredEchoOrder,

    // Legacy compatibility accessors (to be migrated across subsequent phases)
    /** @deprecated Derive from getProviderSettings(id) at the boundary instead. */
    geminiApiKey: settingsForEnvKey('GEMINI_API_KEY').apiKey || '',
    /** @deprecated Derive from getProviderSettings(id) at the boundary instead. */
    geminiApiKeys: settingsForEnvKey('GEMINI_API_KEY').keyPool,
    cloudflareAiGatewayAccountId: getEnv('CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID'),
    cloudflareAiGatewayId: getEnv('CLOUDFLARE_AI_GATEWAY_ID'),
    cloudflareAiGatewayBaseUrl: buildCloudflareAiGatewayBaseUrl(
      getEnv('CLOUDFLARE_AI_GATEWAY_BASE_URL'),
      getEnv('CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID'),
      getEnv('CLOUDFLARE_AI_GATEWAY_ID'),
    ),
    cloudflareAiGatewayToken: getEnv('CLOUDFLARE_AI_GATEWAY_TOKEN'),
    /** @deprecated Derive from getProviderSettings(id) at the boundary instead. */
    geminiApiBaseUrl: settingsForEnvKey('GEMINI_API_KEY').baseUrl || '',
    geminiApiVersion: getEnv('GEMINI_API_VERSION').trim(),
    geminiApiClient: getEnv('GEMINI_API_CLIENT', 'zavorth').trim(),
    geminiInteractionsEnabled: getEnvBool('ZAVORTH_GEMINI_INTERACTIONS_ENABLED', false),
    geminiInteractionsApiKey: getEnv('GEMINI_INTERACTIONS_API_KEY', getEnv('GEMINI_API_KEY')),
    geminiInteractionsBaseUrl: getEnvUrl(
      'GEMINI_INTERACTIONS_BASE_URL',
      'https://generativelanguage.googleapis.com/v1beta',
    ),
    geminiInteractionsModel: getEnv('GEMINI_INTERACTIONS_MODEL', ''),
    geminiManagedAgentsEnabled: getEnvBool('ZAVORTH_GEMINI_MANAGED_AGENTS_ENABLED', false),
    geminiManagedAgentsBaseUrl: getEnvUrl(
      'GEMINI_MANAGED_AGENTS_BASE_URL',
      getEnv('GEMINI_INTERACTIONS_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta'),
    ),
    geminiManagedAgentsModel: getEnv(
      'GEMINI_MANAGED_AGENTS_MODEL',
      getEnv('GEMINI_INTERACTIONS_MODEL', ''),
    ),
    geminiManagedAgentsAgent: getEnv('GEMINI_MANAGED_AGENTS_AGENT', 'zavorth-managed-agent'),
    geminiManagedAgentsStore: getEnvBool('GEMINI_MANAGED_AGENTS_STORE', false),
    geminiCustomHeaders: (() => {
      const headers = parseStringMap(getEnv('GEMINI_CUSTOM_HEADERS_JSON'));
      const cloudflareToken = normalizeBearerToken(getEnv('CLOUDFLARE_AI_GATEWAY_TOKEN'));
      if (cloudflareToken) {
        headers['cf-aig-authorization'] = cloudflareToken;
      }
      return headers;
    })(),
    geminiCliCommand: getEnv('GEMINI_CLI_COMMAND', process.platform === 'win32' ? 'gemini.cmd' : 'gemini'),
    geminiTranscriptionApiKey: getEnv('GEMINI_TRANSCRIPTION_API_KEY'),
    geminiVoiceApiKey: getEnv('GEMINI_VOICE_API_KEY', getEnv('GEMINI_API_KEY')),
    aiStudioApiKey: getEnv('AISTUDIO_API_KEY', getEnv('GEMINI_API_KEY')),
    cloudflareTunnelPublicHostname: getEnv('CLOUDFLARE_TUNNEL_PUBLIC_HOSTNAME')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, ''),
    cloudflareAiGatewayEnabled: Boolean(
      buildCloudflareAiGatewayBaseUrl(
        getEnv('CLOUDFLARE_AI_GATEWAY_BASE_URL'),
        getEnv('CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID'),
        getEnv('CLOUDFLARE_AI_GATEWAY_ID'),
      ),
    ),

    /** @deprecated Derive from getProviderSettings(id) at the boundary instead. */
    deepseekApiKey: settingsForEnvKey('DEEPSEEK_API_KEY').apiKey || '',
    /** @deprecated Derive from getProviderSettings(id) at the boundary instead. */
    openaiApiKey: settingsForEnvKey('OPENAI_API_KEY').apiKey || '',
    /** @deprecated Derive from getProviderSettings(id) at the boundary instead. */
    openaiApiKeys: settingsForEnvKey('OPENAI_API_KEY').keyPool,
    minimaxApiKey: getEnv('MINIMAX_API_KEY'),
    AIGatewayApiKey: readEnvProviderSettings('aigateway', process.env).apiKey || '',
    puterAuthToken: getEnv('PUTER_AUTH_TOKEN', getEnv('QWEN_PUTER_AUTH_TOKEN')),
    groqApiKey: settingsForEnvKey('GROQ_API_KEY').apiKey || '',
    xaiApiKey: getEnv('XAI_API_KEY'),
    mistralApiKey: getEnv('MISTRAL_API_KEY'),
    cerebrasApiKey: getEnv('CEREBRAS_API_KEY'),
    togetherApiKey: getEnv('TOGETHER_API_KEY'),
    ai21ApiKey: getEnv('AI21_API_KEY'),
    inflectionApiKey: getEnv('INFLECTION_API_KEY'),
    deepgramApiKey: getEnv('DEEPGRAM_API_KEY'),
    openRouterApiKey: settingsForEnvKey('OPENROUTER_API_KEY').apiKey || '',
    openCodeApiKey: getEnv('OPENCODE_API_KEY'),
    julesApiKey: getEnv('JULES_API_KEY'),
    stitchApiKey: getEnv('JULES_API_KEY'),
    stitchAccessToken: getEnv('STITCH_ACCESS_TOKEN'),
    stitchGoogleCloudProject: getEnv('GOOGLE_CLOUD_PROJECT'),
    stitchHost: getEnv('STITCH_HOST', 'https://stitch.googleapis.com/mcp'),

    // Models
    modelSelectionFamilyId: getEnv(
      'ZAVORTH_MODEL_FAMILY_ID',
      getEnv('ZAVORTH_MODEL_FAMILY', persistedPreference?.familyId || ''),
    ).trim(),
    modelSelectionRouteId: getEnv(
      'ZAVORTH_MODEL_ROUTE_ID',
      getEnv('ZAVORTH_MODEL_ROUTE', persistedPreference?.routeId || ''),
    ).trim(),
    modelSelectionModelId: selectedModel,
    geminiDefaultModel: getEnv('GEMINI_MODEL', ''),
    gemmaModel: getEnv('GEMMA_MODEL', ''),
    geminiModel: getEnv('GEMINI_MODEL', ''),
    aiStudioModel: getEnv('AISTUDIO_MODEL', getEnv('GEMINI_MODEL', '')),
    geminiVideoModel: getEnv('GEMINI_VIDEO_MODEL', ''),
    geminiTranscriptionModel: getEnv(
      'GEMINI_TRANSCRIPTION_MODEL',
      getEnv('GEMINI_VIDEO_MODEL', ''),
    ),
    openaiTranscriptionModel: getEnv('OPENAI_TRANSCRIPTION_MODEL', ''),
    groqModel: getEnv('GROQ_MODEL', ''),
    groqTranscriptionModel: getEnv('GROQ_TRANSCRIPTION_MODEL', ''),
    deepgramTranscriptionModel: getEnv('DEEPGRAM_TRANSCRIPTION_MODEL', ''),
    geminiVoiceModel: getEnv('GEMINI_VOICE_MODEL', ''),
    geminiVoiceName: getEnv('GEMINI_VOICE_NAME', 'Kore'),
    geminiVoiceLanguageCode: getEnv('GEMINI_VOICE_LANGUAGE_CODE', 'en-US'),
    deepseekModel: getEnv('DEEPSEEK_MODEL', ''),
    xaiModel: getEnv('XAI_MODEL', ''),
    mistralModel: getEnv('MISTRAL_MODEL', ''),
    cerebrasModel: getEnv('CEREBRAS_MODEL', ''),
    togetherModel: getEnv('TOGETHER_MODEL', ''),
    ai21Model: getEnv('AI21_MODEL', ''),
    inflectionModel: getEnv('INFLECTION_MODEL', ''),
    openaiModel: getEnv('OPENAI_MODEL', ''),
    minimaxModel: getEnv('MINIMAX_MODEL', ''),
    minimaxBaseUrl: getEnvUrl('MINIMAX_BASE_URL', 'https://api.minimax.io/v1'),
    AIGatewayModel: getEnv('AIGateway_MODEL', getEnv('ZAVORTH_MODEL_ID', getEnv('ZAVORTH_MODEL', 'auto'))),
    AIGatewayUpstreamBaseUrl: getEnvUrl(
      'AIGateway_UPSTREAM_BASE_URL',
      getEnv('AIGateway_BASE_URL', 'http://127.0.0.1:20128/v1'),
    ),
    zavorthAIGatewayGatewayEnabled: (() => {
      const defaultEnabled = selectedProvider.trim().toLowerCase() === 'aigateway';
      return yamlFirst(
        loadGatewayYaml().aigatewayGatewayEnabled ?? null,
        process.env.ZAVORTH_AIGateway_GATEWAY_ENABLED,
        'ZAVORTH_AIGateway_GATEWAY_ENABLED',
        'gateway.aigatewayGatewayEnabled',
        (raw) => raw.toLowerCase() !== 'false',
        defaultEnabled,
      );
    })(),
    zavorthAIGatewayGatewayHost: getEnv('ZAVORTH_AIGateway_GATEWAY_HOST', '127.0.0.1'),
    zavorthAIGatewayGatewayPort: getEnvInt('ZAVORTH_AIGateway_GATEWAY_PORT', 21128),
    zavorthAIGatewayGatewayBaseUrl: (() => {
      const explicit = normalizeUrl(getEnv('ZAVORTH_AIGateway_GATEWAY_BASE_URL'));
      if (explicit) {
        return explicit;
      }
      const host = getEnv('ZAVORTH_AIGateway_GATEWAY_HOST', '127.0.0.1');
      const port = getEnvInt('ZAVORTH_AIGateway_GATEWAY_PORT', 21128);
      return normalizeUrl(`http://${host}:${port}/v1`);
    })(),
    AIGatewayBaseUrl: (() => {
      const gatewayEnabled = yamlFirst(
        loadGatewayYaml().aigatewayGatewayEnabled ?? null,
        process.env.ZAVORTH_AIGateway_GATEWAY_ENABLED,
        'ZAVORTH_AIGateway_GATEWAY_ENABLED',
        'gateway.aigatewayGatewayEnabled',
        (raw) => raw.toLowerCase() !== 'false',
        true,
      );
      const explicitGateway = normalizeUrl(getEnv('ZAVORTH_AIGateway_GATEWAY_BASE_URL'));
      if (gatewayEnabled) {
        return (
          explicitGateway ||
          normalizeUrl(
            `http://${getEnv('ZAVORTH_AIGateway_GATEWAY_HOST', '127.0.0.1')}:${getEnvInt('ZAVORTH_AIGateway_GATEWAY_PORT', 21128)}/v1`,
          )
        );
      }
      return normalizeUrl(
        getEnv('AIGateway_UPSTREAM_BASE_URL', getEnv('AIGateway_BASE_URL', 'http://127.0.0.1:20128/v1')),
      );
    })(),
    AIGatewaySidecarEnabled:
      getEnv(
        'AIGateway_SIDECAR_ENABLED',
        selectedProvider.trim().toLowerCase() === 'aigateway' ? 'true' : 'false',
      ).toLowerCase() === 'true',
    AIGatewaySidecarInstallOnBoot:
      getEnv('AIGateway_SIDECAR_INSTALL_ON_BOOT', 'true').toLowerCase() !== 'false',
    AIGatewaySidecarStartCommand: getEnv(
      'AIGateway_SIDECAR_START_COMMAND',
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ),
    AIGatewaySidecarStartArgs: parseList(getEnv('AIGateway_SIDECAR_START_ARGS', 'run,dev')),
    AIGatewaySidecarBootstrapCommand: getEnv(
      'AIGateway_SIDECAR_BOOTSTRAP_COMMAND',
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ),
    AIGatewaySidecarBootstrapArgs: parseList(getEnv('AIGateway_SIDECAR_BOOTSTRAP_ARGS', 'install')),
    AIGatewaySidecarReadyTimeoutMs: getEnvInt('AIGateway_SIDECAR_READY_TIMEOUT_MS', 120000),
    ZavorthTerminalBaseUrl: getEnvUrl('ZAVORTH_BRIDGE_REMOTE_BASE_URL', 'http://127.0.0.1:4747'),
    ZavorthTerminalPublicUrl: getEnvUrl('ZAVORTH_BRIDGE_REMOTE_PUBLIC_URL'),
    ZavorthTerminalSidecarEnabled:
      process.env.ZAVORTH_BRIDGE_REMOTE_SIDECAR_ENABLED !== undefined
        ? getEnv(
          'ZAVORTH_BRIDGE_REMOTE_SIDECAR_ENABLED',
          getEnv('ZAVORTH_BRIDGE_AUTOMATION_ENABLED', 'true'),
        ).toLowerCase() === 'true'
        : yamlFirst(
          loadBridgeYaml().remoteSidecarEnabled ?? loadAutomationsYaml().bridgeAutomationEnabled ?? null,
          process.env.ZAVORTH_BRIDGE_AUTOMATION_ENABLED,
          'ZAVORTH_BRIDGE_AUTOMATION_ENABLED',
          'automations.bridgeAutomationEnabled',
          (raw) => raw.toLowerCase() === 'true',
          true,
        ),
    ZavorthTerminalSidecarInstallOnBoot:
      getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_INSTALL_ON_BOOT', 'true').toLowerCase() !== 'false',
    ZavorthTerminalSidecarStartCommand: getEnv(
      'ZAVORTH_BRIDGE_REMOTE_SIDECAR_START_COMMAND',
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ),
    ZavorthTerminalSidecarStartArgs: parseList(
      getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_START_ARGS', 'run,dev'),
    ),
    ZavorthTerminalSidecarBootstrapCommand: getEnv(
      'ZAVORTH_BRIDGE_REMOTE_SIDECAR_BOOTSTRAP_COMMAND',
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ),
    ZavorthTerminalSidecarBootstrapArgs: parseList(
      getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_BOOTSTRAP_ARGS', 'install'),
    ),
    ZavorthTerminalSidecarReadyTimeoutMs: getEnvInt(
      'ZAVORTH_BRIDGE_REMOTE_SIDECAR_READY_TIMEOUT_MS',
      120000,
    ),
    ZavorthTerminalAppPassword: getEnv(
      'ZAVORTH_BRIDGE_REMOTE_APP_PASSWORD',
      getEnv('ZAVORTH_WEB_AUTH_TOKEN'),
    ),
    qwenModel: getEnv('QWEN_MODEL', ''),
    openRouterModel: getEnv('OPENROUTER_MODEL', ''),
    openCodeModel: getEnv('OPENCODE_MODEL', ''),
    tools: {
      media: {
        audio: {
          sttEnabled: getEnvBool('ZAVORTH_AUDIO_STT_ENABLED', true),
          sttProviderOrder: parseList(
            getEnv('ZAVORTH_AUDIO_STT_PROVIDERS', 'gemini,openai,groq,deepgram,whisper.cpp'),
          ),
          sttTimeoutMs: getEnvInt('ZAVORTH_AUDIO_STT_TIMEOUT_MS', 45_000),
          sttMaxBytes: getEnvInt('ZAVORTH_AUDIO_STT_MAX_BYTES', 24 * 1024 * 1024),
          sttMaxSeconds: getEnvInt('ZAVORTH_AUDIO_STT_MAX_SECONDS', 10 * 60),
          echoTranscript: getEnvBool('ZAVORTH_AUDIO_ECHO_TRANSCRIPT', false),
          forwardRawAudio:
            getEnvBool('ZAVORTH_TELEGRAM_FORWARD_RAW_AUDIO') || getEnvBool('ZAVORTH_AUDIO_FORWARD_RAW'),
          ttsTimeoutMs: getEnvInt('ZAVORTH_AUDIO_TTS_TIMEOUT_MS', 18_000),
          ttsMaxChars: getEnvInt('ZAVORTH_AUDIO_TTS_MAX_CHARS', 520),
          ttsCacheEnabled: getEnvBool('ZAVORTH_AUDIO_TTS_CACHE_ENABLED', true),
          ttsCacheTtlMs: getEnvInt('ZAVORTH_AUDIO_TTS_CACHE_TTL_MS', 10 * 60 * 1000),
          newsMinResults: getEnvInt('ZAVORTH_WEB_SEARCH_MIN_FRESH_NEWS_RESULTS', 3),
        },
      },
    },
  };
}
