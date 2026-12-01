import type {
  CanvasAttemptSnapshot,
  CanvasFileSnapshot,
  CanvasSessionSnapshot,
} from '../../../contracts/runtime/ExecutionEngineContract.js';
import { isSeededCanvasAttempt } from './CanvasSessionService.js';

/**
 * The only Studio document projection.
 *
 * Studio is HTML-design-first: an attempt without an HTML file has no document
 * to preview. A seeded attempt is a designed empty state, not the operator's
 * work, so it never becomes a document.
 */
export interface StudioCanvasDocument {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly fileName: string;
  readonly mimeType: 'text/html';
  readonly content: string;
  readonly updatedAt: string;
}

export function projectStudioCanvasDocument(
  session: CanvasSessionSnapshot,
): StudioCanvasDocument | null {
  const activeAttempt = resolveActiveCanvasAttempt(session);
  if (!activeAttempt || isSeededCanvasAttempt(activeAttempt)) {
    return null;
  }

  const file = selectStudioCanvasHtmlFile(activeAttempt.files);
  if (!file) {
    return null;
  }

  return {
    sessionId: session.sessionId,
    attemptId: activeAttempt.id,
    fileName: file.path,
    mimeType: 'text/html',
    content: file.content,
    updatedAt: session.updatedAt,
  };
}

export function resolveActiveCanvasAttempt(
  session: CanvasSessionSnapshot,
): CanvasAttemptSnapshot | null {
  if (!session.activeAttemptId) return null;
  return session.attempts.find((attempt) => attempt.id === session.activeAttemptId) ?? null;
}

export function selectStudioCanvasHtmlFile(
  files: readonly CanvasFileSnapshot[],
): CanvasFileSnapshot | null {
  const htmlFiles = files.filter(isHtmlSnapshot);
  return htmlFiles.find((file) => isIndexFileName(file.path)) ?? htmlFiles[0] ?? null;
}

function isHtmlSnapshot(file: CanvasFileSnapshot): boolean {
  return file.mimeType.split(';')[0]?.trim().toLowerCase() === 'text/html';
}

function isIndexFileName(filePath: string): boolean {
  const baseName = filePath.replace(/\\/g, '/').split('/').pop()?.toLowerCase();
  return baseName === 'index.html' || baseName === 'index.htm';
}
