// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  createComposerDraftUndoStack,
  DEFAULT_MAX_DRAFT_UNDO_DEPTH,
  DEFAULT_TYPING_COALESCE_MS,
  orderStatusStackGroups,
  type StatusStackGroup,
} from '@zavorth/core';
import { StatusStack, useComposerDraftUndo } from '../src/features/chat';
import { click, render } from './harness';

describe('R2 Composer Draft Undo/Redo Stack & Legacy Semantics', () => {
  it('records pre-edit baseline and enforces dirty edit guard', () => {
    const stack = createComposerDraftUndoStack();
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(false);

    const first = stack.recordUndoPoint('first draft', { start: 11, end: 11 });
    expect(first).toBe(true);
    expect(stack.getDepth()).toBe(1);

    // Duplicate identical pre-edit baseline is ignored by dirty edit guard
    const duplicate = stack.recordUndoPoint('first draft', { start: 11, end: 11 });
    expect(duplicate).toBe(false);
    expect(stack.getDepth()).toBe(1);
  });

  it('coalesces typing burst h->he->hel->hell->hello without losing pre-burst baseline', () => {
    const stack = createComposerDraftUndoStack({ coalesceWindowMs: 500 });
    // Each call records the PRE-edit state before the next character is inserted
    expect(stack.recordUndoPoint('', { start: 0, end: 0 })).toBe(true);
    expect(stack.recordUndoPoint('h', { start: 1, end: 1 })).toBe(false);
    expect(stack.recordUndoPoint('he', { start: 2, end: 2 })).toBe(false);
    expect(stack.recordUndoPoint('hel', { start: 3, end: 3 })).toBe(false);
    expect(stack.recordUndoPoint('hell', { start: 4, end: 4 })).toBe(false);

    // Baseline '' is preserved on top of undoStack
    expect(stack.canUndo()).toBe(true);
    expect(stack.getDepth()).toBe(1);

    const undone = stack.undo('hello', { start: 5, end: 5 });
    expect(undone?.text).toBe('');
    expect(undone?.selectionStart).toBe(0);
    expect(undone?.selectionEnd).toBe(0);
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(true);

    const redone = stack.redo('', { start: 0, end: 0 });
    expect(redone?.text).toBe('hello');
    expect(redone?.selectionStart).toBe(5);
    expect(redone?.selectionEnd).toBe(5);
  });

  it('restores caret, selection replacement, and deletion boundaries', () => {
    const stack = createComposerDraftUndoStack();
    // Pre-edit: "hello world" with "world" selected (6..11)
    stack.recordUndoPoint('hello world', { start: 6, end: 11 }, { forceNew: true });
    // After replacing selection with "zavorth", user deletes "zavorth" back to "hello "
    stack.recordUndoPoint('hello zavorth', { start: 13, end: 13 }, { forceNew: true });

    const firstUndo = stack.undo('hello ', { start: 6, end: 6 });
    expect(firstUndo?.text).toBe('hello zavorth');
    expect(firstUndo?.selectionStart).toBe(13);

    const secondUndo = stack.undo('hello zavorth', { start: 13, end: 13 });
    expect(secondUndo?.text).toBe('hello world');
    expect(secondUndo?.selectionStart).toBe(6);
    expect(secondUndo?.selectionEnd).toBe(11);
  });

  it('enforces bounded depth discarding oldest entries when capacity is exceeded', () => {
    const stack = createComposerDraftUndoStack({ maxDepth: 3 });

    stack.recordUndoPoint('step 1', undefined, { forceNew: true });
    stack.recordUndoPoint('step 2', undefined, { forceNew: true });
    stack.recordUndoPoint('step 3', undefined, { forceNew: true });
    stack.recordUndoPoint('step 4', undefined, { forceNew: true });
    stack.recordUndoPoint('step 5', undefined, { forceNew: true });

    expect(stack.getDepth()).toBe(3);
    const undoList = stack.listUndoStack();
    expect(undoList.map((p) => p.text)).toEqual(['step 3', 'step 4', 'step 5']);
  });

  it('executes programmatic attachment mutations via withUndoPoint recording pre-action baseline', () => {
    const stack = createComposerDraftUndoStack();

    let appliedText = 'Initial text';
    stack.withUndoPoint(() => {
      appliedText = 'Initial text @agent ';
    }, 'Initial text', { start: 12, end: 12 });

    expect(stack.canUndo()).toBe(true);

    const reverted = stack.undo(appliedText, { start: 20, end: 20 });
    expect(reverted?.text).toBe('Initial text');
    expect(reverted?.selectionStart).toBe(12);
    expect(reverted?.selectionEnd).toBe(12);
  });

  it('resets undo and redo stacks completely on session change without leaking history', () => {
    const stack = createComposerDraftUndoStack();
    stack.recordUndoPoint('session A text 1', undefined, { forceNew: true });
    stack.recordUndoPoint('session A text 2', undefined, { forceNew: true });
    expect(stack.canUndo()).toBe(true);

    stack.reset('session B initial');
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(false);
    expect(stack.getDepth()).toBe(0);
    expect(stack.undo('session B initial')).toBeNull();
  });
});

describe('R2 useComposerDraftUndo Hook, Keyboard Shortcuts & IME Composition', () => {
  const TestEditor: React.FC<{ sessionId?: string; initial?: string }> = ({ sessionId, initial }) => {
    const { draft, setDraft, withUndoPoint, canUndo, canRedo, handleKeyDown, recordUndoPoint } =
      useComposerDraftUndo({
        sessionId,
        initialText: initial ?? '',
      });
    const composingRef = React.useRef(false);

    return (
      <div>
        <input
          data-testid="draft-input"
          value={draft}
          onCompositionStart={(e) => {
            composingRef.current = true;
            recordUndoPoint(
              draft,
              { start: e.currentTarget.selectionStart ?? draft.length, end: e.currentTarget.selectionEnd ?? draft.length },
              { forceNew: true },
            );
          }}
          onCompositionEnd={(e) => {
            composingRef.current = false;
            setDraft(e.currentTarget.value);
          }}
          onChange={(e) => {
            const v = e.target.value;
            if (!composingRef.current) {
              const isBurst = v.length === draft.length + 1;
              recordUndoPoint(draft, { start: draft.length, end: draft.length }, { forceNew: !isBurst });
            }
            setDraft(v);
          }}
          onKeyDown={handleKeyDown}
        />
        <button
          data-testid="attach-btn"
          type="button"
          onClick={() => withUndoPoint(() => setDraft((prev) => `${prev}@file.ts `))}
        >
          Attach
        </button>
        <span data-testid="can-undo">{String(canUndo)}</span>
        <span data-testid="can-redo">{String(canRedo)}</span>
      </div>
    );
  };

  it('reproduces h->he->hel->hell->hello, undoes to baseline via Ctrl+Z, and redoes via Ctrl+Shift+Z and Ctrl+Y', async () => {
    const view = await render(<TestEditor sessionId="s1" initial="" />);
    const input = view.container.querySelector('[data-testid="draft-input"]') as HTMLInputElement;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

    for (const next of ['h', 'he', 'hel', 'hell', 'hello']) {
      await act(async () => {
        setInputValue.call(input, next);
        input.setSelectionRange(next.length, next.length);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    expect(input.value).toBe('hello');
    expect(view.container.querySelector('[data-testid="can-undo"]')?.textContent).toBe('true');

    // Ctrl+Z restores empty baseline
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(input.value).toBe('');
    expect(view.container.querySelector('[data-testid="can-redo"]')?.textContent).toBe('true');

    // Ctrl+Shift+Z restores 'hello'
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect(input.value).toBe('hello');

    // Attach via withUndoPoint -> undo -> redo via Ctrl+Y
    await click(view.container.querySelector('[data-testid="attach-btn"]') as HTMLButtonElement);
    expect(input.value).toBe('hello@file.ts ');

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(input.value).toBe('hello');

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(input.value).toBe('hello@file.ts ');

    view.unmount();
  });

  it('handles IME composition as a single undoable step and isolates session switches', async () => {
    const SessionSwitcher: React.FC = () => {
      const [sid, setSid] = React.useState('s1');
      return (
        <div>
          <TestEditor sessionId={sid} initial="" />
          <button data-testid="switch-session" type="button" onClick={() => setSid('s2')}>
            Switch
          </button>
        </div>
      );
    };

    const view = await render(<SessionSwitcher />);
    const input = view.container.querySelector('[data-testid="draft-input"]') as HTMLInputElement;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

    await act(async () => {
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      setInputValue.call(input, 'に');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      setInputValue.call(input, '日本');
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本' }));
    });
    expect(input.value).toBe('日本');

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(input.value).toBe('');

    // Type something in s1, then switch to s2 and confirm no leakage
    await act(async () => {
      setInputValue.call(input, 's');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(view.container.querySelector('[data-testid="can-undo"]')?.textContent).toBe('true');

    await click(view.container.querySelector('[data-testid="switch-session"]') as HTMLButtonElement);
    expect(view.container.querySelector('[data-testid="can-undo"]')?.textContent).toBe('false');
    expect(view.container.querySelector('[data-testid="can-redo"]')?.textContent).toBe('false');
    view.unmount();
  });
});

describe('R1 Status Stack Empty Group Suppression', () => {
  it('never renders groups with zero items or empty arrays', async () => {
    const groupsWithEmpty: readonly StatusStackGroup[] = [
      {
        kind: 'todos',
        title: 'Empty Tasks Group',
        items: [],
      },
      {
        kind: 'queue',
        title: 'Empty Queue',
        items: [],
      },
      {
        kind: 'error',
        title: 'Real Error',
        items: [{ id: 'err-1', label: 'Network timeout' }],
      },
    ];

    const ordered = orderStatusStackGroups(groupsWithEmpty);
    expect(ordered).toHaveLength(1);
    expect(ordered[0]?.kind).toBe('error');

    const view = await render(<StatusStack groups={groupsWithEmpty} />);
    expect(view.container.querySelector('[data-testid="status-stack-group-todos"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="status-stack-group-queue"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="status-stack-group-error"]')).not.toBeNull();
    view.unmount();
  });

  it('renders nothing (null) when all groups are empty', async () => {
    const emptyGroups: readonly StatusStackGroup[] = [
      { kind: 'todos', title: 'Todos', items: [] },
      { kind: 'files', title: 'Files', items: [] },
    ];
    const view = await render(<StatusStack groups={emptyGroups} />);
    expect(view.container.querySelector('[data-testid="composer-status-stack"]')).toBeNull();
    view.unmount();
  });
});
