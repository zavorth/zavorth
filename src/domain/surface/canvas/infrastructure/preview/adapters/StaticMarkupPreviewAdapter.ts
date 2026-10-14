/**
 * StaticMarkupPreviewAdapter — renders browser-native static artifacts
 * (html, htm, css, svg, xml) as iframe srcDoc content. html/htm documents
 * pass through untouched; css is wrapped in a minimal shell with a style
 * element; svg is wrapped inline; xml is shown escaped inside a basic
 * pre block so the raw markup stays legible. The accepted token set is
 * explicit configuration passed to the constructor — matching is
 * exact-token based, never pattern based.
 */

import type {
  CanvasPreviewArtifact,
  CanvasPreviewRenderResult,
  ICanvasPreviewAdapter,
} from '../ICanvasPreviewAdapter.js';
import { matchesPreviewLanguageToken } from '../CanvasPreviewRegistry.js';
import { escapeHtml } from './SandboxRunnerPreviewAdapter.js';

export class StaticMarkupPreviewAdapter implements ICanvasPreviewAdapter {
  public readonly id = 'static-markup';

  constructor(public readonly languages: readonly string[]) {}

  public canRender(artifact: CanvasPreviewArtifact): boolean {
    return matchesPreviewLanguageToken(this.languages, artifact.language);
  }

  public async render(artifact: CanvasPreviewArtifact): Promise<CanvasPreviewRenderResult> {
    if (!this.canRender(artifact)) {
      return {
        status: 'unsupported',
        modality: 'none',
        message: `static markup preview adapter does not accept language "${artifact.language}"`,
      };
    }
    const content = typeof artifact.content === 'string' ? artifact.content : '';
    return {
      status: 'ready',
      modality: 'iframe-srcdoc',
      html: this.buildSrcDoc(artifact.language, content),
    };
  }

  private buildSrcDoc(language: string, content: string): string {
    if (this.isLanguage(language, 'html', 'htm')) {
      return content;
    }
    if (this.isLanguage(language, 'css')) {
      return this.buildShell(`<style>\n${content}\n</style>`);
    }
    if (this.isLanguage(language, 'svg')) {
      // svg is valid inline markup — embedded raw inside the shell.
      return this.buildShell(content);
    }
    if (this.isLanguage(language, 'xml')) {
      // Raw XML tags would be reinterpreted as unknown HTML elements;
      // show the escaped source instead.
      return this.buildShell(`<pre>${escapeHtml(content)}</pre>`);
    }
    // Any other explicitly accepted token renders as-is (configuration decides).
    return content;
  }

  /** Minimal, design-free document shell for non-standalone artifacts. */
  private buildShell(body: string): string {
    return ['<!doctype html>', '<html>', '<head>', '<meta charset="utf-8">', '</head>', '<body>', body, '</body>', '</html>'].join('\n');
  }

  private isLanguage(language: string, ...tokens: string[]): boolean {
    return matchesPreviewLanguageToken(tokens, language);
  }
}
