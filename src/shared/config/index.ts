export { buildZavorthConfig, config, getZavorthConfig } from './sections/configFactory.js';
export type { ZavorthConfig } from './sections/configFactory.js';

export {
  findModelForProvider,
  getAnthropicRouteIds,
  getAnthropicRouteIdsSet,
  getFirstClassProviders,
  getFirstClassProvidersSet,
  getLiveProviderDefaults,
  getModelForProvider,
  getOpenAiCompatibleRouteIds,
  getOpenAiCompatibleRouteIdsSet,
  ProviderModelRequiredError,
} from './sections/modelsConfig.js';
export type { LiveProviderDefaults, LiveProviderFamily } from './sections/modelsConfig.js';

export {
  getDefaultChannelTarget,
  loadZavorthYaml,
  ProviderSettingsSchema,
  ZavorthYamlSchema,
} from './zavorthYaml';
export type { ProviderSettings, ZavorthYamlConfig } from './zavorthYaml';

export { getEnv, isJestWorker, parseEnv } from './env.js';
export type { ZavorthEnv } from './env.js';

export { loadYamlFile, loadYamlFileSync } from './yamlLoader.js';

export {
  credentials,
  providerKeys,
  auditKey,
  surfaceTokens,
  toolKeys,
  connectorCredentials,
  vaultKey,
  channelCredentials,
  secrets,
  MissingCredentialError,
  CredentialError,
} from './credentials.js';
export type { SecretRef } from './credentials.js';

export {
  envBoolean,
  envList,
  envNumber,
  envNumberOr,
  envPresent,
  envString,
  envStringOr,
  envValueWithOverride,
} from './runtimeEnv.js';

export {
  clearEnvEntry,
  envEntry,
  envEntryFrom,
  homeDirectory,
  setEnvEntry,
} from './processEnvironment.js';
export type { EnvironmentOverlay } from './processEnvironment.js';

export {
  resolveExecutionPipelineMode,
  resolveZavorthDataDir,
  resolveZavorthHomeDir,
  type ExecutionPipelineMode,
} from './zavorthPaths.js';
