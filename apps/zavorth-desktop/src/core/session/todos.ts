/**
 * Todo list model.
 *
 * The agent's plan arrives in several shapes over the gateway: a full list on
 * `todo.updated`, a merge patch while a turn is in flight, or a tool result
 * embedded in history. This module normalizes all of them into one small model
 * and answers the two questions the UI actually asks: how deep is each item,
 * and how many are done out of how many still count.
 */

export type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export interface TodoItem {
  readonly id: string;
  readonly content: string;
  readonly status: TodoStatus;
  /** Id of another item when this one is a subtask. */
  readonly parent?: string;
}

export interface TodoPatch {
  readonly id: string;
  readonly status: TodoStatus;
  readonly content?: string;
}

export interface TodoTreeEntry {
  readonly item: TodoItem;
  readonly depth: number;
}

export interface TodoCounts {
  readonly done: number;
  readonly total: number;
}

const STATUSES: readonly TodoStatus[] = ['pending', 'in_progress', 'completed', 'cancelled'];
const MAX_PARSE_DEPTH = 2;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isTodoStatus(value: unknown): value is TodoStatus {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value);
}

function parseArray(value: readonly unknown[]): TodoItem[] {
  const items: TodoItem[] = [];
  for (const entry of value) {
    const record = asRecord(entry);
    if (!record || !isTodoStatus(record.status)) continue;
    const id = String(record.id ?? '').trim();
    const content = String(record.content ?? record.text ?? record.title ?? '').trim();
    if (!id || !content) continue;
    const parent = String(record.parent ?? '').trim();
    items.push({
      id,
      content,
      status: record.status,
      ...(parent && parent !== id ? { parent } : {}),
    });
  }
  return items;
}

function parseAt(value: unknown, depth: number): TodoItem[] | null {
  if (depth > MAX_PARSE_DEPTH) return null;
  if (Array.isArray(value)) return parseArray(value);
  if (typeof value === 'string' && value.trim()) {
    try {
      return parseAt(JSON.parse(value), depth + 1);
    } catch {
      return null;
    }
  }
  const record = asRecord(value);
  if (record && Object.hasOwn(record, 'todos')) return parseAt(record.todos, depth + 1);
  return null;
}

export function parseTodos(value: unknown): TodoItem[] | null {
  return parseAt(value, 0);
}

function parsePatchArray(value: readonly unknown[]): TodoPatch[] {
  const patches: TodoPatch[] = [];
  for (const entry of value) {
    const record = asRecord(entry);
    if (!record || !isTodoStatus(record.status)) continue;
    const id = String(record.id ?? '').trim();
    if (!id) continue;
    const content = String(record.content ?? record.text ?? record.title ?? '').trim();
    patches.push({
      id,
      status: record.status,
      ...(content ? { content } : {}),
    });
  }
  return patches;
}

function parsePatchAt(value: unknown, depth: number): TodoPatch[] | null {
  if (depth > MAX_PARSE_DEPTH) return null;
  if (Array.isArray(value)) return parsePatchArray(value);
  if (typeof value === 'string' && value.trim()) {
    try {
      return parsePatchAt(JSON.parse(value), depth + 1);
    } catch {
      return null;
    }
  }
  const record = asRecord(value);
  if (record && Object.hasOwn(record, 'todos')) return parsePatchAt(record.todos, depth + 1);
  return null;
}

export function parseTodoPatch(value: unknown): TodoPatch[] | null {
  return parsePatchAt(value, 0);
}

export function todoArgsWantMerge(args: unknown): boolean {
  const record = asRecord(args);
  return record?.merge === true;
}

/** Apply a merge patch by id; unknown ids append (backend parity). */
export function mergeTodoItems(
  current: readonly TodoItem[],
  patch: readonly TodoPatch[],
): TodoItem[] {
  const next: TodoItem[] = current.map((item) => ({ ...item }));
  const indexById = new Map(next.map((item, index) => [item.id, index]));

  for (const entry of patch) {
    const index = indexById.get(entry.id);
    if (index === undefined) {
      next.push({
        id: entry.id,
        content: entry.content?.trim() || '(no description)',
        status: entry.status,
      });
      indexById.set(entry.id, next.length - 1);
      continue;
    }
    const existing = next[index]!;
    next[index] = {
      ...existing,
      ...(entry.content ? { content: entry.content } : {}),
      status: entry.status,
    };
  }

  return next;
}

/**
 * Depth-first order with parents before their children. Dangling and cyclic
 * parents degrade to depth 0 so no item is ever hidden.
 */
export function todoTree(todos: readonly TodoItem[]): readonly TodoTreeEntry[] {
  const ids = new Set(todos.map((item) => item.id));
  const children = new Map<string, TodoItem[]>();
  const roots: TodoItem[] = [];

  for (const item of todos) {
    if (item.parent && item.parent !== item.id && ids.has(item.parent)) {
      const list = children.get(item.parent) ?? [];
      list.push(item);
      children.set(item.parent, list);
    } else {
      roots.push(item);
    }
  }

  const ordered: TodoTreeEntry[] = [];
  const seen = new Set<string>();
  const walk = (item: TodoItem, depth: number): void => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    ordered.push({ item, depth });
    for (const child of children.get(item.id) ?? []) {
      walk(child, depth + 1);
    }
  };

  for (const root of roots) walk(root, 0);
  for (const item of todos) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      ordered.push({ item, depth: 0 });
    }
  }

  return ordered;
}

/** Cancelled items count toward neither side of the fraction. */
export function todoCounts(todos: readonly TodoItem[]): TodoCounts {
  let done = 0;
  let total = 0;
  for (const item of todos) {
    if (item.status === 'cancelled') continue;
    total += 1;
    if (item.status === 'completed') done += 1;
  }
  return { done, total };
}

/** Sidebar "X/Y" string, or null when there is nothing worth showing. */
export function formatTodoProgress(todos: readonly TodoItem[]): string | null {
  const { done, total } = todoCounts(todos);
  return total === 0 ? null : `${done}/${total}`;
}

export function todoListActive(todos: readonly TodoItem[]): boolean {
  return todos.some((item) => item.status === 'pending' || item.status === 'in_progress');
}

/**
 * Live tool event to the next list. A `todos`/`result` payload is the whole
 * store and replaces; a `merge: true` args payload patches by id so a
 * status-only start event never wipes the checklist.
 */
export function nextTodosFromEvent(
  current: readonly TodoItem[],
  payload: {
    readonly todos?: unknown;
    readonly result?: unknown;
    readonly args?: unknown;
    readonly arguments?: unknown;
  },
): TodoItem[] | null {
  const fromResult = parseTodos(payload.todos) ?? parseTodos(payload.result);
  if (fromResult) return fromResult;

  const args = payload.args ?? payload.arguments;
  if (todoArgsWantMerge(args)) {
    const patch = parseTodoPatch(args);
    return patch && patch.length > 0 ? mergeTodoItems(current, patch) : null;
  }

  return parseTodos(args);
}
