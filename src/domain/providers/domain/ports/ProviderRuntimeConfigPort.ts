/**
 * ProviderRuntimeConfigPort
 *
 * Structural mirror of the runtime config fields consumed by the guarded
 * provider domain tier. The concrete config object satisfies this interface,
 * and src/config/providerRuntimeConfigBinding.ts asserts that assignment
 * at compile time, so the mirror cannot drift.
 *
 * The domain never imports the config root: it depends on this port and reads
 * it through readProviderRuntimeConfig() / readProviderRuntimeModel().
 */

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
   * Generic per-provider settings (credential, key pool, base URL). Read live
   * so runtime credential sync and tests are observed without rebuilding the
   * config snapshot.
   */
  getProviderSettings(providerId: string): ZavorthProviderRuntimeSettings;

  /**
   * Gemini model pin. Mutable for the same reason as llmProvider.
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

export type ZavorthYamlProviderSelection =
  | string
  | { provider: string; model?: string };

/**
 * Shallow mirror of the ZavorthYamlConfig slice the provider resolution
 * ladder reads (agent/provider pins and the providers default route).
 */
export type ZavorthYamlRuntimeConfigSlice = {
  agent?: {
    provider?: string;
    model?: string;
    providers?: Record<string, ZavorthYamlProviderSelection>;
  };
  providers?: { default?: string };
};

/** Mirror of ProviderSettings from src/config/zavorthYaml.ts. */
export type ZavorthProviderRuntimeSettings = {
  apiKey?: string;
  keyPool?: string[];
  baseUrl?: string;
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
 * lazily so this contract keeps no static dependency on src/config, which is
 * what lets the guarded domain tier drop its own.
 */
export function readProviderRuntimeConfig(): ProviderRuntimeConfigPort {
  return loadConfigRoot().config;
}

/**
 * Reads the provider model pin from the config root's model resolver
 * (getModelForProvider) through the same lazily-required root as
 * readProviderRuntimeConfig.
 */
export function readProviderRuntimeModel(
  providerId: string,
  modelType: 'default' | 'transcription' | 'voice' | 'vision' = 'default',
): string {
  return loadConfigRoot().getModelForProvider(providerId, modelType);
}

/**
 * Reads the zavorth.yml provider pins through the config root's yaml loader
 * (loadZavorthYaml), reached lazily exactly like readProviderRuntimeConfig.
 */
export function readZavorthYamlRuntimeConfig(projectRoot?: string): ZavorthYamlRuntimeConfigSlice {
  return loadConfigRoot().loadZavorthYaml(projectRoot);
}

/**
 * Reads per-provider settings (api key, key pool, base URL) from the config
 * provider section (getProviderSettings), reached lazily so this contract
 * keeps no static dependency on src/config.
 */
export function readZavorthProviderRuntimeSettings(
  providerId: string,
  env: NodeJS.ProcessEnv,
): ZavorthProviderRuntimeSettings {
  return loadProviderConfigSection().getProviderSettings(providerId, env);
}

function loadConfigRoot(): ConfigRoot {
  if (cachedRoot) {
    return cachedRoot;
  }

  // Import the real config through the binding. There is deliberately no
  // test-environment mock here: callers pass their own env/yaml, and a mock
  // that ignores those arguments silently breaks provider resolution.
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const binding = require('../../../../shared/config/providerRuntimeConfigBinding.js');
    const config = binding.providerRuntimeConfigPort;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { getModelForProvider, loadZavorthYaml } = require('../../../../shared/config/index.js');
    
    cachedRoot = {
      config,
      getModelForProvider,
      loadZavorthYaml,
    };
    return cachedRoot;
  } catch (err) {
    throw new ProviderRuntimeConfigUnavailableError();
  }
}

function loadProviderConfigSection(): ProviderConfigSectionModule {
  if (cachedProviderConfigSection) {
    return cachedProviderConfigSection;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const providerConfig = require('../../../../shared/config/sections/providerConfig.js');
    
    cachedProviderConfigSection = {
      getProviderSettings: providerConfig.getProviderSettings,
    };
    return cachedProviderConfigSection;
  } catch {
    throw new ProviderRuntimeConfigUnavailableError();
  }
}