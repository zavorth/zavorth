/**
 * Temporary forwarder barrel. The implementation moved to
 * src/shared/config/index.ts (M9 shared kernel extraction); this path keeps
 * every existing importer working until M13 demolishes the forwarder. The
 * named re-exports preserve the tracked public surface of this barrel.
 */
export {
  ProviderSettingsSchema,
  config,
  getAnthropicRouteIdsSet,
  getDefaultChannelTarget,
  getFirstClassProvidersSet,
  getLiveProviderDefaults,
  getModelForProvider,
  findModelForProvider,
  getOpenAiCompatibleRouteIdsSet,
  loadZavorthYaml,
} from '../shared/config/index.js';
export type {
  LiveProviderDefaults,
  LiveProviderFamily,
  ProviderSettings,
  ZavorthConfig,
  ZavorthYamlConfig,
} from '../shared/config/index.js';
