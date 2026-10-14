/**
 * MarkdownPreviewAdapter — classification-only adapter for markdown
 * artifacts: the host UI already owns a markdown renderer, so the
 * adapter just resolves the artifact to modality 'markdown' without
 * producing any html. The accepted token set is explicit configuration
 * passed to the constructor — matching is exact-token based.
 */

import type {
  CanvasPreviewArtifact,
  CanvasPreviewRenderResult,
  ICanvasPreviewAdapter,
} from '../ICanvasPreviewAdapter.js';
import { matchesPreviewLanguageToken } from '../CanvasPreviewRegistry.js';

export class MarkdownPreviewAdapter implements ICanvasPreviewAdapter {
  public readonly id = 'markdown';

  constructor(public readonly languages: readonly string[]) {}

  public canRender(artifact: CanvasPreviewArtifact): boolean {
    return matchesPreviewLanguageToken(this.languages, artifact.language);
  }

  public async render(artifact: CanvasPreviewArtifact): Promise<CanvasPreviewRenderResult> {
    if (!this.canRender(artifact)) {
      return {
        status: 'unsupported',
        modality: 'none',
        message: `markdown preview adapter does not accept language "${artifact.language}"`,
      };
    }
    // The UI renders the artifact content with its own markdown renderer.
    return { status: 'ready', modality: 'markdown' };
  }
}
