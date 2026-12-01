import type { StudioDocument } from './StudioDocumentContracts';

/**
 * The editor's working copy of one saved document.
 *
 * `baseHtml` is the last bytes the backend confirmed; `html` is what the
 * operator currently sees. Dirtiness is the comparison, never a separate flag
 * that can disagree with the text.
 */
export interface StudioEditorDraft {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly baseHtml: string;
  readonly html: string;
}

export function createStudioEditorDraft(document: StudioDocument): StudioEditorDraft {
  return {
    sessionId: document.sessionId,
    attemptId: document.attemptId,
    baseHtml: document.html,
    html: document.html,
  };
}

export function updateStudioEditorDraft(
  draft: StudioEditorDraft,
  html: string,
): StudioEditorDraft {
  return { ...draft, html };
}

export function isStudioEditorDraftDirty(draft: StudioEditorDraft): boolean {
  return draft.html !== draft.baseHtml;
}

export function revertStudioEditorDraft(draft: StudioEditorDraft): StudioEditorDraft {
  return { ...draft, html: draft.baseHtml };
}

/**
 * Aligns a draft with the document the store currently holds.
 *
 * - A different attempt or session always starts a new draft.
 * - The same saved bytes leave the draft untouched.
 * - The document containing the draft's bytes is a save; adopt the new base.
 * - Any other bytes came from somewhere else (a generation or another pane),
 *   so the external document wins and the stale draft is replaced.
 */
export function reconcileStudioEditorDraft(
  draft: StudioEditorDraft,
  document: StudioDocument,
): StudioEditorDraft {
  if (draft.sessionId !== document.sessionId || draft.attemptId !== document.attemptId) {
    return createStudioEditorDraft(document);
  }
  if (draft.baseHtml === document.html) {
    return draft;
  }
  if (draft.html === document.html) {
    return { ...draft, baseHtml: document.html };
  }
  return createStudioEditorDraft(document);
}
