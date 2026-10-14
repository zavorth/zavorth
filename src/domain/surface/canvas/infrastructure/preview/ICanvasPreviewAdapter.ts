/**
 * ICanvasPreviewAdapter — structural port for preview surfaces: adapters
 * classify renderable artifacts (language + content) into a modality the
 * host UI knows how to display. Adapters are headless — they produce
 * status/modality/html classifications, never visual design.
 */

/** A renderable artifact emitted by the canvas engine. */
export interface CanvasPreviewArtifact {
  /** Normalized language token (e.g. 'html', 'md', 'tsx'). */
  language: string;
  /** Raw artifact content. */
  content: string;
}

/** Classification result returned by a preview adapter. */
export interface CanvasPreviewRenderResult {
  status: 'ready' | 'compiling' | 'unsupported' | 'error';
  modality: 'iframe-srcdoc' | 'markdown' | 'sandbox-runner' | 'none';
  /** Self-contained document for iframe-based modalities (absent for classification-only modalities). */
  html?: string;
  /** Human-readable diagnostics for 'error'/'unsupported' outcomes. */
  message?: string;
}

/** Preview adapter contract resolved by the CanvasPreviewRegistry. */
export interface ICanvasPreviewAdapter {
  /** Stable adapter identifier (diagnostics and testing). */
  readonly id: string;
  /** Exact-token membership test against the adapter's declared language set. */
  canRender(artifact: CanvasPreviewArtifact): boolean;
  /** Classifies (and for iframe modalities materializes) the artifact. Never throws. */
  render(artifact: CanvasPreviewArtifact): Promise<CanvasPreviewRenderResult>;
}
