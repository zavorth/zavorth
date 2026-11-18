// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  computeNestingIndentRem,
  createFindInPageController,
  createMarginaliaEngine,
  createTurnUndoHistory,
  defaultCollapsedForKind,
  formatFindMatchLabel,
  normalizeLifecycleSnapshot,
  orderStatusStackGroups,
  parseReferenceToken,
  resolveReferences,
  type FindInPagePort,
  type ReferenceResolverPort,
  type StatusStackGroup,
} from '@zavorth/core';
import {
  CheckpointBadge,
  ContextCompactionNotice,
  StatusStack,
} from '../src/features/chat';
import { click, render } from './harness';

function byTestId(container: HTMLElement, id: string): HTMLElement {
  const el = container.querySelector(`[data-testid="${id}"]`);
  if (!el) throw new Error(`Element with data-testid="${id}" not found`);
  return el as HTMLElement;
}

describe('F1-C Native Find-in-Page Controller', () => {
  it('delegates start, next, previous, and stop through injected FindInPagePort', async () => {
    const port: FindInPagePort = {
      start: vi.fn().mockResolvedValue(1),
      next: vi.fn().mockResolvedValue(2),
      previous: vi.fn().mockResolvedValue(3),
      stop: vi.fn(),
    };
    const controller = createFindInPageController(port);

    await controller.setQuery('zavorth');
    expect(port.start).toHaveBeenCalledWith('zavorth');
    expect(controller.getQuery()).toBe('zavorth');

    await controller.next();
    expect(port.next).toHaveBeenCalledWith('zavorth');

    await controller.previous();
    expect(port.previous).toHaveBeenCalledWith('zavorth');

    await controller.setQuery('   ');
    expect(port.stop).toHaveBeenCalledWith('clearSelection');

    await controller.close();
    expect(port.stop).toHaveBeenCalledTimes(2);
    expect(formatFindMatchLabel(2, 7)).toBe('2/7');
  });
});

describe('F1-D Chat Polish (§7.1 Status Stack + Lifecycle + Undo + References)', () => {
  const sampleGroups: readonly StatusStackGroup[] = [
    {
      kind: 'files',
      title: 'Files & Previews',
      items: [{ id: 'f1', label: 'preview.png', href: '#preview' }],
    },
    {
      kind: 'queue',
      title: 'Queue',
      items: [{ id: 'q1', label: 'Queued prompt' }],
    },
    {
      kind: 'todos',
      title: 'Tasks',
      items: [
        { id: 't1', label: 'Top-level task', depth: 0 },
        { id: 't2', label: 'Nested subtask', depth: 2 },
      ],
    },
    {
      kind: 'subagents',
      title: 'Subagents',
      items: [{ id: 's1', label: 'Researcher' }],
    },
    {
      kind: 'error',
      title: 'Gateway Error',
      items: [{ id: 'e1', label: 'Connection dropped' }],
    },
  ];

  it('enforces all 5 §7.1 status stack rules', async () => {
    // Rule 1: All groups start collapsed except todos
    expect(defaultCollapsedForKind('todos')).toBe(false);
    expect(defaultCollapsedForKind('error')).toBe(true);
    expect(defaultCollapsedForKind('subagents')).toBe(true);
    expect(defaultCollapsedForKind('queue')).toBe(true);
    expect(defaultCollapsedForKind('files')).toBe(true);

    // Rules 2 & 3: Error sits at the top, files sit at the bottom below queue
    const ordered = orderStatusStackGroups(sampleGroups);
    expect(ordered.map((g) => g.kind)).toEqual(['error', 'todos', 'subagents', 'queue', 'files']);

    // Rule 5: Nesting step is 0.25rem
    expect(computeNestingIndentRem(0)).toBe(0);
    expect(computeNestingIndentRem(1)).toBe(0.25);
    expect(computeNestingIndentRem(2)).toBe(0.5);

    const view = await render(<StatusStack groups={sampleGroups} />);

    // Rendered DOM checks for Rules 1, 2, 3, 4, 5
    const stack = byTestId(view.container, 'composer-status-stack');
    expect(stack.style.overscrollBehaviorY).toBe('contain');

    const todosGroup = byTestId(view.container, 'status-stack-group-todos');
    expect(todosGroup.getAttribute('data-collapsed')).toBe('false');
    expect(byTestId(view.container, 'status-stack-group-error').getAttribute('data-collapsed')).toBe('true');
    expect(byTestId(view.container, 'status-stack-group-files').getAttribute('data-collapsed')).toBe('true');

    const todosList = byTestId(view.container, 'status-stack-list-todos');
    expect(todosList.style.overscrollBehaviorY).toBe('auto');

    const nestedItem = byTestId(view.container, 'status-stack-item-t2');
    expect(nestedItem.style.paddingLeft).toBe('0.5rem');

    const errorGroup = byTestId(view.container, 'status-stack-group-error');
    expect(errorGroup.className).toContain('mt-0');
    expect(stack.firstElementChild).toBe(errorGroup);
    expect(stack.lastElementChild).toBe(byTestId(view.container, 'status-stack-group-files'));
  });

  it('renders CheckpointBadge and ContextCompactionNotice from gateway lifecycle state', async () => {
    const normalized = normalizeLifecycleSnapshot({
      checkpoints: [{ id: 'cp-1', turnIndex: 3, createdAt: 1000 }],
      compaction: { active: true, tokensSummarized: 12400 },
    });

    const onRestore = vi.fn();
    const view = await render(
      <>
        <ContextCompactionNotice state={normalized.compaction} />
        <CheckpointBadge checkpoint={normalized.checkpoints[0]!} onRestore={onRestore} />
      </>,
    );

    expect(byTestId(view.container, 'context-compaction-notice').textContent).toContain('12400');
    await act(async () => {
      click(byTestId(view.container, 'checkpoint-restore-cp-1'));
    });
    expect(onRestore).toHaveBeenCalledWith('cp-1');
  });

  it('supports reversible per-turn undo and redo history', () => {
    const history = createTurnUndoHistory();
    expect(history.canUndo()).toBe(false);

    history.push({ turnId: 't1', prompt: 'first', messageIds: ['m1'], timestamp: 1 });
    history.push({ turnId: 't2', prompt: 'second', messageIds: ['m1', 'm2'], timestamp: 2 });
    expect(history.canUndo()).toBe(true);

    const undone = history.undo();
    expect(undone?.prompt).toBe('second');
    expect(history.canRedo()).toBe(true);

    const redone = history.redo();
    expect(redone?.prompt).toBe('second');
    expect(history.canRedo()).toBe(false);
  });

  it('parses @file, #path, /cmd, :url references and reports honest notFound when empty', async () => {
    expect(parseReferenceToken('check @Statusbar', 16)?.trigger).toBe('@');
    expect(parseReferenceToken('in #apps/zavorth', 16)?.trigger).toBe('#');
    expect(parseReferenceToken('/view', 5)?.trigger).toBe('/');
    expect(parseReferenceToken('open :http', 10)?.trigger).toBe(':');

    const port: ReferenceResolverPort = {
      searchFiles: vi.fn().mockResolvedValue([
        { kind: 'file', id: 'Statusbar.tsx', label: 'Statusbar.tsx', insertText: '@Statusbar.tsx ' },
      ]),
      searchPaths: vi.fn().mockResolvedValue([]),
      listCommands: vi.fn().mockResolvedValue([]),
      searchUrls: vi.fn().mockResolvedValue([]),
    };

    const found = await resolveReferences(port, '@', 'Statusbar');
    expect(found.notFound).toBe(false);
    expect(found.items).toHaveLength(1);

    const missing = await resolveReferences(port, '#', 'nonexistent');
    expect(missing.notFound).toBe(true);
    expect(missing.items).toHaveLength(0);
  });
});

describe('F1-E Marginalia Domain Engine', () => {
  it('creates, resolves, reopens, filters, and removes annotations', () => {
    const engine = createMarginaliaEngine();
    const note = engine.add({
      targetKind: 'diff',
      targetId: 'Statusbar.tsx',
      line: 42,
      author: 'operator',
      body: 'Verify gateway handshake version',
    });

    expect(engine.summary()).toEqual({ total: 1, open: 1, resolved: 0 });
    expect(engine.resolve(note.id)).toBe(true);
    expect(engine.summary()).toEqual({ total: 1, open: 0, resolved: 1 });
    expect(engine.reopen(note.id)).toBe(true);
    expect(engine.list({ targetKind: 'diff', includeResolved: false })).toHaveLength(1);
    expect(engine.remove(note.id)).toBe(true);
    expect(engine.summary()).toEqual({ total: 0, open: 0, resolved: 0 });
  });
});
