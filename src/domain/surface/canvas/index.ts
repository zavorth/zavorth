/**
 * Z-Canvas engine barrel (Marco G1) — canonical document schemas, the
 * abstract generation provider port and the prompt-to-canvas service.
 */

export {
  CANVAS_NODE_TYPES,
  canvasDocumentSchema,
  canvasNodeSchema,
  canvasNodeIdSchema,
} from './domain/CanvasNodeSchemas.js';
export type {
  CanvasNodeType,
  CanvasNode,
  CanvasContainerNode,
  CanvasCardNode,
  CanvasMetricNode,
  CanvasFlowNode,
  CanvasTickerNode,
  CanvasDocument,
} from './domain/CanvasNodeSchemas.js';
export type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from './domain/ICanvasGenerationProviderPort.js';
export {
  CanvasPromptGenerationService,
} from './application/services/CanvasPromptGenerationService.js';
export type {
  CanvasPromptGenerationServiceOptions,
  CanvasGenerationOutcome,
} from './application/services/CanvasPromptGenerationService.js';
export { CanvasWorkspaceContextEnricher } from './application/services/CanvasWorkspaceContextEnricher.js';
export type {
  CanvasWorkspaceContextInput,
  CanvasNodeInventoryEntry,
  EnrichedCanvasContext,
} from './application/services/CanvasWorkspaceContextEnricher.js';
export {
  CanvasGenerationTransportError,
  LlmCanvasGenerationAdapter,
} from './infrastructure/adapters/LlmCanvasGenerationAdapter.js';
export type {
  LlmChatClient,
  LlmChatMessage,
  LlmChatCompletion,
  LlmCanvasGenerationAdapterOptions,
} from './infrastructure/adapters/LlmCanvasGenerationAdapter.js';
export { CanvasGenerateEndpoint } from './infrastructure/http/CanvasGenerateEndpoint.js';
export type {
  CanvasGenerateEndpointDeps,
  CanvasHttpResponse,
} from './infrastructure/http/CanvasGenerateEndpoint.js';
export {
  CanvasRouteHandler,
  createCanvasRouteHandler,
  CANVAS_GENERATE_PATH,
} from './infrastructure/http/CanvasRouteHandler.js';
export type {
  CanvasRouteHandlerOptions,
  CanvasRouteRequest,
  CanvasRouteResponse,
  CanvasEmergencyStatus,
} from './infrastructure/http/CanvasRouteHandler.js';
export { createCanvasEngine } from './infrastructure/composition/CanvasEngineFactory.js';
export type {
  CanvasEngine,
  CanvasEngineFactoryOptions,
} from './infrastructure/composition/CanvasEngineFactory.js';
