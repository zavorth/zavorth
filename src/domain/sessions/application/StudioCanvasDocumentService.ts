import type { CanvasSessionService } from './CanvasSessionService.js';
import { isSeededCanvasAttempt } from './CanvasSessionService.js';
import {
  projectStudioCanvasDocument,
  resolveActiveCanvasAttempt,
  selectStudioCanvasHtmlFile,
  type StudioCanvasDocument,
} from './StudioCanvasDocumentProjection.js';

export interface StudioCanvasDocumentWriteInput {
  readonly sessionId: string;
  readonly content: string;
}

/** The backend operations the Studio control-socket door exposes. */
export interface StudioCanvasDocumentServicePort {
  read(sessionId: string): Promise<StudioCanvasDocument | null>;
  write(input: StudioCanvasDocumentWriteInput): Promise<StudioCanvasDocument>;
}

/**
 * Reads and writes the active attempt's HTML document.
 *
 * Reading is side-effect free. Writing refuses a missing session, a seeded
 * attempt, and an attempt without HTML, so a surface cannot turn the starter
 * or an unrelated artifact into the operator's document.
 */
export function createStudioCanvasDocumentService(
  sessions: Pick<CanvasSessionService, 'find' | 'updateActiveAttemptContent'>,
): StudioCanvasDocumentServicePort {
  return {
    async read(sessionId: string): Promise<StudioCanvasDocument | null> {
      const session = sessions.find(sessionId);
      return session ? projectStudioCanvasDocument(session) : null;
    },

    async write(input: StudioCanvasDocumentWriteInput): Promise<StudioCanvasDocument> {
      const session = sessions.find(input.sessionId);
      if (!session) {
        throw new Error(`Canvas session not found: ${input.sessionId}`);
      }
      const activeAttempt = resolveActiveCanvasAttempt(session);
      if (!activeAttempt || isSeededCanvasAttempt(activeAttempt)) {
        throw new Error('The canvas session has no saved document to update.');
      }
      const targetFile = selectStudioCanvasHtmlFile(activeAttempt.files);
      if (!targetFile) {
        throw new Error('The canvas session has no HTML document to update.');
      }
      const updated = await sessions.updateActiveAttemptContent(input.sessionId, {
        code: input.content,
        language: 'html',
        filePath: targetFile.path,
      });
      if (!updated) {
        throw new Error('The canvas document could not be updated.');
      }
      const document = projectStudioCanvasDocument(updated);
      if (!document) {
        throw new Error('The canvas document could not be projected after the update.');
      }
      return document;
    },
  };
}
