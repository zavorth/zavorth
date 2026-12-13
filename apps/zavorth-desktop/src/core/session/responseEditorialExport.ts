import { slugifyFilename, triggerFileDownload } from './sessionExportFormatter';
import { openFileInStudio } from '../studio/StudioStore';
import { openRightPaneTab } from '../workspace/workspaceLayoutStorage';

export type ResponseDensityMode = 'shorter' | 'simpler' | 'steps';

/** Exports a single assistant response as a clean Markdown file. */
export function exportResponseAsMarkdown(content: string, titleHint?: string): void {
  const slug = slugifyFilename(titleHint || 'zavorth-response');
  triggerFileDownload(`${slug}.md`, content, 'text/markdown;charset=utf-8');
}

/** Opens a single assistant response as a Markdown document in Zavorth Studio. */
export function openResponseInStudio(content: string, titleHint?: string): void {
  const slug = slugifyFilename(titleHint || 'zavorth-response');
  openFileInStudio(`${slug}.md`, content, 'markdown');
  openRightPaneTab('studio');
}

/**
 * Opens a clean editorial print/PDF view of a single response without sidebar or
 * chrome clutter. Uses a sandboxed print window and escapes HTML safely.
 */
export function exportResponseAsPrintPdf(content: string, titleHint?: string): void {
  if (typeof window === 'undefined') return;
  const escapedTitle = escapeHtml(titleHint || 'Zavorth');
  const escapedBody = escapeHtml(content).replace(/\n/g, '<br />');
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapedTitle}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 740px; margin: 40px auto; padding: 0 24px; color: #18181b; line-height: 1.65; font-size: 14px; }
    h1 { font-size: 18px; margin-bottom: 16px; border-bottom: 1px solid #e4e4e7; padding-bottom: 8px; }
    article { white-space: pre-wrap; word-break: break-word; }
    @media print { body { margin: 16px auto; } }
  </style>
</head>
<body>
  <h1>${escapedTitle}</h1>
  <article>${escapedBody}</article>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;

  const printWin = window.open('', '_blank', 'noopener,noreferrer');
  if (!printWin) return;
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
}

/** Builds a focused, language-neutral re-reading prompt for a specific assistant response. */
export function buildResponseDensityPrompt(
  mode: ResponseDensityMode,
  sourceContent: string,
): string {
  const excerpt =
    sourceContent.length > 1800 ? `${sourceContent.slice(0, 1800)}…` : sourceContent;
  if (mode === 'shorter') {
    return `Rewrite your previous answer in the same language, much more concisely (3–5 crisp bullet points):\n\n${excerpt}`;
  }
  if (mode === 'simpler') {
    return `Explain your previous answer in the same language in much simpler, everyday terms without jargon:\n\n${excerpt}`;
  }
  return `Turn your previous answer in the same language into a clear, actionable step-by-step guide:\n\n${excerpt}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
