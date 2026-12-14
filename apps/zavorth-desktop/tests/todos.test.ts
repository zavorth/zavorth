import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatTodoProgress,
  mergeTodoItems,
  nextTodosFromEvent,
  parseTodoPatch,
  parseTodos,
  todoCounts,
  todoListActive,
  todoTree,
  type TodoItem,
} from '../src/core/session/todos.js';
import {
  $todoProgressBySession,
  $todosBySession,
  clearActiveSessionTodos,
  clearAllSessionTodos,
  clearSessionTodos,
  setSessionTodos,
} from '../src/core/session/todosStore.js';

beforeEach(() => {
  clearAllSessionTodos();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  clearAllSessionTodos();
});

describe('todo parsing', () => {
  it('accepts the shapes the gateway sends', () => {
    const items = [
      { id: 'a', content: 'Plan', status: 'completed' },
      { id: 'b', content: 'Ship', status: 'in_progress' },
    ];
    expect(parseTodos(items)).toHaveLength(2);
    expect(parseTodos(JSON.stringify(items))).toHaveLength(2);
    expect(parseTodos({ todos: items })).toHaveLength(2);
  });

  it('falls back to text/title and skips malformed entries', () => {
    const parsed = parseTodos([
      { id: 'a', text: 'From text', status: 'pending' },
      { id: 'b', title: 'From title', status: 'completed' },
      { id: '', content: 'No id', status: 'pending' },
      { id: 'c', content: 'Bad status', status: 'unknown' },
    ]);
    expect(parsed?.map((item) => item.content)).toEqual(['From text', 'From title']);
  });

  it('keeps nested parents but rejects self-parenting', () => {
    const parsed = parseTodos([
      { id: 'root', content: 'Root', status: 'pending' },
      { id: 'child', content: 'Child', status: 'pending', parent: 'root' },
      { id: 'self', content: 'Self', status: 'pending', parent: 'self' },
    ]);
    expect(parsed?.find((item) => item.id === 'child')?.parent).toBe('root');
    expect(parsed?.find((item) => item.id === 'self')?.parent).toBeUndefined();
  });
});

describe('merge patches', () => {
  const base: readonly TodoItem[] = [
    { id: 'a', content: 'Plan', status: 'pending' },
    { id: 'b', content: 'Ship', status: 'in_progress' },
  ];

  it('updates by id without wiping content on a status-only patch', () => {
    const patch = parseTodoPatch([
      { id: 'a', status: 'completed' },
      { id: 'c', content: 'Verify', status: 'pending' },
    ]);
    const next = mergeTodoItems(base, patch ?? []);
    expect(next.find((item) => item.id === 'a')).toMatchObject({
      content: 'Plan',
      status: 'completed',
    });
    expect(next.find((item) => item.id === 'c')?.content).toBe('Verify');
  });

  it('replaces on a full list and merges on args.merge', () => {
    expect(nextTodosFromEvent(base, { todos: [base[0]!] })).toEqual([base[0]]);
    expect(
      nextTodosFromEvent(base, {
        args: { merge: true, todos: [{ id: 'b', status: 'completed' }] },
      }),
    ).toEqual([
      { id: 'a', content: 'Plan', status: 'pending' },
      { id: 'b', content: 'Ship', status: 'completed' },
    ]);
  });
});

describe('todo tree and counts', () => {
  it('orders parents before children with depth', () => {
    const entries = todoTree([
      { id: 'child', content: 'Child', status: 'pending', parent: 'root' },
      { id: 'root', content: 'Root', status: 'pending' },
      { id: 'orphan', content: 'Orphan', status: 'pending', parent: 'missing' },
    ]);
    expect(entries.map((entry) => [entry.item.id, entry.depth])).toEqual([
      ['root', 0],
      ['child', 1],
      ['orphan', 0],
    ]);
  });

  it('survives a parent cycle without dropping items', () => {
    const entries = todoTree([
      { id: 'a', content: 'A', status: 'pending', parent: 'b' },
      { id: 'b', content: 'B', status: 'pending', parent: 'a' },
    ]);
    expect(entries).toHaveLength(2);
  });

  it('excludes cancelled items from the fraction', () => {
    const todos: readonly TodoItem[] = [
      { id: 'a', content: 'A', status: 'completed' },
      { id: 'b', content: 'B', status: 'pending' },
      { id: 'c', content: 'C', status: 'cancelled' },
    ];
    expect(todoCounts(todos)).toEqual({ done: 1, total: 2 });
    expect(formatTodoProgress(todos)).toBe('1/2');
    expect(formatTodoProgress([todos[2]!])).toBeNull();
    expect(todoListActive(todos)).toBe(true);
  });
});

describe('todos store', () => {
  const active: readonly TodoItem[] = [
    { id: 'a', content: 'A', status: 'in_progress' },
    { id: 'b', content: 'B', status: 'pending' },
  ];

  it('projects a per-session X/Y badge', () => {
    setSessionTodos('s1', [
      { id: 'a', content: 'A', status: 'completed' },
      { id: 'b', content: 'B', status: 'pending' },
    ]);
    expect($todoProgressBySession.get()).toEqual({ s1: '1/2' });
  });

  it('rejects a stale revision and accepts the newer one', () => {
    expect(setSessionTodos('s1', active, 4)).toBe(true);
    expect(setSessionTodos('s1', [], 3)).toBe(false);
    expect($todosBySession.get()['s1']).toEqual(active);

    const finished: readonly TodoItem[] = [
      { id: 'a', content: 'A', status: 'completed' },
      { id: 'b', content: 'B', status: 'completed' },
    ];
    expect(setSessionTodos('s1', finished, 5)).toBe(true);
    expect($todosBySession.get()['s1']).toEqual(finished);
  });

  it('drops only an unfinished list at turn end', () => {
    setSessionTodos('s1', active);
    expect(clearActiveSessionTodos('s1')).toBe(true);
    expect($todosBySession.get()['s1']).toBeUndefined();

    setSessionTodos('s2', [
      { id: 'a', content: 'A', status: 'completed' },
      { id: 'b', content: 'B', status: 'completed' },
    ]);
    expect(clearActiveSessionTodos('s2')).toBe(false);
    expect($todosBySession.get()['s2']).toBeDefined();
  });

  it('lets a finished list linger briefly, then drops it', () => {
    vi.useFakeTimers();
    setSessionTodos('s1', [
      { id: 'a', content: 'A', status: 'completed' },
      { id: 'b', content: 'B', status: 'cancelled' },
    ]);
    expect($todosBySession.get()['s1']).toBeDefined();
    vi.advanceTimersByTime(4_000);
    expect($todosBySession.get()['s1']).toBeUndefined();
  });

  it('clears one session without touching its sibling', () => {
    setSessionTodos('s1', active);
    setSessionTodos('s2', active);
    clearSessionTodos('s1');
    expect(Object.keys($todosBySession.get())).toEqual(['s2']);
  });
});
