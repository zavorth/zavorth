import type { ChatAttachment } from '@zavorth/ui';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { rendererLogger } from '../logging/rendererLogger.js';

export const SMART_PASTE_CHAR_THRESHOLD = 2000;
export const SMART_PASTE_LINE_THRESHOLD = 35;

export interface DetectedPasteFormat {
  readonly extension: 'md' | 'json' | 'diff' | 'log';
  readonly mimeType: string;
}

export interface SmartPasteBuildResult {
  readonly attachment: ChatAttachment;
  readonly rawText: string;
  readonly lineCount: number;
  readonly savedToWorkspace: boolean;
}

export function countTextLines(text: string): number {
  if (!text) return 0;
  return text.split(/\r?\n/).length;
}

export function shouldConvertPasteToAttachment(text: string): boolean {
  if (!text) return false;
  return text.length >= SMART_PASTE_CHAR_THRESHOLD || countTextLines(text) >= SMART_PASTE_LINE_THRESHOLD;
}

export function detectPastedContentFormat(text: string): DetectedPasteFormat {
  const trimmed = text.trim();
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return { extension: 'json', mimeType: 'application/json' };
    } catch (error) { rendererLogger.debug('Not valid JSON; continue structural detection.', error); }
  }

  if (/^diff --git /m.test(trimmed) || (/^--- a\//m.test(trimmed) && /^\+\+\+ b\//m.test(trimmed))) {
    return { extension: 'diff', mimeType: 'text/x-diff' };
  }

  const logLineMatches = trimmed.match(/^(?:\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}|\[(?:INFO|WARN|ERROR|DEBUG)\]|\s+at\s+\S+:\d+:\d+)/gm);
  if (logLineMatches && logLineMatches.length >= 4) {
    return { extension: 'log', mimeType: 'text/plain' };
  }

  return { extension: 'md', mimeType: 'text/markdown' };
}

function slugifyAttachmentLabel(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/^#+\s*/, '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .slice(0, 36)
    .replace(/-+$/g, '');
  return cleaned || fallback;
}

export function deriveSmartAttachmentFilename(
  text: string,
  format: DetectedPasteFormat,
  preferredTitle?: string,
): string {
  const firstLine =
    preferredTitle?.trim() ||
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length >= 3) ||
    '';
  const slug = slugifyAttachmentLabel(firstLine, 'pasted-context');
  return `${slug}.${format.extension}`;
}

export function extractMarkdownOutline(text: string, maxHeadings = 6): readonly string[] {
  const headings: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^#{1,4}\s+(.+)$/);
    if (match?.[1]) {
      headings.push(match[1].trim().slice(0, 80));
      if (headings.length >= maxHeadings) break;
    }
  }
  return headings;
}

/**
 * Builds a compact structural summary for disk-backed attachments so the agent can
 * read the full file on demand via workspace tools without re-sending large blocks
 * on every subsequent turn.
 */
export function buildCompactWorkspaceAttachmentPreview(params: {
  readonly filePath: string;
  readonly text: string;
  readonly sourceUrl?: string;
}): string {
  const lineCount = countTextLines(params.text);
  const kbSize = Math.max(1, Math.round(params.text.length / 1024));
  const headings = extractMarkdownOutline(params.text);
  const excerpt = params.text.replace(/\s+/g, ' ').trim().slice(0, 360);

  const lines: string[] = [
    `[Attached file saved to workspace: ${params.filePath} (${lineCount} lines, ~${kbSize} KB) — read on demand with file tools]`,
  ];
  if (params.sourceUrl) {
    lines.push(`Source URL: ${params.sourceUrl}`);
  }
  if (headings.length > 0) {
    lines.push(`Sections: ${headings.join(' | ')}`);
  }
  if (excerpt) {
    lines.push(`Preview: ${excerpt}${params.text.length > 360 ? '…' : ''}`);
  }
  return lines.join('\n');
}

function joinWorkspaceAttachmentPath(workspacePath: string, filename: string): string {
  const sep = workspacePath.includes('\\') ? '\\' : '/';
  const cleanRoot = workspacePath.replace(/[\\/]+$/, '');
  const uniquePrefix = Date.now().toString(36).slice(-5);
  return `${cleanRoot}${sep}.zavorth${sep}attachments${sep}${uniquePrefix}-${filename}`;
}

export async function buildSmartPasteAttachment(params: {
  readonly text: string;
  readonly workspacePath?: string | null;
  readonly sessionId?: string | null;
  readonly preferredTitle?: string;
  readonly sourceUrl?: string;
}): Promise<SmartPasteBuildResult> {
  const rawText = params.text;
  const lineCount = countTextLines(rawText);
  const format = params.sourceUrl
    ? ({ extension: 'md', mimeType: 'text/markdown' } as const)
    : detectPastedContentFormat(rawText);
  const filename = deriveSmartAttachmentFilename(rawText, format, params.preferredTitle);

  let savedFilePath: string | undefined;
  if (params.workspacePath?.trim()) {
    const candidatePath = joinWorkspaceAttachmentPath(params.workspacePath.trim(), filename);
    try {
      const writeResult = await desktopBridge.workspaceWriteFile({
        filePath: candidatePath,
        content: rawText,
      });
      if (writeResult.path) {
        savedFilePath = writeResult.path;
      }
    } catch (error: unknown) {
      rendererLogger.warn('[SmartPaste] Workspace attachment write failed:', { candidatePath, error });
      savedFilePath = undefined;
    }
  }

  if (!savedFilePath) {
    try {
      const saved = await desktopBridge.saveSessionAttachment({
        sessionId: params.sessionId ?? undefined,
        filename,
        content: rawText,
      });
      if (saved.ok && saved.filePath) {
        savedFilePath = saved.filePath;
      }
    } catch {
      savedFilePath = undefined;
    }
  }

  const previewText = savedFilePath
    ? buildCompactWorkspaceAttachmentPreview({
        filePath: savedFilePath,
        text: rawText,
        sourceUrl: params.sourceUrl,
      })
    : rawText;

  const attachment: ChatAttachment = {
    id: `${params.sourceUrl ? 'page' : 'paste'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'file',
    name: params.preferredTitle?.trim() || filename,
    mimeType: format.mimeType,
    sizeBytes: rawText.length,
    ...(params.sourceUrl ? { url: params.sourceUrl } : {}),
    ...(savedFilePath ? { filePath: savedFilePath } : {}),
    previewText,
    origin: 'paste',
  };

  return {
    attachment,
    rawText,
    lineCount,
    savedToWorkspace: Boolean(savedFilePath),
  };
}
