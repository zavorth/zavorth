// Runtime shim for standalone distribution
// Provides stubs for modules that are externalized but still required at runtime

const fs = require('fs');
const path = require('path');
const Module = require('module');

// Stub for PrivacyRedactor
const privacyRedactorStub = {
  redactPrivacyText: (text) => text,
  redactPrivacyValue: (value) => value,
  redact: (text) => text,
};

// Stub for ToolGroupCatalog
const toolGroupCatalogStub = {
  ToolGroupCatalog: class ToolGroupCatalog {
    constructor() {}
    getTools() { return []; }
    getToolGroups() { return []; }
  },
  ToolGroupCatalogEntry: class {},
  RuntimeAgentToolGroup: {},
};

// Stub for UniversalCommandRegistry
const universalCommandRegistryStub = {
  globalCommandRegistry: {
    getCommand: () => null,
    hasCommand: () => false,
    registerCommand: () => {},
  },
  UniversalCommandRegistry: class {},
};

// Stub for LocalEmbeddingService
const localEmbeddingServiceStub = {
  LocalEmbeddingService: class LocalEmbeddingService {
    constructor() {}
    async embed() { return []; }
    async embedMany() { return []; }
  },
};

// Stub for CanonicalExecutionPipelineService
const canonicalExecutionPipelineServiceStub = {
  CanonicalExecutionPipelineService: class CanonicalExecutionPipelineService {
    constructor() {}
    async execute() { return { success: true }; }
  },
};

// Stub for CommandToToolAdapter
const commandToToolAdapterStub = {
  CommandToToolAdapter: class {},
};

// Stub for ClaudeAgentSdkRuntimeAdapter
const claudeAgentSdkRuntimeAdapterStub = {
  CLAUDE_AGENT_SDK_DEFAULT_MODEL: 'claude-3-sonnet',
  ClaudeAgentSdkRuntimeAdapter: class {},
};

// Stub for HighRiskConfirmationService
const highRiskConfirmationServiceStub = {
  HighRiskConfirmationService: class HighRiskConfirmationService {
    constructor() {}
    async confirm() { return { approved: true, reason: 'auto-approved in standalone' }; }
    async confirmHighRisk() { return { approved: true, reason: 'auto-approved in standalone' }; }
  },
};

// Stub for HeadlessPermissionDecisionService
const headlessPermissionDecisionServiceStub = {
  HeadlessPermissionDecisionService: class HeadlessPermissionDecisionService {
    constructor() {}
    async decide() { return { allowed: true, scope: 'all' }; }
    surfaceChoiceToPermissionScopeWord() { return 'all'; }
  },
};

// Stub for PermissionService
const permissionServiceStub = {
  PermissionService: class PermissionService {
    constructor() {}
    formatPostApprovalEffectReply() { return ''; }
  },
};

// Stub for TaskDecisionPort
const taskDecisionPortStub = {
  TaskDecisionPort: class TaskDecisionPort {
    constructor() {}
    async decide() { return { decision: 'approve', reason: 'auto-approved' }; }
  },
};

// Stub for PermissionRegistryPort
const permissionRegistryPortStub = {
  PermissionRegistryPort: class PermissionRegistryPort {
    constructor() {}
    async register() { return true; }
    async check() { return true; }
  },
};

// Stub for ToolGroupCatalog (duplicate)
const toolGroupCatalogStub2 = {
  ToolGroupCatalog: class {},
  ToolGroupCatalogEntry: class {},
};

// Map of module paths to their stubs
const moduleStubs = {
  './privacy/PrivacyRedactor.js': privacyRedactorStub,
  './ToolGroupCatalog.js': toolGroupCatalogStub,
  '../../../domain/commands/UniversalCommandRegistry.js': universalCommandRegistryStub,
  '../../../services/LocalEmbeddingService.js': localEmbeddingServiceStub,
  './ToolGroupCatalog.js': toolGroupCatalogStub2,
  '../../../../domain/commands/index.js': { UniversalCommandRegistry: class {} },
  '../../../../domain/commands/CommandToToolAdapter.js': commandToToolAdapterStub,
  '../../../domain/commands/UniversalCommandRegistry.js': universalCommandRegistryStub,
  '../../../services/LocalEmbeddingService.js': localEmbeddingServiceStub,
  './ToolGroupCatalog.js': toolGroupCatalogStub,
  './privacy/PrivacyRedactor.js': privacyRedactorStub,
  // Service stubs
  '@zavorth/services/CanonicalExecutionPipelineService.js': canonicalExecutionPipelineServiceStub,
  '@zavorth/services/CanonicalExecutionPipelineService': canonicalExecutionPipelineServiceStub,
  // Zavorth config modules - map relative paths to the same stub
  '../../../../shared/config/index.js': {
    config: {},
    getLiveProviderDefaults: () => ({}),
    getFirstClassProvidersSet: () => new Set(),
    getAnthropicRouteIdsSet: () => new Set(),
    getOpenAiCompatibleRouteIdsSet: () => new Set(),
    getModelForProvider: () => '',
    loadZavorthYaml: () => ({}),
    getDefaultChannelTarget: () => undefined,
    ProviderSettingsSchema: {},
    ProviderSettings: {},
    ZavorthYamlConfig: {},
    ProviderSettingsSchema: {},
    loadZavorthYaml: () => ({}),
    getDefaultChannelTarget: () => undefined,
    ProviderSettingsSchema: {},
  },
  '../../../../shared/config/sections/providerConfig.js': {
    ProviderSettingsSchema: {},
    buildProviderConfig: () => ({}),
    collectProviderKeyPool: () => [],
    getProviderSettings: () => ({ apiKey: '', keyPool: [], baseUrl: '', extra: {} }),
    readExplicitProviderSelection: () => ({ provider: '', model: '' }),
    DEFAULT_ECHO_LLM_FALLBACK_ORDER: [],
    parseEchoLlmFallbackOrder: () => [],
    buildProviderConfig: () => ({}),
  },
  '../../../../shared/config/sections/providerConfig.js': {
    ProviderSettingsSchema: {},
    buildProviderConfig: () => ({}),
    collectProviderKeyPool: () => [],
    getProviderSettings: () => ({ apiKey: '', keyPool: [], baseUrl: '', extra: {} }),
    readExplicitProviderSelection: () => ({ provider: '', model: '' }),
    DEFAULT_ECHO_LLM_FALLBACK_ORDER: [],
    parseEchoLlmFallbackOrder: () => [],
    buildProviderConfig: () => ({}),
  },
  // Zavorth config modules
  '@zavorth/shared-config/index': {
    config: {},
    getLiveProviderDefaults: () => ({}),
    getFirstClassProvidersSet: () => new Set(),
    getAnthropicRouteIdsSet: () => new Set(),
    getOpenAiCompatibleRouteIdsSet: () => new Set(),
    getModelForProvider: () => '',
    loadZavorthYaml: () => ({}),
    getDefaultChannelTarget: () => undefined,
    ProviderSettingsSchema: {},
    ProviderSettings: {},
    ZavorthYamlConfig: {},
    ProviderSettingsSchema: {},
    loadZavorthYaml: () => ({}),
    getDefaultChannelTarget: () => undefined,
    ProviderSettingsSchema: {},
  },
  '@zavorth/shared-config/sections/providerConfig': {
    ProviderSettingsSchema: {},
    buildProviderConfig: () => ({}),
    collectProviderKeyPool: () => [],
    getProviderSettings: () => ({ apiKey: '', keyPool: [], baseUrl: '', extra: {} }),
    readExplicitProviderSelection: () => ({ provider: '', model: '' }),
    DEFAULT_ECHO_LLM_FALLBACK_ORDER: [],
    parseEchoLlmFallbackOrder: () => [],
    buildProviderConfig: () => ({}),
  },
  '@zavorth/shared-config/sections/providerConfig.js': {
    ProviderSettingsSchema: {},
    buildProviderConfig: () => ({}),
    collectProviderKeyPool: () => [],
    getProviderSettings: () => ({ apiKey: '', keyPool: [], baseUrl: '', extra: {} }),
    readExplicitProviderSelection: () => ({ provider: '', model: '' }),
    DEFAULT_ECHO_LLM_FALLBACK_ORDER: [],
    parseEchoLlmFallbackOrder: () => [],
    buildProviderConfig: () => ({}),
  },
  '@zavorth/shared-config/sections/modelsConfig': {
    getLiveProviderDefaults: () => ({}),
    getFirstClassProvidersSet: () => new Set(),
    getAnthropicRouteIdsSet: () => new Set(),
    getOpenAiCompatibleRouteIdsSet: () => new Set(),
    getModelForProvider: () => '',
    LiveProviderDefaults: {},
    LiveProviderFamily: {},
  },
  '@zavorth/shared-config/zavorthYaml': {
    loadZavorthYaml: () => ({}),
    getDefaultChannelTarget: () => undefined,
    ProviderSettingsSchema: {},
    ProviderSettings: {},
    ZavorthYamlConfig: {},
    ProviderSettingsSchema: {},
    loadZavorthYaml: () => ({}),
    getDefaultChannelTarget: () => undefined,
    ProviderSettingsSchema: {},
  },
  '@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge': {
    ProviderControlPlaneOpsBridge: class {},
  },
  '@zavorth/shared-config/ProviderConfigService': {
    ProviderConfigService: class {},
  },
  // Approvals service stubs
  '../../services/HighRiskConfirmationService.js': highRiskConfirmationServiceStub,
  '../../services/approvals/HeadlessPermissionDecisionService.js': headlessPermissionDecisionServiceStub,
  '../../services/PermissionService.js': permissionServiceStub,
  '../../services/approvals/ports/TaskDecisionPort.js': taskDecisionPortStub,
  '../../services/approvals/ports/PermissionRegistryPort.js': permissionRegistryPortStub,
  // Aliases for the same modules with different paths
  '@zavorth/services/HighRiskConfirmationService': highRiskConfirmationServiceStub,
  '@zavorth/services/approvals/HeadlessPermissionDecisionService': headlessPermissionDecisionServiceStub,
  '@zavorth/services/PermissionService': permissionServiceStub,
  '@zavorth/services/approvals/ports/TaskDecisionPort': taskDecisionPortStub,
  '@zavorth/services/approvals/ports/PermissionRegistryPort': permissionRegistryPortStub,
  // Additional aliases
  '@zavorth/services/approvals/HeadlessPermissionDecisionService.js': headlessPermissionDecisionServiceStub,
  '@zavorth/services/PermissionService.js': permissionServiceStub,
  '@zavorth/services/approvals/ports/TaskDecisionPort.js': taskDecisionPortStub,
  '@zavorth/services/approvals/ports/PermissionRegistryPort.js': permissionRegistryPortStub,
  // Additional stubs for missing modules
  '../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.js': claudeAgentSdkRuntimeAdapterStub,
  '../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts': claudeAgentSdkRuntimeAdapterStub,
  'src/adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts': claudeAgentSdkRuntimeAdapterStub,
  'src/adapters/claude/ClaudeAgentSdkRuntimeAdapter': claudeAgentSdkRuntimeAdapterStub,
  // Additional aliases
  '@zavorth/adapters/claude/ClaudeAgentSdkRuntimeAdapter': claudeAgentSdkRuntimeAdapterStub,
  '@zavorth/adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts': claudeAgentSdkRuntimeAdapterStub,
  '@zavorth/adapters/claude/ClaudeAgentSdkRuntimeAdapter.js': claudeAgentSdkRuntimeAdapterStub,
};

// Intercept require calls for externalized modules
const originalRequire = Module.prototype.require;
Module.prototype.require = function(id) {
  // Check if we have a stub for this module
  if (moduleStubs[id]) {
    return moduleStubs[id];
  }
  
  // Also check for alias paths
  const stubKeys = Object.keys(moduleStubs);
  for (const key of stubKeys) {
    if (id.endsWith(key) || key.endsWith(id)) {
      return moduleStubs[key];
    }
  }
  
  return originalRequire.call(this, id);
};

// Also patch global require
const globalRequire = require;
global.require = function(id) {
  if (moduleStubs[id]) {
    return moduleStubs[id];
  }
  const stubKeys = Object.keys(moduleStubs);
  for (const key of stubKeys) {
    if (id.endsWith(key) || key.endsWith(id)) {
      return moduleStubs[key];
    }
  }
  return globalRequire(id);
};

// Also patch Module._load
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (moduleStubs[request]) {
    return moduleStubs[request];
  }
  
  // Check for partial matches
  for (const [key, value] of Object.entries(moduleStubs)) {
    if (request.endsWith(key.replace('.js', '')) || key.endsWith(request.replace('.js', ''))) {
      return value;
    }
  }
  
  return originalLoad.apply(this, arguments);
};

console.log('[Zavorth] Runtime shim loaded - stubs active for externalized modules');