/**
 * TransformingPreviewAdapter — serves non-browser-native artifacts (e.g.
 * typed component frameworks) by delegating compilation to a structural
 * transform port and surfacing the produced HTML as iframe srcDoc.
 *
 * Because render() is async, the transient 'compiling' phase is emitted
 * through the optional onStatusChange constructor callback so the UI
 * layer can derive an isCompiling flag; the resolved result itself
 * carries the terminal status. The adapter performs no framework
 * detection of its own — the composition root decides which tokens it
 * serves via the constructor language list, and the transform port owns
 * the actual pipeline.
 */

import type {
  CanvasPreviewArtifact,
  CanvasPreviewRenderResult,
  ICanvasPreviewAdapter,
} from '../ICanvasPreviewAdapter.js';
import { matchesPreviewLanguageToken } from '../CanvasPreviewRegistry.js';
import { logger } from '../../../../../../logger.js';

/** Structural port for code -> self-contained HTML transform pipelines. */
export interface ICanvasCodeTransformPort {
  transform(request: {
    code: string;
    sourceToken: string;
    outputLanguage: string;
  }): Promise<{ status: 'ready' | 'error'; html?: string; message?: string }>;
}

export interface TransformingPreviewAdapterOptions {
  /** Target output language requested from the transform port (defaults to 'html'). */
  outputLanguage?: string;
  /** Optional status sink ('compiling' -> terminal status) so the UI can derive isCompiling. */
  onStatusChange?: (status: CanvasPreviewRenderResult['status']) => void;
}

export class TransformingPreviewAdapter implements ICanvasPreviewAdapter {
  public readonly id = 'transforming';

  private readonly transformPort: ICanvasCodeTransformPort;
  private readonly outputLanguage: string;
  private readonly onStatusChange?: (status: CanvasPreviewRenderResult['status']) => void;

  constructor(
    public readonly languages: readonly string[],
    transformPort: ICanvasCodeTransformPort,
    options: TransformingPreviewAdapterOptions = {},
  ) {
    this.transformPort = transformPort;
    this.outputLanguage = options.outputLanguage?.trim() || 'html';
    this.onStatusChange = options.onStatusChange;
  }

  public canRender(artifact: CanvasPreviewArtifact): boolean {
    return matchesPreviewLanguageToken(this.languages, artifact.language);
  }

  public async render(artifact: CanvasPreviewArtifact): Promise<CanvasPreviewRenderResult> {
    if (!this.canRender(artifact)) {
      return {
        status: 'unsupported',
        modality: 'none',
        message: `transforming preview adapter does not accept language "${artifact.language}"`,
      };
    }
    this.emitStatus('compiling');
    let outcome: Awaited<ReturnType<ICanvasCodeTransformPort['transform']>>;
    try {
      outcome = await this.transformPort.transform({
        code: artifact.content,
        sourceToken: artifact.language,
        outputLanguage: this.outputLanguage,
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.emitStatus('error');
      // Errors keep the adapter's native channel so the UI routes diagnostics consistently.
      return { status: 'error', modality: 'iframe-srcdoc', message: `transform failed: ${reason}` };
    }
    if (outcome.status === 'ready' && typeof outcome.html === 'string') {
      this.emitStatus('ready');
      return { status: 'ready', modality: 'iframe-srcdoc', html: outcome.html };
    }
    this.emitStatus('error');
    return {
      status: 'error',
      modality: 'iframe-srcdoc',
      message: outcome.message ?? 'transform did not produce html output',
    };
  }

  /** Status sink notification — a failing sink must never break rendering. */
  private emitStatus(status: CanvasPreviewRenderResult['status']): void {
    if (!this.onStatusChange) {
      return;
    }
    try {
      this.onStatusChange(status);
    } catch (error) { logger.debug('Swallowed by design.', error); }
  }
}
