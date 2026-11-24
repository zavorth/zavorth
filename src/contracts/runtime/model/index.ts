/**
 * Canonical model runtime contract barrel.
 *
 * Public surface of the canonical LLM runtime contracts: protocol, route,
 * capabilities, normalized request/response, failure taxonomy, receipts,
 * validation schemas and mappers. Consumers import from here; the modules
 * above are the source of truth.
 */
export * from './ProviderProtocol.js';
export * from './ModelCapabilities.js';
export * from './ResolvedModelRoute.js';
export * from './NormalizedModelRequest.js';
export * from './NormalizedModelResponse.js';
export * from './CanonicalProviderEvent.js';
export * from './CanonicalModelRuntime.js';
export * from './RuntimeFailureTaxonomy.js';
export * from './RuntimeFailureClassifier.js';
export * from './RuntimeRouteReceipt.js';
export * from './RuntimeContractSchemas.js';
export * from './RuntimeMetadataMapper.js';
export * from './NormalizedModelResponseMapper.js';
