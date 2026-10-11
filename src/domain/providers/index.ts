export * from './ProvidersFacade.js';
export * from './infrastructure/ModelPickerContractService.js';
export * from './catalog/index.js';
export * from './domain/ports/ILanguageModelProvider.js';
export * from './domain/ports/ICapabilityCompensationBroker.js';
export * from './application/services/UniversalCapabilityBroker.js';
export * from './infrastructure/protocols/ProtocolAdapter.js';
export * from './infrastructure/protocols/ProviderFailure.js';
export * from './infrastructure/protocols/ModelCapabilities.js';
export * from './infrastructure/protocols/RetryPolicyEngine.js';
export * from './infrastructure/protocols/HostErrorCatalog.js';

export {
  ZAVORTH_TOOL_SPEC_IMMUNE_MARKER,
  ZAVORTH_STRUCTURED_OUTPUT_MARKER,
} from './domain/ports/ICapabilityCompensationBroker.js';

// Absorbed from domain/ai-routing (M10.6 fold)
export * from './domain/PromptCachePrefixOptimizerService.js';
export * from './domain/ProviderMeshFailoverRouterService.js';
