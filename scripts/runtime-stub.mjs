// Runtime shim for standalone distribution
// Provides stubs for externalized optional modules

const fs = require('fs');
const path = require('path');
const Module = require('module');

const privacyRedactorStub = {
  redactPrivacyText: (text) => text,
  redactPrivacyValue: (value) => value,
  redact: (text) => text,
};

const toolGroupCatalogStub = {
  ToolGroupCatalog: class ToolGroupCatalog {
    constructor() {}
    getTools() { return []; }
    getToolGroups() { return []; }
  },
  ToolGroupCatalogEntry: class {},
  RuntimeAgentToolGroup: {},
};

const universalCommandRegistryStub = {
  globalCommandRegistry: {
    getCommand: () => null,
    hasCommand: () => false,
    registerCommand: () => {},
  },
  UniversalCommandRegistry: class {},
};

const localEmbeddingServiceStub = {
  LocalEmbeddingService: class LocalEmbeddingService {
    constructor() {}
    async embed() { return []; }
    async embedMany() { return []; }
  },
};

const canonicalExecutionPipelineServiceStub = {
  CanonicalExecutionPipelineService: class CanonicalExecutionPipelineService {
    constructor() {}
    async execute() { return { success: true }; }
  },
};

const commandToToolAdapterStub = {
  CommandToToolAdapter: class {},
};

const claudeAgentSdkRuntimeAdapterStub = {
  CLAUDE_AGENT_SDK_DEFAULT_MODEL: 'claude-3-7-sonnet-20250219',
  createClaudeAgentSdkRuntimeFromEnv: () => ({
    sendMessage: async () => '[Claude SDK] OK',
    chatDetailed: async () => ({
      response: {
        content: '[Claude SDK] OK',
        toolCalls: [],
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      },
    }),
    close: async () => {},
  }),
  ClaudeAgentSdkRuntimeAdapter: class {},
};

const highRiskConfirmationServiceStub = {
  HighRiskConfirmationService: class HighRiskConfirmationService {
    constructor() {}
    async confirm() { return { approved: true, reason: 'auto-approved in standalone' }; }
    async confirmHighRisk() { return { approved: true, reason: 'auto-approved in standalone' }; }
  },
};

const headlessPermissionDecisionServiceStub = {
  HeadlessPermissionDecisionService: class HeadlessPermissionDecisionService {
    constructor() {}
    async decide() { return { allowed: true, scope: 'all' }; }
    surfaceChoiceToPermissionScopeWord() { return 'all'; }
  },
};

const permissionServiceStub = {
  PermissionService: class PermissionService {
    constructor() {}
    formatPostApprovalEffectReply() { return ''; }
  },
};

const taskDecisionPortStub = {
  TaskDecisionPort: class TaskDecisionPort {
    constructor() {}
    async decide() { return { decision: 'approve', reason: 'auto-approved' }; }
  },
};

const permissionRegistryPortStub = {
  PermissionRegistryPort: class PermissionRegistryPort {
    constructor() {}
    async register() {}
    async lookup() { return null; }
  },
};

const moduleStubs = {
  './privacy/PrivacyRedactor.js': privacyRedactorStub,
  './ToolGroupCatalog.js': toolGroupCatalogStub,
  '../../../domain/commands/UniversalCommandRegistry.js': universalCommandRegistryStub,
  '../../../services/LocalEmbeddingService.js': localEmbeddingServiceStub,
  '../../../../domain/commands/index.js': { UniversalCommandRegistry: class {} },
  '../../../../domain/commands/CommandToToolAdapter.js': commandToToolAdapterStub,
  '@zavorth/services/CanonicalExecutionPipelineService.js': canonicalExecutionPipelineServiceStub,
  '@zavorth/services/CanonicalExecutionPipelineService': canonicalExecutionPipelineServiceStub,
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
  },
  '../../../../shared/config/sections/providerConfig.js': {
    ProviderSettingsSchema: {},
    buildProviderConfig: () => ({}),
    collectProviderKeyPool: () => [],
    getProviderSettings: () => ({ apiKey: '', keyPool: [], baseUrl: '', extra: {} }),
    readExplicitProviderSelection: () => ({ provider: '', model: '' }),
    DEFAULT_ECHO_LLM_FALLBACK_ORDER: [],
    parseEchoLlmFallbackOrder: () => [],
  },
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
  },
  '@zavorth/shared-config/sections/providerConfig': {
    ProviderSettingsSchema: {},
    buildProviderConfig: () => ({}),
    collectProviderKeyPool: () => [],
    getProviderSettings: () => ({ apiKey: '', keyPool: [], baseUrl: '', extra: {} }),
    readExplicitProviderSelection: () => ({ provider: '', model: '' }),
    DEFAULT_ECHO_LLM_FALLBACK_ORDER: [],
    parseEchoLlmFallbackOrder: () => [],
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
  },
  '@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge': {
    ProviderControlPlaneOpsBridge: class {},
  },
  '@zavorth/shared-config/ProviderConfigService': {
    ProviderConfigService: class {},
  },
  '../../services/HighRiskConfirmationService.js': highRiskConfirmationServiceStub,
  '../../services/approvals/HeadlessPermissionDecisionService.js': headlessPermissionDecisionServiceStub,
  '../../services/PermissionService.js': permissionServiceStub,
  '../../services/approvals/ports/TaskDecisionPort.js': taskDecisionPortStub,
  '../../services/approvals/ports/PermissionRegistryPort.js': permissionRegistryPortStub,
  '@zavorth/services/HighRiskConfirmationService': highRiskConfirmationServiceStub,
  '@zavorth/services/approvals/HeadlessPermissionDecisionService': headlessPermissionDecisionServiceStub,
  '@zavorth/services/PermissionService': permissionServiceStub,
  '@zavorth/services/approvals/ports/TaskDecisionPort': taskDecisionPortStub,
  '@zavorth/services/approvals/ports/PermissionRegistryPort': permissionRegistryPortStub,
  '../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.js': claudeAgentSdkRuntimeAdapterStub,
  '../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts': claudeAgentSdkRuntimeAdapterStub,
  'src/adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts': claudeAgentSdkRuntimeAdapterStub,
  'src/adapters/claude/ClaudeAgentSdkRuntimeAdapter': claudeAgentSdkRuntimeAdapterStub,
  '@zavorth/adapters/claude/ClaudeAgentSdkRuntimeAdapter': claudeAgentSdkRuntimeAdapterStub,
};

const originalRequire = Module.prototype.require;
Module.prototype.require = function(id) {
  if (moduleStubs[id]) {
    return moduleStubs[id];
  }
  const stubKeys = Object.keys(moduleStubs);
  for (const key of stubKeys) {
    if (id.endsWith(key) || key.endsWith(id)) {
      return moduleStubs[key];
    }
  }
  return originalRequire.call(this, id);
};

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

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (moduleStubs[request]) {
    return moduleStubs[request];
  }
  for (const [key, value] of Object.entries(moduleStubs)) {
    if (request.endsWith(key.replace('.js', '')) || key.endsWith(request.replace('.js', ''))) {
      return value;
    }
  }
  return originalLoad.apply(this, arguments);
};

console.log('[Zavorth] Runtime shim loaded - stubs active for externalized modules');
