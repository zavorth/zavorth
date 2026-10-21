import { buildZavorthConfig } from './sections/configFactory';
export type { ZavorthConfig } from './sections/configFactory';
export {
  getLiveProviderDefaults,
  getFirstClassProvidersSet,
  getAnthropicRouteIdsSet,
  getOpenAiCompatibleRouteIdsSet,
  getModelForProvider,
  findModelForProvider,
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

export const config = buildZavorthConfig();
