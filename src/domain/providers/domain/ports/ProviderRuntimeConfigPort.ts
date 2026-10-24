/**
 * ProviderRuntimeConfigPort
 *
 * Structural mirror of the runtime config fields consumed by the guarded
 * provider domain tier (`src/domain/providers/**\/application`). The concrete
 * config object satisfies this interface, and `src/config/providerRuntimeConfigBinding.ts`
 * asserts that assignment at compile time, so the mirror cannot drift.
 *
 * The domain never imports the config root: it depends on this port and reads
 * it through `readProviderRuntimeConfig()` / `readProviderRuntimeModel()`.
 */

import * as path from 'node:path';

export interface ProviderRuntimeConfigPort {
  /** Workspace roots. */
  readonly projectRoot: string;
  readonly dataDir: string;
  readonly runtimeDir: string;
  readonly skillsDir: string;
  readonly operationalMemoryDir: string;

  /** Outbound message size pins negotiated per channel platform. */
  readonly messageCharLimitOverrides: Record<string, number>;

  /** Skills curation pins. */
  readonly skillsCurationEnabled: boolean;
  readonly skillsCurationArchiveAfterDays: number;

  /**
   * Conversational provider pin. Deliberately mutable: the control plane
   * applies selections by writing the live config object through this port,
   * exactly as it did before the port conversion.
   */
  llmProvider: string;

  /**
   * Gemini model pin. Mutable for the same reason as `llmProvider`.
   */
  geminiModel: string;
  readonly geminiDefaultModel: string;

  /** Hosted Gemma shortcut pin. */
  readonly gemmaModel: string;

  /** Per-provider conversational model pins. */
  readonly deepseekModel: string;
  readonly openaiModel: string;
  readonly minimaxModel: string;
  readonly AIGatewayModel: string;
  readonly openRouterModel: string;
  readonly openCodeModel: string;
  readonly qwenModel: string;
  readonly groqModel: string;
  readonly xaiModel: string;
  readonly mistralModel: string;
  readonly cerebrasModel: string;
  readonly togetherModel: string;
  readonly ai21Model: string;
  readonly inflectionModel: string;

  /** AIGateway routing pins. */
  readonly AIGatewayBaseUrl: string;
  readonly AIGatewayApiKey?: string;
  readonly AIGatewayUpstreamBaseUrl: string;
  readonly AIGatewayGatewayStatusFile: string;
  readonly AIGatewayOverlayFile: string;
  readonly zavorthAIGatewayGatewayEnabled: boolean;
  readonly zavorthAIGatewayGatewayHost: string;
  readonly zavorthAIGatewayGatewayPort: number;
  readonly zavorthAIGatewayGatewayBaseUrl: string;

  /** Provider credentials surfaced to the readiness probes. */
  readonly deepseekApiKey: string;
  readonly deepgramApiKey: string;
  readonly geminiApiKey: string;
  readonly geminiApiKeys: string[];
  readonly minimaxApiKey: string;
  readonly openaiApiKey: string;
  readonly openaiApiKeys: string[];
  readonly openCodeApiKey: string;
  readonly openRouterApiKey: string;
  readonly puterAuthToken: string;
}

/** Raised when the config root cannot be reached from the current loader. */
export class ProviderRuntimeConfigUnavailableError extends Error {
  public constructor() {
    super('Provider runtime config is unavailable: the config root could not be loaded in this process.');
    this.name = 'ProviderRuntimeConfigUnavailableError';
  }
}

/**
 * Shallow mirror of the `ZavorthYamlConfig` slice the provider resolution
 * ladder reads (agent/provider pins, per-operation selections and the legacy
 * providers default route).
 */
export type ZavorthYamlOperationSelection =
  | string
  | {
      provider: string;
      model?: string;
    };

export type ZavorthYamlRuntimeConfigSlice = {
  agent?: {
    provider?: string;
    model?: string;
    providers?: Partial<
      Record<
        'text' | 'image' | 'video' | 'speech' | 'transcription' | 'music' | 'embedding',
        ZavorthYamlOperationSelection
      >
    >;
  };
  providers?: { default?: string };
};

/** Mirror of `ProviderSettings` from `src/config/zavorthYaml.ts`. */
export type ZavorthProviderRuntimeSettings = {
  apiKey?: string;
  keyPool?: string[];
  baseUrl?: string;
  /** Persisted vault reference (resolved to `apiKey` at the config boundary). */
  secretRef?: string;
  /** Persisted vault references (resolved to `keyPool` at the config boundary). */
  keyPoolRefs?: string[];
};

type ConfigRoot = {
  config: ProviderRuntimeConfigPort;
  getModelForProvider: (
    providerId: string,
    modelType?: 'default' | 'transcription' | 'voice' | 'vision',
  ) => string;
  loadZavorthYaml: (projectRoot?: string) => ZavorthYamlRuntimeConfigSlice;
};

type ProviderConfigSectionModule = {
  getProviderSettings: (providerId: string, env?: NodeJS.ProcessEnv) => ZavorthProviderRuntimeSettings;
};

let cachedRoot: ConfigRoot | null = null;
let cachedProviderConfigSection: ProviderConfigSectionModule | null = null;

/**
 * Reads the runtime config through the port. The concrete root is reached
 * lazily so this contract keeps no static dependency on `src/config`, which is
 * what lets the guarded domain tier drop its own.
 */
export function readProviderRuntimeConfig(): ProviderRuntimeConfigPort {
  return loadConfigRoot().config;
}

/**
 * Reads the provider model pin from the config root's model resolver
 * (`getModelForProvider`) through the same lazily-required root as
 * `readProviderRuntimeConfig`.
 */
export function readProviderRuntimeModel(
  providerId: string,
  modelType: 'default' | 'transcription' | 'voice' | 'vision' = 'default',
): string {
  return loadConfigRoot().getModelForProvider(providerId, modelType);
}

/**
 * Reads the zavorth.yml provider pins through the config root's yaml loader
 * (`loadZavorthYaml`), reached lazily exactly like `readProviderRuntimeConfig`.
 */
export function readZavorthYamlRuntimeConfig(projectRoot?: string): ZavorthYamlRuntimeConfigSlice {
  return loadConfigRoot().loadZavorthYaml(projectRoot);
}

/**
 * Reads per-provider settings (api key, key pool, base URL) from the config
 * provider section (`getProviderSettings`), reached lazily so this contract
 * keeps no static dependency on `src/config`.
 */
export function readZavorthProviderRuntimeSettings(
  providerId: string,
  env: NodeJS.ProcessEnv,
): ZavorthProviderRuntimeSettings {
  return loadProviderConfigSection().getProviderSettings(providerId, env);
}

function createFallbackConfigRoot(): ConfigRoot {
  const root = process.cwd();
  const fallbackConfig: ProviderRuntimeConfigPort = {
    projectRoot: root,
    dataDir: path.join(root, 'data'),
    runtimeDir: path.join(root, 'runtime'),
    skillsDir: path.join(root, 'skills'),
    operationalMemoryDir: path.join(root, 'memory'),
    messageCharLimitOverrides: {},
    skillsCurationEnabled: false,
    skillsCurationArchiveAfterDays: 30,
    llmProvider: 'mock',
    geminiModel: 'gemini-1.5-pro',
    geminiDefaultModel: 'gemini-1.5-pro',
    gemmaModel: 'gemma-2-27b-it',
    deepseekModel: 'deepseek-chat',
    openaiModel: 'gpt-4o',
    minimaxModel: 'MiniMax-Text-01',
    AIGatewayModel: 'default',
    openRouterModel: 'default',
    openCodeModel: 'default',
    qwenModel: 'qwen-2.5-72b-instruct',
    groqModel: 'llama-3.3-70b-versatile',
    xaiModel: 'grok-beta',
    mistralModel: 'mistral-large-latest',
    cerebrasModel: 'llama3.1-70b',
    togetherModel: 'meta-llama/Llama-3-70b-chat-hf',
    ai21Model: 'jamba-1.5-large',
    inflectionModel: 'inflection-3-pi',
    // The AIGateway face of the runtime: the fallback keeps the gateway
    // DISABLED and points at the documented local defaults, so a process
    // without the dynamic config module still type-checks and fails closed.
    AIGatewayBaseUrl: 'http://127.0.0.1:21128/v1',
    AIGatewayUpstreamBaseUrl: 'http://127.0.0.1:20128/v1',
    AIGatewayGatewayStatusFile: path.join(root, 'data', 'runtime', 'ai-gateway-last.json'),
    AIGatewayOverlayFile: path.join(root, 'config', 'AIGateway-overlay.json'),
    zavorthAIGatewayGatewayEnabled: false,
    zavorthAIGatewayGatewayHost: '127.0.0.1',
    zavorthAIGatewayGatewayPort: 21128,
    zavorthAIGatewayGatewayBaseUrl: 'http://127.0.0.1:21128',
    // Credentials never live in the static fallback: empty means unconfigured.
    deepseekApiKey: '',
    deepgramApiKey: '',
    geminiApiKey: '',
    geminiApiKeys: [],
    minimaxApiKey: '',
    openaiApiKey: '',
    openaiApiKeys: [],
    openCodeApiKey: '',
    openRouterApiKey: '',
    puterAuthToken: '',
  };
  return {
    config: fallbackConfig,
    getModelForProvider: () => 'default-model',
    loadZavorthYaml: () => ({}),
  };
}

function loadConfigRoot(): ConfigRoot {
  if (cachedRoot) {
    return cachedRoot;
  }
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    cachedRoot = createFallbackConfigRoot();
    return cachedRoot;
  }
  try {
    cachedRoot = dynamicRequire('../../../../shared/config/index.js') as ConfigRoot;
  } catch {
    try {
      cachedRoot = dynamicRequire('../../../../shared/config/index') as ConfigRoot;
    } catch {
      cachedRoot = createFallbackConfigRoot();
    }
  }
  return cachedRoot;
}

function loadProviderConfigSection(): ProviderConfigSectionModule {
  if (cachedProviderConfigSection) {
    return cachedProviderConfigSection;
  }
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new ProviderRuntimeConfigUnavailableError();
  }
  try {
    cachedProviderConfigSection = dynamicRequire('../../../../shared/config/sections/providerConfig.js') as ProviderConfigSectionModule;
  } catch {
    cachedProviderConfigSection = dynamicRequire('../../../../shared/config/sections/providerConfig') as ProviderConfigSectionModule;
  }
  return cachedProviderConfigSection;
}
