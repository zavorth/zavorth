// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { shouldTypeToFocus } from '../src/core/composer/composerFocusKeys.js';
import { sanitizeComposerInput, stripLeakedBracketedPasteWrappers } from '../src/presentation/zones/composer/composerPasteUtils.js';
import { getSessionDraft, resetSessionDraftStoreForTests, setSessionDraft } from '../src/core/composer/sessionDraftStore.js';
import { initializeInputModality, lastInputModality, resetInputModalityForTests } from '../src/core/input/InputModality.js';

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('shouldTypeToFocus', () => {
  const docLike = {
    activeElement: document.body,
    querySelector: () => null,
  };

  it('accepts a plain printable key with nothing editable focused', () => {
    expect(shouldTypeToFocus({ key: 'a', target: document.body }, docLike)).toBe(true);
    expect(shouldTypeToFocus({ key: ' ', target: document.body }, docLike)).toBe(true);
  });

  it('rejects modifiers, composition, long keys and editable targets', () => {
    expect(shouldTypeToFocus({ key: 'a', ctrlKey: true, target: document.body }, docLike)).toBe(false);
    expect(shouldTypeToFocus({ key: 'a', metaKey: true, target: document.body }, docLike)).toBe(false);
    expect(shouldTypeToFocus({ key: 'a', isComposing: true, target: document.body }, docLike)).toBe(false);
    expect(shouldTypeToFocus({ key: 'Enter', target: document.body }, docLike)).toBe(false);

    const input = document.createElement('input');
    document.body.appendChild(input);
    expect(shouldTypeToFocus({ key: 'a', target: input }, docLike)).toBe(false);
  });

  it('rejects while a modal dialog is present', () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.appendChild(dialog);
    const docWithDialog = {
      activeElement: document.body,
      querySelector: (selector: string) => document.querySelector(selector),
    };
    expect(shouldTypeToFocus({ key: 'a', target: document.body }, docWithDialog)).toBe(false);
  });
});

describe('sanitizeComposerInput', () => {
  it('strips raw and caret-notation bracketed-paste wrappers', () => {
    expect(stripLeakedBracketedPasteWrappers('\x1b[200~hello\x1b[201~')).toBe('hello');
    expect(stripLeakedBracketedPasteWrappers('^[[200~hello^[[201~')).toBe('hello');
  });

  it('strips boundary and degraded forms leaking into prose', () => {
    expect(sanitizeComposerInput('paste [200~mid text[201~ end')).toBe('paste mid text end');
    expect(sanitizeComposerInput('x 00~degraded01~ y')).toBe('x degraded y');
  });

  it('collapses repeated paste artifacts at the tail only', () => {
    expect(sanitizeComposerInput(`real text${'~[[e'.repeat(6)}`)).toBe('real text');
    expect(sanitizeComposerInput('a ~[[e b')).toBe('a ~[[e b');
    expect(sanitizeComposerInput('')).toBe('');
  });
});

describe('session drafts are durable (localStorage)', () => {
  it('persists across store resets via localStorage', () => {
    resetSessionDraftStoreForTests();
    setSessionDraft('sess-1', 'half-written thought');
    expect(getSessionDraft('sess-1')).toBe('half-written thought');
    const raw = window.localStorage.getItem('zavorth.composer.sessionDrafts.v1');
    expect(raw).toContain('half-written thought');
    resetSessionDraftStoreForTests();
    expect(getSessionDraft('sess-1')).toBe('');
  });
});

describe('input modality tracker', () => {
  it('records the last real input kind', () => {
    resetInputModalityForTests();
    initializeInputModality();
    expect(lastInputModality()).toBe('keyboard');

    document.dispatchEvent(new Event('pointerdown'));
    expect(lastInputModality()).toBe('pointer');

    document.dispatchEvent(new Event('keydown'));
    expect(lastInputModality()).toBe('keyboard');
  });
});
