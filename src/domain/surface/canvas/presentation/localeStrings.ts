/**
 * CanvasLocaleStrings - typed locale contract for the canvas presentation
 * layer. The Studio injects translations from the Locales catalog via the
 * locale prop. The domain exports ONLY the contract - zero hardcoded
 * user-facing strings in the domain (per clean-code English-first).
 *
 * The composition root (CanvasWorkspaceClient.tsx) resolves the locale
 * from the Locales catalog and passes the result as a REQUIRED prop.
 */

export interface CanvasLocaleStrings {
  regenerate: string;
  generate: string;
  promptPlaceholder: string;
  emptyState: string;
  integrityIntact: string;
  integritySalvaged: (count: number) => string;
  generating: string;
  generationError: string;
  previewFailureTitle: string;
  previewFailureSubtitle: string;
  fixErrorAction: string;
  fixingErrorState: string;
  showConsoleAction: string;
  hideConsoleAction: string;
  clearConsoleAction: string;
  egressBlockedNotice: string;
  compilingState: string;
  transformingState: string;
  previewUnsupportedState: string;
  consoleTitle: string;
  consoleEmptyState: string;
  dismissErrorAction: string;
  /** 300ms CodeSyncGate debounce status labels (editor pane header). */
  syncStateSaved: string;
  syncStateSyncing: string;
  /** Entities/Document mode toggle pills (workspace client). */
  modeEntitiesLabel: string;
  modeDocumentLabel: string;
  /** Local fallback canvas shown while the generation gateway is offline. */
  gatewayOfflineCanvasTitle: string;
  gatewayOfflineCanvasCardTitle: string;
  gatewayOfflineCanvasBody: string;
  /** Error panel fallback when no error message is available. */
  unknownErrorState: string;
  /** Workbench PDF and Mermaid integration strings. */
  workbenchPdfViewerPageOf: string;
  workbenchMermaidOpenInStudio: string;
  workbenchMermaidCopySvg: string;
}