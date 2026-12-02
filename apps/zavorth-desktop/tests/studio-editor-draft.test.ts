import { describe, expect, it } from 'vitest';
import {
  createStudioEditorDraft,
  isStudioEditorDraftDirty,
  reconcileStudioEditorDraft,
  revertStudioEditorDraft,
  updateStudioEditorDraft,
} from '../src/core/studio/StudioEditorDraft';
import type { StudioDocument } from '../src/core/studio/StudioDocumentContracts';

const DOCUMENT: StudioDocument = {
  sessionId: 'session-1',
  attemptId: 'attempt-1',
  fileName: 'index.html',
  contentType: 'text/html',
  html: '<html lang="en"><body><h1>Saved</h1></body></html>',
  updatedAt: '2026-11-30T12:00:00.000Z',
};

describe('Studio editor draft', () => {
  it('starts clean from the saved bytes', () => {
    const draft = createStudioEditorDraft(DOCUMENT);

    expect(draft.baseHtml).toBe(DOCUMENT.html);
    expect(draft.html).toBe(DOCUMENT.html);
    expect(isStudioEditorDraftDirty(draft)).toBe(false);
  });

  it('derives dirtiness from the text and reverts to the saved bytes', () => {
    const edited = updateStudioEditorDraft(
      createStudioEditorDraft(DOCUMENT),
      '<html lang="en"><body><h1>Edited</h1></body></html>',
    );

    expect(isStudioEditorDraftDirty(edited)).toBe(true);
    expect(edited.baseHtml).toBe(DOCUMENT.html);

    const reverted = revertStudioEditorDraft(edited);
    expect(reverted.html).toBe(DOCUMENT.html);
    expect(isStudioEditorDraftDirty(reverted)).toBe(false);
  });

  it('keeps a draft while the saved bytes are unchanged', () => {
    const draft = updateStudioEditorDraft(createStudioEditorDraft(DOCUMENT), 'typing');

    expect(reconcileStudioEditorDraft(draft, DOCUMENT)).toBe(draft);
  });

  it('adopts the new base when the saved document contains the draft', () => {
    const edited = '<html lang="en"><body><h1>Edited</h1></body></html>';
    const draft = updateStudioEditorDraft(createStudioEditorDraft(DOCUMENT), edited);

    const reconciled = reconcileStudioEditorDraft(draft, { ...DOCUMENT, html: edited });

    expect(reconciled.html).toBe(edited);
    expect(reconciled.baseHtml).toBe(edited);
    expect(isStudioEditorDraftDirty(reconciled)).toBe(false);
  });

  it('replaces a stale draft when the document changed elsewhere', () => {
    const draft = updateStudioEditorDraft(createStudioEditorDraft(DOCUMENT), 'local work');
    const external = { ...DOCUMENT, html: '<html lang="en"><body>External</body></html>' };

    const reconciled = reconcileStudioEditorDraft(draft, external);

    expect(reconciled.html).toBe(external.html);
    expect(reconciled.baseHtml).toBe(external.html);
    expect(isStudioEditorDraftDirty(reconciled)).toBe(false);
  });

  it('starts a new draft for a new attempt or session', () => {
    const draft = updateStudioEditorDraft(createStudioEditorDraft(DOCUMENT), 'local work');

    const nextAttempt = { ...DOCUMENT, attemptId: 'attempt-2' };
    expect(reconcileStudioEditorDraft(draft, nextAttempt).html).toBe(DOCUMENT.html);

    const nextSession = { ...DOCUMENT, sessionId: 'session-2' };
    expect(reconcileStudioEditorDraft(draft, nextSession).sessionId).toBe('session-2');
  });
});
