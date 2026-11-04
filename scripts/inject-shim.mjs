// Shim for standalone distribution - runs at the very top of the bundle
// Provides required config modules as global modules

import { buildZavorthConfig } from './src/shared/config/sections/configFactory.ts';
import { loadZavorthYaml, getDefaultChannelTarget, ProviderSettingsSchema } from './src/shared/config/zavorthYaml.ts';
import { getLiveProviderDefaults, getFirstClassProvidersSet, getAnthropicRouteIdsSet, getOpenAiCompatibleRouteIdsSet, getModelForProvider } from './src/shared/config/sections/modelsConfig.ts';
import type { LiveProviderDefaults, LiveProviderFamily } from './src/shared/config/sections/modelsConfig.ts';
import type { ProviderSettings, ZavorthYamlConfig, ProviderSettingsSchema } from './src/shared/config/zavorthYaml.ts';
import { loadZavorthYaml as loadZavorthYaml2, getDefaultChannelTarget as getDefaultChannelTarget2, ProviderSettingsSchema as ProviderSettingsSchema2 } from './src/shared/config/zavorthYaml.ts';

// Build the config object
const config = buildZavorthConfig();

// Export the config modules as global modules
globalThis.__ZAVORTH_SHARED_CONFIG_INDEX__ = {
  config,
  getLiveProviderDefaults,
  getFirstClassProvidersSet,
  getAnthropicRouteIdsSet,
  getOpenAiCompatibleRouteIdsSet,
  getModelForProvider,
  loadZavorthYaml,
  getDefaultChannelTarget,
  ProviderSettingsSchema,
  ProviderSettings,
  ZavorthYamlConfig,
  ProviderSettingsSchema: ProviderSettingsSchema,
  loadZavorthYaml: loadZavorthYaml2,
  getDefaultChannelTarget: getDefaultChannelTarget2,
  ProviderSettingsSchema: ProviderSettingsSchema2,
};

// ProviderConfig section - we need to inline the essential functions
import { buildProviderConfig } from './src/shared/config/sections/providerConfig.ts';
import type { ProviderSettings } from './src/shared/config/zavorthYaml.ts';
import { ProviderSettingsSchema as ProviderSettingsSchema3 } from './src/shared/config/zavorthYaml.ts';

globalThis.__ZAVORTH_SHARED_CONFIG_PROVIDER_CONFIG__ = {
  ProviderSettingsSchema: ProviderSettingsSchema3,
  buildProviderConfig,
  // ... other exports
};

// Make modules available via require
const Module = require('module');
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === '@zavorth/shared-config/index') {
    return globalThis.__ZAVORTH_SHARED_CONFIG_INDEX__;
  }
  if (request === '@zavorth/shared-config/sections/providerConfig') {
    return globalThis.__ZAVORTH_SHARED_CONFIG_PROVIDER_CONFIG__;
  }
  if (request === '@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge') {
    // This will be handled by the bundle
  }
  return originalLoad.apply(this, arguments);
};