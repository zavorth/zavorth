/**
 * Canvas presentation barrel — canvas-styled React renderers for the five
 * canvas node families plus the polymorphic document renderer (Marco G6).
 */

export { CanvasDesignTokens, canvasDesignCssVariables } from './tokens.js';
export { ContainerNodeView } from './nodes/ContainerNodeView.js';
export type { ContainerLayout } from './nodes/ContainerNodeView.js';
export { CardNodeView } from './nodes/CardNodeView.js';
export { MetricNodeView } from './nodes/MetricNodeView.js';
export { FlowNodeView } from './nodes/FlowNodeView.js';
export { TickerNodeView } from './nodes/TickerNodeView.js';
export { DIAGNOSTIC_CARD_TITLE_PREFIX, findDiagnosticCard } from './nodes/diagnostic.js';
export type { DiagnosticCardHit } from './nodes/diagnostic.js';
export { CodeSyncGate } from './hooks/CodeSyncGate.js';
export type { CodeSyncGateOptions } from './hooks/CodeSyncGate.js';
export { useDebouncedCodeSync } from './hooks/useDebouncedCodeSync.js';
export type { UseDebouncedCodeSyncResult } from './hooks/useDebouncedCodeSync.js';
export { CanvasRuntimeControllerCore } from './CanvasRuntimeControllerCore.js';
export type {
  CanvasRuntimeBridgeHandle,
  CanvasRuntimeControllerOptions,
  CanvasRuntimeControllerState,
} from './CanvasRuntimeControllerCore.js';
export { useCanvasRuntimeController } from './hooks/useCanvasRuntimeController.js';
export type { CanvasRuntimeController } from './hooks/useCanvasRuntimeController.js';
export { CanvasErrorBoundary } from './CanvasErrorBoundary.js';
export type { CanvasErrorBoundaryProps } from './CanvasErrorBoundary.js';
export {
  CanvasAmbientWaveShader,
  CanvasStealthErrorToast,
  CanvasInteractiveConsoleDrawer,
  CanvasRuntimeUxOverlay,
} from './components/CanvasRuntimeUxOverlay.js';
export type { CanvasRuntimeUxOverlayProps } from './components/CanvasRuntimeUxOverlay.js';
export { CanvasDocumentRenderer } from './CanvasDocumentRenderer.js';
export type { CanvasDocumentRendererProps } from './CanvasDocumentRenderer.js';
export {
  CanvasStudioWorkspace,
  useCanvasDocument,
} from './CanvasStudioWorkspace.js';
export type {
  CanvasStudioWorkspaceProps,
} from './CanvasStudioWorkspace.js';
export type {
  CanvasDocumentStatus,
  CanvasDocumentHealth,
  CanvasDocumentState,
  CanvasGenerateOptions,
  UseCanvasDocumentResult,
} from './hooks/useCanvasDocument.js';
export { CANVAS_LOCALE_CATALOG, resolveCanvasLocaleFromCatalog } from './canvasLocaleCatalog.js';
export type { CanvasLocaleStrings } from './localeStrings.js';
