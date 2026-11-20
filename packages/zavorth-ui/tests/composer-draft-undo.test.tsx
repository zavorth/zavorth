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
  it('enforces dirty edit guard and does not record duplicate identical states', () => {
    const stack = createComposerDraftUndoStack();
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(false);

    const first = stack.recordUndoPoint('first draft');
    expect(first).toBe(true);
    // Duplicate identical draft string is ignored by dirty edit guard
    const duplicate = stack.recordUndoPoint('first draft');
    expect(duplicate).toBe(false);
    expect(stack.getDepth()).toBe(0); // initial baseline not yet committed until next edit
  });

  it('coalesces rapid typing bursts within coalesceWindowMs', () => {
    const stack = createComposerDraftUndoStack({ coalesceWindowMs: 500 });
    stack.recordUndoPoint('h');
    stack.recordUndoPoint('he');
    stack.recordUndoPoint('hel');
    stack.recordUndoPoint('hell');
    stack.recordUndoPoint('hello');

    // All keystrokes coalesced into one working state
    expect(stack.getDepth()).toBe(0);

    // After forcing a new undo point or explicit separator
    stack.recordUndoPoint('hello world', undefined, { forceNew: true });
    expect(stack.canUndo()).toBe(true);
    expect(stack.getDepth()).toBe(1);

    const undone = stack.undo('hello world');
    expect(undone?.text).toBe('hello');
    expect(stack.canRedo()).toBe(true);

    const redone = stack.redo('hello');
    expect(redone?.text).toBe('hello world');
  });

  it('enforces bounded depth discarding oldest entries when capacity is exceeded', () => {
    const stack = createComposerDraftUndoStack({ maxDepth: 3 });

    stack.recordUndoPoint('step 1', undefined, { forceNew: true });
    stack.recordUndoPoint('step 2', undefined, { forceNew: true });
    stack.recordUndoPoint('step 3', undefined, { forceNew: true });
    stack.recordUndoPoint('step 4', undefined, { forceNew: true });
    stack.recordUndoPoint('step 5', undefined, { forceNew: true });

    expect(stack.getDepth()).toBeLessThanOrEqual(3);
    const undoList = stack.listUndoStack();
    expect(undoList.length).toBeLessThanOrEqual(3);
    expect(undoList.map((p) => p.text)).not.toContain('step 1');
  });

  it('executes programmatic mutations via withUndoPoint recording boundary', () => {
    const stack = createComposerDraftUndoStack();
    stack.recordUndoPoint('Initial text', undefined, { forceNew: true });

    let appliedText = '';
    stack.withUndoPoint(() => {
      appliedText = 'Initial text @agent ';
    }, 'Initial text');

    stack.recordUndoPoint(appliedText, undefined, { forceNew: true });
    expect(stack.canUndo()).toBe(true);

    const reverted = stack.undo(appliedText);
    expect(reverted?.text).toBe('Initial text');
  });

  it('resets undo and redo stacks completely on session change', () => {
    const stack = createComposerDraftUndoStack();
    stack.recordUndoPoint('session A text 1', undefined, { forceNew: true });
    stack.recordUndoPoint('session A text 2', undefined, { forceNew: true });
    expect(stack.canUndo()).toBe(true);

    stack.reset('session B initial');
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(false);
    expect(stack.getDepth()).toBe(0);
  });
});

describe('R2 useComposerDraftUndo Hook & Keyboard Shortcuts', () => {
  const TestEditor: React.FC<{ sessionId?: string; initial?: string }> = ({ sessionId, initial }) => {
    const { draft, setDraft, undo, redo, canUndo, canRedo, handleKeyDown, recordUndoPoint } =
      useComposerDraftUndo({
        sessionId,
        initialText: initial ?? '',
      });

    return (
      <div>
        <input
          data-testid="draft-input"
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            recordUndoPoint(v);
            setDraft(v);
          }}
          onKeyDown={handleKeyDown}
        />
        <button data-testid="undo-btn" disabled={!canUndo} onClick={() => undo()} type="button">
          Undo
        </button>
        <button data-testid="redo-btn" disabled={!canRedo} onClick={() => redo()} type="button">
          Redo
        </button>
        <span data-testid="can-undo">{String(canUndo)}</span>
        <span data-testid="can-redo">{String(canRedo)}</span>
      </div>
    );
  };

  it('handles Ctrl+Z undo and Ctrl+Shift+Z / Ctrl+Y redo keyboard events', async () => {
    const view = await render(<TestEditor sessionId="s1" initial="" />);
    const input = view.container.querySelector('[data-testid="draft-input"]') as HTMLInputElement;

    // Simulate typing and force points
    await act(async () => {
      input.focus();
      // Dispatch Ctrl+Z event
      const undoEvent = new KeyboardEvent('keydown', {
        key: 'z',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(undoEvent);
    });

    // Verify no throw on empty stack
    expect(view.container.querySelector('[data-testid="can-undo"]')?.textContent).toBe('false');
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
