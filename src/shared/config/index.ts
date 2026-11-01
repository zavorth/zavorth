import { buildZavorthConfig, config, getZavorthConfig } from './sections/configFactory';
export type { ZavorthConfig } from './sections/configFactory';
export {
  getLiveProviderDefaults,
  getFirstClassProvidersSet,
  getAnthropicRouteIdsSet,
  getOpenAiCompatibleRouteIdsSet,
  getModelForProvider,
} from './sections/modelsConfig';
export type {
  LiveProviderFamily,
  LiveProviderDefaults,
} from './sections/modelsConfig';
export {
  loadZavorthYaml,
  getDefaultChannelTarget,
  ProviderSettingsSchema,
} from './zavorthYaml';
export type { ProviderSettings, ZavorthYamlConfig } from './zavorthYaml';

export { config, getZavorthConfig };

// Gate exports
export { observabilityGate } from './observabilityGate';
export { uiGate } from './uiGate';
export { voiceGate } from './voiceGate';
export { skillsGate } from './skillsGate';
export { wakeGate } from './wakeGate';
export { desktopGate } from './desktopGate';
export { gatewayGate } from './gatewayGate';
export { guardianGate } from './guardianGate';
export { intelligenceRoutingGate } from './intelligenceRoutingGate';
export { contextGate } from './contextGate';
export { computerUseGate } from './computerUseGate';
export { companionGate } from './companionGate';
export { causalityGate } from './causalityGate';
export { automationsGate } from './automationsGate';

// Config exports
export { configWatch } from './configWatch';
export { configSettings } from './configSettings';
export { configSensitivity } from './configSensitivity';
export { configAuditLedger } from './configAuditLedger';
export { configApprovalTokens } from './configApprovalTokens';
export { configApplyAutonomy } from './configApplyAutonomy';
export { recallScoringMode } from './recallScoringMode';
export { yamlPrecedence } from './yamlPrecedence';
export { configHelpers } from './configHelpers';

// Other config exports
export { env } from './env';
export { envParsers } from './envParsers';
export { localStatePaths } from './localStatePaths';
export { providerRuntimeConfigBinding } from './providerRuntimeConfigBinding';