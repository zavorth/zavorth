// Runtime shim for standalone distribution
// Injected at the very top of the bundle to intercept dynamic requires

const fs = require('fs');
const path = require('path');
const Module = require('module');

// Build the config object (inline the essential config logic)
function buildZavorthConfig() {
  const { buildZavorthConfig: buildConfig } = require('./shared/config/sections/configFactory');
  return buildConfig();
}

const config = buildZavorthConfig();

// ProviderConfig section - inline the essential functions
function buildProviderConfig(projectRoot) {
  // This is a minimal implementation - the full version is in the bundle
  const { loadZavorthYaml } = require('./shared/config/zavorthYaml');
  const yamlConfig = loadZavorthYaml(projectRoot);
  return {
    providers: {},
    getProviderSettings: (providerId) => ({ apiKey: '', keyPool: [], baseUrl: '', extra: {} }),
    llmProvider: '',
    providerConfigured: false,
    secondaryModelId: null,
    directProviderDebug: false,
    echoLlmFallbackOrder: [],
    // ... other properties
  };
}

// Monkey-patch Module._load to intercept dynamic requires
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  // Handle dynamic requires from ProviderRuntimeConfigPort
  if (request === '../../../../shared/config/index.js' || request === '@zavorth/shared-config/index') {
    // Return the shared config index
    return {
      config: require('./shared/config/sections/configFactory').buildZavorthConfig(),
      getLiveProviderDefaults: () => ({}),
      getFirstClassProvidersSet: () => new Set(),
      getAnthropicRouteIdsSet: () => new Set(),
      getOpenAiCompatibleRouteIdsSet: () => new Set(),
      getModelForProvider: () => '',
      loadZavorthYaml: require('./shared/config/zavorthYaml').loadZavorthYaml,
      getDefaultChannelTarget: () => undefined,
      ProviderSettingsSchema: require('./shared/config/zavorthYaml').ProviderSettingsSchema,
      ProviderSettings: require('./shared/config/zavorthYaml').ProviderSettings,
      ZavorthYamlConfig: require('./shared/config/zavorthYaml').ZavorthYamlConfig,
    };
  }
  
  if (request === '../../../../shared/config/sections/providerConfig.js' || 
      request === '../../../../shared/config/sections/providerConfig' ||
      request === '@zavorth/shared-config/sections/providerConfig') {
    // Return the provider config section
    return {
      ProviderSettingsSchema: require('./shared/config/zavorthYaml').ProviderSettingsSchema,
      buildProviderConfig: () => ({}),
      collectProviderKeyPool: () => [],
      getProviderSettings: () => ({ apiKey: '', keyPool: [], baseUrl: '', extra: {} }),
      readExplicitProviderSelection: () => ({ provider: '', model: '' }),
      DEFAULT_ECHO_LLM_FALLBACK_ORDER: [],
      parseEchoLlmFallbackOrder: () => [],
      buildProviderConfig: () => ({}),
    };
  }
  
  if (request === '@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge') {
    return require('./infrastructure/providers/ProviderControlPlaneOpsBridge');
  }
  
  if (request === './ProviderConfigService.js') {
    return require('./ProviderConfigService');
  }
  
  // Handle the specific relative paths used in dynamic requires
  if (request === '../../../../shared/config/index.js' || request === '@zavorth/shared-config/index') {
    return require('./shared/config/index');
  }
  if (request === '../../../../shared/config/sections/providerConfig.js' || request === '@zavorth/shared-config/sections/providerConfig') {
    return require('./shared/config/sections/providerConfig');
  }
  if (request === '../../../../shared/config/sections/providerConfig' || request === '@zavorth/shared-config/sections/providerConfig') {
    return require('./shared/config/sections/providerConfig');
  }
  if (request === '../../infrastructure/providers/ProviderControlPlaneOpsBridge.js' || 
      request === '@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge') {
    return require('./infrastructure/providers/ProviderControlPlaneOpsBridge');
  }
  if (request === './ProviderConfigService.js') {
    return require('./ProviderConfigService');
  }
  
  // Also handle static requires that might have been transformed
  if (request === '../../../../shared/config/index.js' || request === '@zavorth/shared-config/index') {
    return require('./shared/config/index');
  }
  if (request === '../../../../shared/config/sections/providerConfig.js' || request === '@zavorth/shared-config/sections/providerConfig') {
    return require('./shared/config/sections/providerConfig');
  }
  if (request === '../../../../shared/config/sections/providerConfig' || request === '@zavorth/shared-config/sections/providerConfig') {
    return require('./shared/config/sections/providerConfig');
  }
  if (request === '../../infrastructure/providers/ProviderControlPlaneOpsBridge.js' || request === '@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge') {
    return require('./infrastructure/providers/ProviderControlPlaneOpsBridge');
  }
  if (request === './ProviderConfigService.js') {
    return require('./ProviderConfigService');
  }
  
  return Module._load.apply(this, arguments);
};

// Also patch Module.prototype.require
const originalRequire = Module.prototype.require;
Module.prototype.require = function(id) {
  // Same logic as above
  if (id === '../../../../shared/config/index.js' || id === '@zavorth/shared-config/index') {
    return require('./shared/config/index');
  }
  if (id === '../../../../shared/config/sections/providerConfig.js' || id === '@zavorth/shared-config/sections/providerConfig') {
    return require('./shared/config/sections/providerConfig');
  }
  if (id === '../../../../shared/config/sections/providerConfig' || id === '@zavorth/shared-config/sections/providerConfig') {
    return require('./shared/config/sections/providerConfig');
  }
  if (id === '../../infrastructure/providers/ProviderControlPlaneOpsBridge.js' || id === '@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge') {
    return require('./infrastructure/providers/ProviderControlPlaneOpsBridge');
  }
  if (id === './ProviderConfigService.js') {
    return require('./ProviderConfigService');
  }
  return originalRequire.call(this, id);
};

console.log('[Zavorth] Runtime shim loaded');