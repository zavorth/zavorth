/**
 * Z-Canvas engine barrel (Marco G1) — canonical document schemas, the
 * abstract generation provider port, the prompt-to-canvas service, the
 * runtime telemetry bridge, auto-heal orchestration and preview adapters.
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
export { requestRuntimeAutoHeal } from './application/services/RuntimeAutoHealService.js';
export type {
  RuntimeAutoHealInput,
  AutoHealResult,
} from './application/services/RuntimeAutoHealService.js';
export { requestEditorCodeHeal } from './application/services/CanvasEditorCodeHealService.js';
export type {
  CanvasCodeRepairRequest,
  CanvasCodeRepairOutcome,
  ICanvasCodeRepairPort,
  CanvasEditorCodeHealInput,
  CanvasEditorCodeHealResult,
} from './application/services/CanvasEditorCodeHealService.js';
export {
  CanvasDynamicLocaleService,
  normalizeCanvasLocaleTag,
} from './application/services/CanvasDynamicLocaleService.js';
export type {
  CanvasDynamicLocaleServiceOptions,
  CanvasLocaleResolutionSource,
  ICanvasLocaleTranslationPort,
  CanvasLocaleTranslationRequest,
  CanvasLocaleTranslationResult,
} from './application/services/CanvasDynamicLocaleService.js';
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
export { LlmCanvasCodeRepairAdapter } from './infrastructure/adapters/LlmCanvasCodeRepairAdapter.js';
export type {
  LlmCanvasCodeRepairAdapterOptions,
} from './infrastructure/adapters/LlmCanvasCodeRepairAdapter.js';
export { LlmCanvasLocaleTranslationAdapter } from './infrastructure/adapters/LlmCanvasLocaleTranslationAdapter.js';
export type {
  LlmCanvasLocaleTranslationAdapterOptions,
} from './infrastructure/adapters/LlmCanvasLocaleTranslationAdapter.js';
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
export {
  CANVAS_TELEMETRY_BUFFER_CAP,
  CANVAS_TELEMETRY_CHANNEL,
  CanvasConsoleEntrySchema,
  CanvasRuntimeErrorSchema,
  CanvasRuntimeTelemetryBridge,
  CanvasTelemetryEnvelopeSchema,
  createCanvasRuntimeBridgeScript,
} from './infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
export type {
  CanvasConsoleEntry,
  CanvasRuntimeError,
  CanvasRuntimeTelemetryEntry,
  CanvasTelemetryEnvelope,
  CanvasTelemetryEventTargetLike,
} from './infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
export type {
  CanvasPreviewArtifact,
  CanvasPreviewRenderResult,
  ICanvasPreviewAdapter,
} from './infrastructure/preview/ICanvasPreviewAdapter.js';
export {
  CanvasPreviewRegistry,
  matchesPreviewLanguageToken,
  normalizePreviewLanguageToken,
} from './infrastructure/preview/CanvasPreviewRegistry.js';
export { StaticMarkupPreviewAdapter } from './infrastructure/preview/adapters/StaticMarkupPreviewAdapter.js';
export { MarkdownPreviewAdapter } from './infrastructure/preview/adapters/MarkdownPreviewAdapter.js';
export {
  TransformingPreviewAdapter,
} from './infrastructure/preview/adapters/TransformingPreviewAdapter.js';
export type {
  ICanvasCodeTransformPort,
  TransformingPreviewAdapterOptions,
} from './infrastructure/preview/adapters/TransformingPreviewAdapter.js';
export {
  SandboxRunnerPreviewAdapter,
  escapeHtml,
} from './infrastructure/preview/adapters/SandboxRunnerPreviewAdapter.js';
export type {
  ICanvasSandboxRunPort,
} from './infrastructure/preview/adapters/SandboxRunnerPreviewAdapter.js';
export { CodeSyncGate } from '../../../presentation/surface/canvas/hooks/CodeSyncGate.js';
export type { CodeSyncGateOptions } from '../../../presentation/surface/canvas/hooks/CodeSyncGate.js';

// Streaming generation (D3)
export {
  parsePartialCanvasDocument,
  CanvasProgressiveDocumentAssembler,
} from './application/services/CanvasStreamingGenerationService.js';
export type {
  CanvasGenerationStreamEvent,
  ICanvasGenerationStreamPort,
} from './application/services/CanvasStreamingGenerationService.js';
export {
  LlmCanvasGenerationStreamAdapter,
  CANVAS_STREAM_ADAPTER_MODE,
} from './infrastructure/adapters/LlmCanvasGenerationStreamAdapter.js';
export type {
  LlmCanvasGenerationStreamAdapterOptions,
} from './infrastructure/adapters/LlmCanvasGenerationStreamAdapter.js';
