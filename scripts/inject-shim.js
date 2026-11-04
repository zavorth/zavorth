// Shim for standalone distribution
// Provides the required config modules as global require-able modules

// shared-config/index
const fs = require('fs');
const path = require('path');
const { buildZavorthConfig } = require('./sections/configFactory');
const { loadZavorthYaml, getDefaultChannelTarget, ProviderSettingsSchema } = require('./zavorthYaml');
const { getLiveProviderDefaults, getFirstClassProvidersSet, getAnthropicRouteIdsSet, getOpenAiCompatibleRouteIdsSet, getModelForProvider } = require('./sections/modelsConfig');
const { LoadZavorthYaml, getDefaultChannelTarget, ProviderSettingsSchema } = require('./zavorthYaml');
const { ProviderSettings } = require('./zavorthYaml');

const config = buildZavorthConfig();

// shared-config/sections/providerConfig
const fs = require('fs');
const path = require('path');
const { safeParseInt } = require('../../../ai-gateway/shared/utils/safeParseInt');
const { buildCloudflareAiGatewayBaseUrl, normalizeBearerToken, normalizeUrl, parseList, parseStringMap } = require('../configHelpers');
const { loadZavorthYaml, ProviderSettingsSchema } = require('../zavorthYaml');
const { loadBridgeYaml, loadGatewayYaml } = require('../gatewayGate');
const { yamlFirst } = require('../yamlPrecedence');
const { loadAutomationsYaml } = require('../automationsGate');

export type { ProviderSettings };
export { ProviderSettingsSchema };

function parseBooleanFlag(rawValue, fallback) {
  const normalized = String(rawValue ?? '').trim().toLowerCase();
  if (!normalized) return fallback;
  return !['0', 'false', 'no', 'off', 'disabled'].includes(normalized);
}

function parsePositiveInt(rawValue, fallback) {
  const parsed = safeParseInt(rawValue, fallback);
  return parsed > 0 ? parsed : fallback;
}

function getEnv(key, fallback = '') {
  return process.env[key] || fallback;
}

function getEnvBool(key, fallback = false) {
  return parseBooleanFlag(process.env[key], fallback);
}

function getEnvInt(key, fallback) {
  return parsePositiveInt(process.env[key], fallback);
}

function getEnvUrl(key, fallback = '') {
  return normalizeUrl(process.env[key] || fallback);
}

const PRIMARY_KEY_ENV_FALLBACKS = {
  GEMINI: 'GOOGLE_API_KEY',
  ELEVENLABS: 'XI_API_KEY',
};

export function collectProviderKeyPool(vendorKeyPrefix, env = process.env) {
  const pool = [];
  const seen = new Set();
  const prefix = vendorKeyPrefix.toUpperCase();
  const candidates = [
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

export function getProviderSettings(providerId, env = process.env) {
  const normalized = providerId.trim().toLowerCase();
  const prefix = normalized.toUpperCase();
  const rawKey = env[`${prefix}_API_KEY`] || env[PRIMARY_KEY_ENV_FALLBACKS[prefix] || ''];
  const apiKey = String(rawKey || '').trim();
  const keyPool = collectProviderKeyPool(prefix, env);
  const baseUrl = String(env[`${prefix}_BASE_URL`] || env[`${prefix}_API_BASE_URL`] || '').trim();
  return { apiKey, keyPool, baseUrl, extra: {} };
}

export function readExplicitProviderSelection(env = process.env) {
  const provider = String(env.LLM_PROVIDER || env.ZAVORTH_PROVIDER || env.ZAVORTH_LLM_PROVIDER || '').trim().toLowerCase();
  const model = String(env.ZAVORTH_MODEL_ID || env.ZAVORTH_MODEL || '').trim();
  return { provider, model };
}

export const DEFAULT_ECHO_LLM_FALLBACK_ORDER = [] as const;

export function parseEchoLlmFallbackOrder(rawValue) {
  const seen = new Set();
  return parseList(rawValue || '')
    .map((provider) => provider.trim().toLowerCase())
    .filter((provider) => {
      if (!provider || seen.has(provider)) return false;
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

function readPersistedProviderPreference(projectRoot) {
  if (!projectRoot) return null;
  const preferencePath = path.join(projectRoot, 'data', 'runtime', 'provider-selection-preferences.json');
  try {
    const parsed = JSON.parse(fs.readFileSync(preferencePath, 'utf8')) as Partial<PersistedProviderPreference>;
    const providerId = String(parsed.providerId || '').trim().toLowerCase();
    if (!providerId) return null;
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

export function buildProviderConfig(projectRoot) {
  const persistedPreference = readPersistedProviderPreference(projectRoot);
  const directProviderDebug = getEnvBool('ZAVORTH_DIRECT_PROVIDER_DEBUG', false);
  const envProvider = getEnv('LLM_PROVIDER', getEnv('ZAVORTH_PROVIDER', getEnv('ZAVORTH_LLM_PROVIDER', ''))).trim().toLowerCase();
  const preferredProvider = String(persistedPreference?.providerId || '').trim().toLowerCase();
  const selectedProvider = String(envProvider || preferredProvider || '').trim();
  const selectedModel = String(getEnv('ZAVORTH_MODEL_ID', getEnv('ZAVORTH_MODEL', persistedPreference?.modelId || ''))).trim();
  const yamlConfig = loadZavorthYaml(projectRoot);
  const yamlCustomProviders = yamlConfig.providers?.settings || {};
  const providers = {};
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
        };
      }
    }
  }
  for (const [providerId, customSettings] of Object.entries((yamlCustomProviders || {}) as Record<string, any>)) {
    const norm = providerId.trim().toLowerCase();
    const existing = providers[norm] || { apiKey: '', keyPool: [], baseUrl: '', extra: {} };
    providers[norm] = {
      apiKey: customSettings.apiKey || existing.apiKey,
      keyPool: customSettings.keyPool?.length ? customSettings.keyPool : existing.keyPool,
      baseUrl: customSettings.baseUrl || existing.baseUrl,
      extra: { ...existing.extra, ...(customSettings.extra || {}) },
    };
  }
  const getProviderSettings = (providerId) => {
    const normalized = providerId.trim().toLowerCase();
    const prefix = normalized.toUpperCase();
    return providers[normalized] || {
      apiKey: getEnv(`${prefix}_API_KEY`),
      keyPool: collectProviderKeyPool(prefix),
      baseUrl: getEnvUrl(`${prefix}_BASE_URL`),
      extra: {},
    };
  };
  const settingsForEnvKey = (envKey) => getProviderSettings(envKey.replace(/_API_KEY$/u, '').toLowerCase());
  const hasEnvEchoOverride = process.env.ZAVORTH_ECHO_LLM_FALLBACK_ORDER !== undefined || process.env.ZAVORTH_ECHO_FALLBACK_ORDER !== undefined || process.env.ZAVORTH_PROVIDER_FALLBACK_ORDER !== undefined;
  const configuredEchoOrder = hasEnvEchoOverride
    ? parseEchoLlmFallbackOrder(getEnv('ZAVORTH_ECHO_LLM_FALLBACK_ORDER', getEnv('ZAVORTH_ECHO_FALLBACK_ORDER', getEnv('ZAVORTH_PROVIDER_FALLBACK_ORDER'))))
    : yamlConfig.providers?.echoFallbackOrder && yamlConfig.providers.echoFallbackOrder.length > 0
      ? yamlConfig.providers.echoFallbackOrder
      : [...DEFAULT_ECHO_LLM_FALLBACK_ORDER];
  return {
    providers,
    getProviderSettings,
    llmProvider: selectedProvider,
    providerConfigured: Boolean(selectedProvider),
    secondaryModelId: String(getEnv('ZAVORTH_SECONDARY_MODEL_ID', getEnv('ZAVORTH_SECONDARY_MODEL', persistedPreference?.modelId || ''))).trim() || null,
    directProviderDebug,
    echoLlmFallbackOrder: configuredEchoOrder,
    geminiApiKey: settingsForEnvKey('GEMINI_API_KEY').apiKey || '',
    geminiApiKeys: settingsForEnvKey('GEMINI_API_KEY').keyPool,
    cloudflareAiGatewayAccountId: getEnv('CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID'),
    cloudflareAiGatewayId: getEnv('CLOUDFLARE_AI_GATEWAY_ID'),
    cloudflareAiGatewayBaseUrl: buildCloudflareAiGatewayBaseUrl(getEnv('CLOUDFLARE_AI_GATEWAY_BASE_URL'), getEnv('CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID'), getEnv('CLOUDFLARE_AI_GATEWAY_ID')),
    cloudflareAiGatewayToken: getEnv('CLOUDFLARE_AI_GATEWAY_TOKEN'),
    geminiApiBaseUrl: settingsForEnvKey('GEMINI_API_KEY').baseUrl || '',
    geminiApiVersion: getEnv('GEMINI_API_VERSION').trim(),
    geminiApiClient: getEnv('GEMINI_API_CLIENT', 'zavorth').trim(),
    geminiInteractionsEnabled: getEnvBool('ZAVORTH_GEMINI_INTERACTIONS_ENABLED', false),
    geminiInteractionsApiKey: getEnv('GEMINI_INTERACTIONS_API_KEY', getEnv('GEMINI_API_KEY')),
    geminiInteractionsBaseUrl: getEnvUrl('GEMINI_INTERACTIONS_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta'),
    geminiInteractionsModel: getEnv('GEMINI_INTERACTIONS_MODEL', ''),
    geminiManagedAgentsEnabled: getEnvBool('ZAVORTH_GEMINI_MANAGED_AGENTS_ENABLED', false),
    geminiManagedAgentsBaseUrl: getEnvUrl('GEMINI_MANAGED_AGENTS_BASE_URL', getEnv('GEMINI_INTERACTIONS_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta')),
    geminiManagedAgentsModel: getEnv('GEMINI_MANAGED_AGENTS_MODEL', getEnv('GEMINI_INTERACTIONS_MODEL', '')),
    geminiManagedAgentsAgent: getEnv('GEMINI_MANAGED_AGENTS_AGENT', 'zavorth-managed-agent'),
    geminiManagedAgentsStore: getEnvBool('GEMINI_MANAGED_AGENTS_STORE', false),
    geminiCustomHeaders: (() => {
      const headers = parseStringMap(getEnv('GEMINI_CUSTOM_HEADERS_JSON'));
      const cloudflareToken = normalizeBearerToken(getEnv('CLOUDFLARE_AI_GATEWAY_TOKEN'));
      if (cloudflareToken) headers['cf-aig-authorization'] = cloudflareToken;
      return headers;
    })(),
    geminiCliCommand: getEnv('GEMINI_CLI_COMMAND', process.platform === 'win32' ? 'gemini.cmd' : 'gemini'),
    geminiTranscriptionApiKey: getEnv('GEMINI_TRANSCRIPTION_API_KEY'),
    geminiVoiceApiKey: getEnv('GEMINI_VOICE_API_KEY', getEnv('GEMINI_API_KEY')),
    aiStudioApiKey: getEnv('AISTUDIO_API_KEY', getEnv('GEMINI_API_KEY')),
    cloudflareTunnelPublicHostname: getEnv('CLOUDFLARE_TUNNEL_PUBLIC_HOSTNAME').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''),
    cloudflareAiGatewayEnabled: (() => {
      const defaultEnabled = selectedProvider.trim().toLowerCase() === 'aigateway';
      return yamlFirst(loadGatewayYaml().aigatewayGatewayEnabled ?? null, process.env.ZAVORTH_AIGateway_GATEWAY_ENABLED, 'ZAVORTH_AIGateway_GATEWAY_ENABLED', 'gateway.aigatewayGatewayEnabled', (raw) => raw.toLowerCase() !== 'false', defaultEnabled);
    })(),
    zavorthAIGatewayGatewayHost: getEnv('ZAVORTH_AIGateway_GATEWAY_HOST', '127.0.0.1'),
    zavorthAIGatewayGatewayPort: getEnvInt('ZAVORTH_AIGateway_GATEWAY_PORT', 21128),
    zavorthAIGatewayGatewayBaseUrl: (() => {
      const explicit = normalizeUrl(getEnv('ZAVORTH_AIGateway_GATEWAY_BASE_URL'));
      if (explicit) return explicit;
      const host = getEnv('ZAVORTH_AIGateway_GATEWAY_HOST', '127.0.0.1');
      const port = getEnvInt('ZAVORTH_AIGateway_GATEWAY_PORT', 21128);
      return normalizeUrl(`http://${host}:${port}/v1`);
    })(),
    AIGatewayBaseUrl: (() => {
      const gatewayEnabled = yamlFirst(loadGatewayYaml().aigatewayGatewayEnabled ?? null, process.env.ZAVORTH_AIGateway_GATEWAY_ENABLED, 'ZAVORTH_AIGateway_GATEWAY_ENABLED', 'gateway.aigatewayGatewayEnabled', (raw) => raw.toLowerCase() !== 'false', true);
      const explicitGateway = normalizeUrl(getEnv('ZAVORTH_AIGateway_GATEWAY_BASE_URL'));
      if (gatewayEnabled) {
        return explicitGateway || normalizeUrl(`http://${getEnv('ZAVORTH_AIGateway_GATEWAY_HOST', '127.0.0.1')}:${getEnvInt('ZAVORTH_AIGateway_GATEWAY_PORT', 21128)}/v1`);
      }
      return normalizeUrl(getEnv('AIGateway_UPSTREAM_BASE_URL', getEnv('AIGateway_BASE_URL', 'http://127.0.0.1:20128/v1')));
    })(),
    AIGatewaySidecarEnabled: getEnv('AIGateway_SIDECAR_ENABLED', selectedProvider.trim().toLowerCase() === 'aigateway' ? 'true' : 'false').toLowerCase() === 'true',
    AIGatewaySidecarInstallOnBoot: getEnv('AIGateway_SIDECAR_INSTALL_ON_BOOT', 'true').toLowerCase() !== 'false',
    AIGatewaySidecarStartCommand: getEnv('AIGateway_SIDECAR_START_COMMAND', process.platform === 'win32' ? 'npm.cmd' : 'npm'),
    AIGatewaySidecarStartArgs: parseList(getEnv('AIGateway_SIDECAR_START_ARGS', 'run,dev')),
    AIGatewaySidecarBootstrapCommand: getEnv('AIGateway_SIDECAR_BOOTSTRAP_COMMAND', process.platform === 'win32' ? 'npm.cmd' : 'npm'),
    AIGatewaySidecarBootstrapArgs: parseList(getEnv('AIGateway_SIDECAR_BOOTSTRAP_ARGS', 'install')),
    AIGatewaySidecarReadyTimeoutMs: getEnvInt('AIGateway_SIDECAR_READY_TIMEOUT_MS', 120000),
    ZavorthTerminalBaseUrl: getEnvUrl('ZAVORTH_BRIDGE_REMOTE_BASE_URL', 'http://127.0.0.1:4747'),
    ZavorthTerminalPublicUrl: getEnvUrl('ZAVORTH_BRIDGE_REMOTE_PUBLIC_URL'),
    ZavorthTerminalSidecarEnabled: process.env.ZAVORTH_BRIDGE_REMOTE_SIDECAR_ENABLED !== undefined ? getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_ENABLED', getEnv('ZAVORTH_BRIDGE_AUTOMATION_ENABLED', 'true')).toLowerCase() === 'true' : yamlFirst(loadBridgeYaml().remoteSidecarEnabled ?? loadAutomationsYaml().bridgeAutomationEnabled ?? null, process.env.ZAVORTH_BRIDGE_AUTOMATION_ENABLED, 'ZAVORTH_BRIDGE_AUTOMATION_ENABLED', 'automations.bridgeAutomationEnabled', (raw) => raw.toLowerCase() !== 'false', true),
    ZavorthTerminalSidecarInstallOnBoot: getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_INSTALL_ON_BOOT', 'true').toLowerCase() !== 'false',
    ZavorthTerminalSidecarStartCommand: getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_START_COMMAND', process.platform === 'win32' ? 'npm.cmd' : 'npm'),
    ZavorthTerminalSidecarStartArgs: parseList(getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_START_ARGS', 'run,dev')),
    ZavorthTerminalSidecarBootstrapCommand: getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_BOOTSTRAP_COMMAND', process.platform === 'win32' ? 'npm.cmd' : 'npm'),
    ZavorthTerminalSidecarBootstrapArgs: parseList(getEnv('ZAVORTH_BRIDGE_REMOTE_SIDECAR_BOOTSTRAP_ARGS', 'install')),
    ZavorthTerminalSidecarReadyTimeoutMs: getEnvInt('ZAVORTH_BRIDGE_REMOTE_SIDECAR_READY_TIMEOUT_MS', 120000),
    ZavorthTerminalAppPassword: getEnv('ZAVORTH_BRIDGE_REMOTE_APP_PASSWORD', getEnv('ZAVORTH_WEB_AUTH_TOKEN')),
    qwenModel: getEnv('QWEN_MODEL', ''),
    openRouterModel: getEnv('OPENROUTER_MODEL', ''),
    openCodeModel: getEnv('OPENCODE_MODEL', ''),
    tools: {
      media: {
        audio: {
          sttEnabled: getEnvBool('ZAVORTH_AUDIO_STT_ENABLED', true),
          sttProviderOrder: parseList(getEnv('ZAVORTH_AUDIO_STT_PROVIDERS', 'gemini,openai,groq,deepgram,whisper.cpp')),
          sttTimeoutMs: getEnvInt('ZAVORTH_AUDIO_STT_TIMEOUT_MS', 45000),
          sttMaxBytes: getEnvInt('ZAVORTH_AUDIO_STT_MAX_BYTES', 24 * 1024 * 1024),
          sttMaxSeconds: getEnvInt('ZAVORTH_AUDIO_STT_MAX_SECONDS', 10 * 60),
          echoTranscript: getEnvBool('ZAVORTH_AUDIO_ECHO_TRANSCRIPT', false),
          forwardRawAudio: getEnvBool('ZAVORTH_TELEGRAM_FORWARD_RAW_AUDIO') || getEnvBool('ZAVORTH_AUDIO_FORWARD_RAW'),
          ttsTimeoutMs: getEnvInt('ZAVORTH_AUDIO_TTS_TIMEOUT_MS', 18000),
          ttsMaxChars: getEnvInt('ZAVORTH_AUDIO_TTS_MAX_CHARS', 520),
          ttsCacheEnabled: getEnvBool('ZAVORTH_AUDIO_TTS_CACHE_ENABLED', true),
          ttsCacheTtlMs: getEnvInt('ZAVORTH_AUDIO_TTS_CACHE_TTL_MS', 10 * 60 * 1000),
          newsMinResults: getEnvInt('ZAVORTH_WEB_SEARCH_MIN_FRESH_NEWS_RESULTS', 3),
        },
      },
    },
  };
}

module.exports = {
  collectProviderKeyPool,
  getProviderSettings,
  readExplicitProviderSelection,
  DEFAULT_ECHO_LLM_FALLBACK_ORDER,
  parseEchoLlmFallbackOrder,
  buildProviderConfig,
  ProviderSettingsSchema,
  parseBooleanFlag,
  parsePositiveInt,
  getEnv,
  getEnvBool,
  getEnvInt,
  getEnvUrl,
  PRIMARY_KEY_ENV_FALLBACKS,
  parseBooleanFlag,
  parsePositiveInt,
  getEnv,
  getEnvBool,
  getEnvInt,
  getEnvUrl,
  PRIMARY_KEY_ENV_FALLBACKS,
  buildProviderConfig,
  collectProviderKeyPool,
  getProviderSettings,
  readExplicitProviderSelection,
  DEFAULT_ECHO_LLM_FALLBACK_ORDER,
  parseEchoLlmFallbackOrder,
  readPersistedProviderPreference,
  settingsForEnvKey,
  buildProviderConfig,
};