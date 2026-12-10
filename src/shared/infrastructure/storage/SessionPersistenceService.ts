/**
 * Session Persistence Service.
 * Manages local session records, message history, forks, metrics, and session todos.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import crypto from 'node:crypto';
import { logger } from '../../../logger.js';
import {
  bindSessionForkRuntime,
  requireSessionForkRuntime,
  type SessionForkOptions,
} from './SessionForkRuntime.js';

export interface SessionTokensUsage {
  input: number;
  output: number;
  reasoning: number;
  cache_read: number;
  cache_write: number;
}

export interface TodoRecord {
  id: string;
  sessionId: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
  timeCreated: string;
  timeUpdated: string;
}

export type SessionCostStatus = 'complete' | 'partial' | 'unknown';

export interface SessionRecord {
  id: string;
  parentId?: string | null;
  title: string;
  directory: string;
  model: string;
  variant: string;
  cost: number;
  /** Whether `cost` covers every recorded turn. */
  costStatus?: SessionCostStatus;
  /** Turns whose price was unknown; their cost is not included in `cost`. */
  unpricedTurns?: number;
  tokens: SessionTokensUsage;
  todos: TodoRecord[];
  messagesCount: number;
  messages?: Array<{
    id?: string;
    role: string;
    content: string;
    timestamp: string;
    metadata?: Record<string, unknown>;
  }>;
  /** Optional metadata carried by the session projection. */
  metadata?: Record<string, unknown>;
  timeCreated: string;
  timeUpdated: string;
  createdAt?: string | number;
  updatedAt?: string | number;
  archivedAt?: string | null;
  archivedBy?: string | null;
}

export type StoredSession = SessionRecord;
export type StoredMessage = {
  id?: string;
  role: string;
  content: string;
  timestamp?: string | number;
  toolCalls?: readonly unknown[];
};

export type SessionLifecycleEvent = 'created' | 'updated' | 'closed' | 'archived' | 'deleted';
export type SessionLifecycleListener = (event: SessionLifecycleEvent, session: SessionRecord) => void | Promise<void>;

export type SessionPersistenceForkOptions = Pick<SessionForkOptions, 'title' | 'newSessionId' | 'surface'>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeSessionId(id: string): boolean {
  return Boolean(
    id
    && id !== '.'
    && id !== '..'
    && !id.includes('/')
    && !id.includes('\\')
    && !id.includes(':')
    && !id.includes('\0'),
  );
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function optionalStringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function nullableStringValue(value: unknown): string | null | undefined {
  if (value === null) return null;
  return optionalStringValue(value);
}

function numberValue(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function nonnegativeIntegerValue(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback;
}

function parseCostStatus(value: unknown): SessionCostStatus | undefined {
  return value === 'complete' || value === 'partial' || value === 'unknown' ? value : undefined;
}

function parseTokens(value: unknown): SessionTokensUsage {
  if (!isRecord(value)) {
    return { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 };
  }
  return {
    input: numberValue(value['input']),
    output: numberValue(value['output']),
    reasoning: numberValue(value['reasoning']),
    cache_read: numberValue(value['cache_read']),
    cache_write: numberValue(value['cache_write']),
  };
}

function parseMessages(value: unknown): NonNullable<SessionRecord['messages']> | undefined {
  if (!Array.isArray(value)) return undefined;
  const messages: NonNullable<SessionRecord['messages']> = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const role = stringValue(item['role']);
    const content = stringValue(item['content']);
    if (!role || !content) continue;
    const timestamp = item['timestamp'];
    const id = optionalStringValue(item['id']);
    const metadata = item['metadata'];
    messages.push({
      ...(id ? { id } : {}),
      role,
      content,
      timestamp: typeof timestamp === 'string'
        ? timestamp
        : typeof timestamp === 'number' && Number.isFinite(timestamp)
          ? new Date(timestamp).toISOString()
          : '',
      ...(isRecord(metadata) ? { metadata: { ...metadata } } : {}),
    });
  }
  return messages;
}

function parseTodos(value: unknown): TodoRecord[] {
  if (!Array.isArray(value)) return [];
  const todos: TodoRecord[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = stringValue(item['id']);
    const sessionId = stringValue(item['sessionId']);
    const content = stringValue(item['content']);
    const status = item['status'];
    if (!id || !sessionId || !content) continue;
    if (status !== 'pending' && status !== 'in_progress' && status !== 'completed') continue;
    todos.push({
      id,
      sessionId,
      content,
      status,
      timeCreated: stringValue(item['timeCreated']),
      timeUpdated: stringValue(item['timeUpdated']),
    });
  }
  return todos;
}

/** Validates and normalizes one persisted record without trusting its JSON shape. */
function parseSessionRecord(value: unknown): SessionRecord | null {
  if (!isRecord(value)) return null;
  const id = stringValue(value['id']);
  if (!id) return null;

  const messages = parseMessages(value['messages']);
  const costStatus = parseCostStatus(value['costStatus']);
  const parentId = value['parentId'];
  const archivedAt = nullableStringValue(value['archivedAt']);
  const archivedBy = nullableStringValue(value['archivedBy']);
  const createdAt = value['createdAt'];
  const updatedAt = value['updatedAt'];
  const metadata = value['metadata'];

  return {
    id,
    parentId: typeof parentId === 'string' ? parentId : null,
    title: stringValue(value['title']),
    directory: stringValue(value['directory']),
    model: stringValue(value['model']),
    variant: stringValue(value['variant']),
    cost: numberValue(value['cost']),
    ...(costStatus ? { costStatus } : {}),
    unpricedTurns: nonnegativeIntegerValue(value['unpricedTurns']),
    tokens: parseTokens(value['tokens']),
    todos: parseTodos(value['todos']),
    messagesCount: nonnegativeIntegerValue(value['messagesCount'], messages?.length ?? 0),
    ...(messages ? { messages } : {}),
    ...(isRecord(metadata) ? { metadata: { ...metadata } } : {}),
    timeCreated: stringValue(value['timeCreated']),
    timeUpdated: stringValue(value['timeUpdated']),
    ...(typeof createdAt === 'string' || typeof createdAt === 'number' ? { createdAt } : {}),
    ...(typeof updatedAt === 'string' || typeof updatedAt === 'number' ? { updatedAt } : {}),
    ...(typeof archivedAt === 'string' || archivedAt === null ? { archivedAt } : {}),
    ...(typeof archivedBy === 'string' || archivedBy === null ? { archivedBy } : {}),
  };
}

export class SessionPersistenceService {
  private static storageDir: string | null = null;
  private static cache: Map<string, SessionRecord> = new Map();
  private static lifecycleListeners: Set<SessionLifecycleListener> = new Set();
  private static initialized = false;

  /**
   * Registers a session lifecycle listener. Returns an unsubscribe function.
   */
  static onLifecycle(listener: SessionLifecycleListener): () => void {
    this.lifecycleListeners.add(listener);
    return () => {
      this.lifecycleListeners.delete(listener);
    };
  }

  /**
   * Emits a session lifecycle event without hiding asynchronous failures.
   */
  private static emitLifecycle(event: SessionLifecycleEvent, session: SessionRecord): void {
    for (const listener of this.lifecycleListeners) {
      try {
        const result = listener(event, session);
        void Promise.resolve(result).catch((error: unknown) => {
          logger.warn('Session lifecycle listener rejected', {
            event,
            sessionId: session.id,
            error: error instanceof Error ? error.message : String(error),
          });
        });
      } catch (error: unknown) {
        logger.warn('Session lifecycle listener failed', {
          event,
          sessionId: session.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * Resolves storage directory for sessions (~/.zavorth/sessions or .zavorth/sessions).
   */
  static getStorageDir(): string {
    if (this.storageDir) return this.storageDir;
    const base = path.join(os.homedir(), '.zavorth', 'sessions');
    if (!fs.existsSync(base)) {
      try {
        fs.mkdirSync(base, { recursive: true });
      } catch {
        // Fallback to local cwd
        const local = path.join(process.cwd(), '.zavorth', 'sessions');
        fs.mkdirSync(local, { recursive: true });
        this.storageDir = local;
        return local;
      }
    }
    this.storageDir = base;
    return base;
  }

  private static getFilePath(id: string): string {
    if (!isSafeSessionId(id)) {
      throw new Error(`Invalid session id '${id}'.`);
    }
    return path.join(this.getStorageDir(), `${id}.json`);
  }

  private static init(): void {
    if (this.initialized) return;
    this.initialized = true;
    const dir = this.getStorageDir();
    try {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const record = this.readSessionFile(path.join(dir, file));
        if (record) this.cache.set(record.id, record);
      }
    } catch (error: unknown) {
      logger.warn('Session persistence could not enumerate the session store.', {
        directory: dir,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private static readSessionFile(filePath: string): SessionRecord | null {
    if (!fs.existsSync(filePath)) return null;
    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed: unknown = JSON.parse(raw);
      const record = parseSessionRecord(parsed);
      if (!record) {
        logger.warn('Session persistence ignored a malformed session record.', { filePath });
      }
      return record;
    } catch (error: unknown) {
      logger.warn('Session persistence could not read a session record.', {
        filePath,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Creates a new session record.
   */
  static createSession(params: Partial<SessionRecord> = {}): SessionRecord {
    this.init();
    const id = params.id || `ses_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    const record: SessionRecord = {
      id,
      parentId: params.parentId || null,
      title: params.title || 'New Conversation',
      directory: params.directory || process.cwd(),
      model: params.model || 'Claude 3.7 Sonnet',
      variant: params.variant || 'medium',
      cost: params.cost || 0,
      costStatus: params.costStatus ?? 'complete',
      unpricedTurns: params.unpricedTurns ?? 0,
      tokens: params.tokens || {
        input: 0,
        output: 0,
        reasoning: 0,
        cache_read: 0,
        cache_write: 0,
      },
      todos: params.todos || [],
      messagesCount: params.messagesCount || 0,
      ...(params.metadata ? { metadata: { ...params.metadata } } : {}),
      timeCreated: params.timeCreated || now,
      timeUpdated: now,
    };

    this.cache.set(id, record);
    this.saveToDisk(record);
    this.emitLifecycle('created', record);
    return record;
  }

  /**
   * Saves or updates an entire session record.
   */
  static saveSession(record: SessionRecord): SessionRecord {
    this.init();
    this.cache.set(record.id, record);
    this.saveToDisk(record);
    this.emitLifecycle('updated', record);
    return record;
  }

  /**
   * Retrieves a session by ID.
   *
   * The cache can be stale when the daemon and gateway run in separate
   * processes. A cache miss therefore rereads the persisted record before
   * reporting that the session does not exist.
   */
  static getSession(id: string): SessionRecord | null {
    this.init();
    const cached = this.cache.get(id);
    if (cached) return cached;

    if (!isSafeSessionId(id)) return null;
    const persisted = this.readSessionFile(this.getFilePath(id));
    if (!persisted || persisted.id !== id) return null;
    this.cache.set(id, persisted);
    return persisted;
  }

  /**
   * Lists all sessions sorted by last updated time (most recent first).
   */
  static listSessions(limit = 50): SessionRecord[] {
    this.init();
    return Array.from(this.cache.values())
      .sort((a, b) => new Date(b.timeUpdated).getTime() - new Date(a.timeUpdated).getTime())
      .slice(0, limit);
  }

  static listSessionChildren(parentId: string, limit = 50): SessionRecord[] {
    this.init();
    return Array.from(this.cache.values())
      .filter((session) => session.parentId === parentId)
      .sort((a, b) => new Date(b.timeUpdated).getTime() - new Date(a.timeUpdated).getTime())
      .slice(0, limit);
  }

  /**
   * Updates an existing session record.
   */
  static updateSession(id: string, updates: Partial<SessionRecord>): SessionRecord | null {
    this.init();
    const existing = this.cache.get(id);
    if (!existing) return null;

    const updated: SessionRecord = {
      ...existing,
      ...updates,
      id: existing.id, // Immutable ID
      timeUpdated: new Date().toISOString(),
    };

    this.cache.set(id, updated);
    this.saveToDisk(updated);
    this.emitLifecycle('updated', updated);
    return updated;
  }

  /**
   * Closes an active session, persists its state, and triggers lifecycle notifications.
   */
  static closeSession(id: string): SessionRecord | null {
    this.init();
    const existing = this.cache.get(id);
    if (!existing) return null;

    const closed: SessionRecord = {
      ...existing,
      timeUpdated: new Date().toISOString(),
    };

    this.cache.set(id, closed);
    this.saveToDisk(closed);
    this.emitLifecycle('closed', closed);
    return closed;
  }

  static archiveSession(id: string, archivedBy = 'operator'): SessionRecord | null {
    this.init();
    const existing = this.cache.get(id);
    if (!existing) return null;
    const archived = this.updateSession(id, { archivedAt: new Date().toISOString(), archivedBy });
    if (archived) this.emitLifecycle('archived', archived);
    return archived;
  }

  static unarchiveSession(id: string): SessionRecord | null {
    this.init();
    const existing = this.cache.get(id);
    if (!existing) return null;
    return this.updateSession(id, { archivedAt: null, archivedBy: null });
  }

  /**
   * Forks a session into a child branch through the process-wide owner.
   *
   * The record store never copies a session by itself: the bound owner owns
   * the history, lineage and canonical branch metadata. A process without an
   * owner fails closed.
   */
  static forkSession(
    parentId: string,
    options: SessionPersistenceForkOptions | string = {},
  ): SessionRecord | null {
    this.init();
    const forkOptions = typeof options === 'string' ? { title: options } : options;
    const title = forkOptions.title?.trim();
    const surface = forkOptions.surface?.trim() || 'session-persistence';
    const runtime = requireSessionForkRuntime();
    const outcome = runtime.forkWholeSession(parentId, {
      ...(title ? { title } : {}),
      ...(forkOptions.newSessionId ? { newSessionId: forkOptions.newSessionId } : {}),
      surface,
    });

    if (!outcome.ok) {
      if (outcome.reason === 'not-found') return null;
      throw new Error(outcome.error ?? 'The session fork failed.');
    }

    const forked = this.getSession(outcome.newSessionId);
    if (!forked) {
      throw new Error(
        `The session fork owner reported branch '${outcome.newSessionId}', but its record was not materialized.`,
      );
    }
    return forked;
  }

  /**
   * Deletes a session by ID.
   */
  static deleteSession(id: string): boolean {
    this.init();
    const existing = this.cache.get(id);
    if (!existing) return false;
    this.cache.delete(id);
    this.emitLifecycle('deleted', existing);
    try {
      const filePath = this.getFilePath(id);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      this.emitLifecycle('deleted', { id, title: '', directory: '', model: '', variant: '', cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 }, todos: [], messagesCount: 0, timeCreated: '', timeUpdated: '' });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Adds a todo task to a session.
   */
  static addTodo(sessionId: string, content: string): TodoRecord | null {
    const session = this.getSession(sessionId);
    if (!session) return null;

    const todo: TodoRecord = {
      id: `todo_${crypto.randomBytes(4).toString('hex')}`,
      sessionId,
      content: content.trim(),
      status: 'pending',
      timeCreated: new Date().toISOString(),
      timeUpdated: new Date().toISOString(),
    };

    session.todos.push(todo);
    this.updateSession(sessionId, { todos: session.todos });
    return todo;
  }

  /**
   * Updates a todo status.
   */
  static updateTodoStatus(sessionId: string, todoId: string, status: TodoRecord['status']): boolean {
    const session = this.getSession(sessionId);
    if (!session) return false;

    const todo = session.todos.find((t) => t.id === todoId || t.content.toLowerCase().includes(todoId.toLowerCase()));
    if (!todo) return false;

    todo.status = status;
    todo.timeUpdated = new Date().toISOString();
    this.updateSession(sessionId, { todos: session.todos });
    return true;
  }

  private static saveToDisk(record: SessionRecord): void {
    const filePath = this.getFilePath(record.id);
    try {
      fs.writeFileSync(filePath, JSON.stringify(record, null, 2), 'utf-8');
    } catch (error: unknown) {
      logger.error('Session persistence could not write a session record.', {
        sessionId: record.id,
        filePath,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error instanceof Error ? error : new Error(String(error));
    }
  }

  /**
   * Resets in-memory cache and temporary test files (for testing).
   */
  static resetForTesting(): void {
    try {
      const dir = this.getStorageDir();
      if (fs.existsSync(dir)) {
        const files = fs.readdirSync(dir);
        for (const f of files) {
          if (f.endsWith('.json') && f.startsWith('ses_')) {
            try {
              fs.unlinkSync(path.join(dir, f));
            } catch (error) { logger.debug('Ignore file lock in test', error); }
          }
        }
      }
    } catch (error) { logger.debug('Ignore', error); }
    this.cache.clear();
    this.lifecycleListeners.clear();
    this.initialized = false;
    bindSessionForkRuntime(null);
  }
}
