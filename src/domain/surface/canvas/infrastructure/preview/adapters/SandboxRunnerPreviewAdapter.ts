/**
 * SandboxRunnerPreviewAdapter — diagnostic fallback for artifacts no
 * other preview adapter claims: it executes the code behind a structural
 * sandbox run port and renders the escaped stdout/stderr inside a basic
 * pre block. This is diagnostic output, not final UI design. When
 * constructed without a language token list the adapter acts as a
 * universal fallback (accepts any token); with a list it stays
 * exact-token based like every other adapter.
 */

import type {
  CanvasPreviewArtifact,
  CanvasPreviewRenderResult,
  ICanvasPreviewAdapter,
} from '../ICanvasPreviewAdapter.js';
import { matchesPreviewLanguageToken } from '../CanvasPreviewRegistry.js';

/** Structural port for sandboxed code execution. */
export interface ICanvasSandboxRunPort {
  run(request: { code: string; languageToken: string }): Promise<{
    ok: boolean;
    stdout: string;
    stderr: string;
    exitCode: number;
  }>;
}

/** Escapes HTML-special characters so arbitrary output embeds safely. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&#38;')
    .replace(/</g, '&#60;')
    .replace(/>/g, '&#62;')
    .replace(/"/g, '&#34;')
    .replace(/'/g, '&#39;');
}

export class SandboxRunnerPreviewAdapter implements ICanvasPreviewAdapter {
  public readonly id = 'sandbox-runner';

  private readonly runPort: ICanvasSandboxRunPort;

  constructor(
    runPort: ICanvasSandboxRunPort,
    public readonly languages: readonly string[] = [],
  ) {
    this.runPort = runPort;
  }

  public canRender(artifact: CanvasPreviewArtifact): boolean {
    // An empty token list is the explicit universal-fallback configuration.
    return this.languages.length === 0 || matchesPreviewLanguageToken(this.languages, artifact.language);
  }

  public async render(artifact: CanvasPreviewArtifact): Promise<CanvasPreviewRenderResult> {
    if (!this.canRender(artifact)) {
      return {
        status: 'unsupported',
        modality: 'none',
        message: `sandbox runner preview adapter does not accept language "${artifact.language}"`,
      };
    }
    let outcome: Awaited<ReturnType<ICanvasSandboxRunPort['run']>>;
    try {
      outcome = await this.runPort.run({ code: artifact.content, languageToken: artifact.language });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return { status: 'error', modality: 'sandbox-runner', message: `sandbox run failed: ${reason}` };
    }
    if (!outcome.ok) {
      const stderr = typeof outcome.stderr === 'string' ? outcome.stderr.trim() : '';
      const message = `sandbox run failed (exit code ${outcome.exitCode}): ${stderr || 'no stderr captured'}`;
      return { status: 'error', modality: 'sandbox-runner', message };
    }
    const stdout = typeof outcome.stdout === 'string' ? outcome.stdout : '';
    const stderr = typeof outcome.stderr === 'string' ? outcome.stderr : '';
    const sections: string[] = [];
    if (stdout.length > 0) {
      sections.push('[stdout]', escapeHtml(stdout));
    }
    if (stderr.length > 0) {
      sections.push('[stderr]', escapeHtml(stderr));
    }
    if (sections.length === 0) {
      sections.push('(no output captured)');
    }
    return {
      status: 'ready',
      modality: 'sandbox-runner',
      html: `<pre>\n${sections.join('\n')}\n</pre>`,
    };
  }
}
