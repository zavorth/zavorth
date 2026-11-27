import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  $studioActiveTabId,
  $studioLastEditNotice,
  $studioOpenTabs,
  applyDirectEdit,
  createNewStudioFile,
  rollbackStudioTab,
  updateStudioContent,
  type StudioFileTab,
} from '../src/core/studio/StudioStore';

const draftTab: StudioFileTab = {
  id: 'draft-tab',
  path: 'draft.md',
  name: 'draft.md',
  language: 'markdown',
  content: '# Draft',
  originalContent: '# Draft',
  isDirty: false,
};

describe('Studio local-draft store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    $studioOpenTabs.set([draftTab]);
    $studioActiveTabId.set(draftTab.id);
    $studioLastEditNotice.set(null);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('keeps edits dirty in memory and resets the baseline only on explicit rollback', () => {
    updateStudioContent(draftTab.id, '# Changed draft');

    expect($studioOpenTabs.get()[0]).toMatchObject({
      content: '# Changed draft',
      originalContent: '# Draft',
      isDirty: true,
    });
    expect($studioLastEditNotice.get()).toBeNull();

    rollbackStudioTab(draftTab.id);

    expect($studioOpenTabs.get()[0]).toMatchObject({
      content: '# Draft',
      originalContent: '# Draft',
      isDirty: false,
    });
    expect($studioLastEditNotice.get()).toEqual({
      tone: 'success',
      key: 'toast.success.fileRolledBack',
    });
  });

  it('emits typed semantic notice descriptors instead of localized store strings', () => {
    applyDirectEdit(draftTab.id, 'Draft', 'Changed draft');

    expect($studioLastEditNotice.get()).toEqual({
      tone: 'info',
      key: 'studio.notice.directEdit',
      values: { text: 'Changed draft' },
    });

    createNewStudioFile('notes.md', 'markdown');

    expect($studioLastEditNotice.get()).toEqual({
      tone: 'info',
      key: 'studio.notice.fileCreated',
      values: { name: 'notes.md' },
    });
  });
});
