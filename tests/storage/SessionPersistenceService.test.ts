import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { SessionPersistenceService } from '../../src/shared/infrastructure/storage/SessionPersistenceService.js';
import {
  bindSessionForkRuntime,
  SessionForkRuntimeUnavailableError,
  type SessionForkOptions,
  type SessionForkPort,
} from '../../src/shared/infrastructure/storage/SessionForkRuntime.js';
import { SessionPickerModal } from '../../src/presentation/cli/presentation/SessionPickerModal.js';
import { stripCliAnsi } from '../../src/presentation/cli/ZavorthCliVisualTheme.js';

function forkOwner(): SessionForkPort {
  return {
    forkFromTurn: jest.fn(() => ({
      ok: false,
      newSessionId: '',
      parentSessionId: '',
      retainedTurns: 0,
      title: '',
      forkedAt: '',
      surface: 'test',
      error: 'not used',
      reason: 'not-found' as const,
    })),
    forkWholeSession: jest.fn((sourceSessionId: string, options: SessionForkOptions = {}) => {
      const branch = SessionPersistenceService.createSession({
        id: 'ses_persistence_fork',
        parentId: sourceSessionId,
        title: options.title ?? 'Forked session',
        cost: 0,
        metadata: { surface: options.surface ?? 'test' },
      });
      return {
        ok: true,
        newSessionId: branch.id,
        parentSessionId: sourceSessionId,
        retainedTurns: 0,
        title: branch.title,
        forkedAt: branch.timeCreated,
        surface: options.surface ?? 'test',
      };
    }),
  };
}

describe('SessionPersistenceService & SessionPickerModal', () => {
  beforeEach(() => {
    SessionPersistenceService.resetForTesting();
  });

  it('should create and retrieve a session record', () => {
    const session = SessionPersistenceService.createSession({
      title: 'Auditoria de Testes',
      model: 'Claude 3.7 Sonnet',
      cost: 0.15,
    });

    expect(session.id).toBeDefined();
    expect(session.title).toBe('Auditoria de Testes');

    const fetched = SessionPersistenceService.getSession(session.id);
    expect(fetched).not.toBeNull();
    expect(fetched?.title).toBe('Auditoria de Testes');
    expect(fetched?.cost).toBe(0.15);
  });

  it('should list sessions sorted by update time', async () => {
    SessionPersistenceService.createSession({ title: 'Session 1' });
    await new Promise(r => setTimeout(r, 10));
    const s2 = SessionPersistenceService.createSession({ title: 'Session 2' });

    const list = SessionPersistenceService.listSessions();
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list[0].id).toBe(s2.id);
  });

  it('should update an existing session', () => {
    const session = SessionPersistenceService.createSession({ title: 'Original Title', cost: 0.05 });
    const updated = SessionPersistenceService.updateSession(session.id, {
      title: 'Updated Title',
      cost: 0.25,
    });

    expect(updated?.title).toBe('Updated Title');
    expect(updated?.cost).toBe(0.25);
  });

  it('delegates a fork to the bound owner and returns its materialized branch', () => {
    const owner = forkOwner();
    bindSessionForkRuntime(owner);
    const parent = SessionPersistenceService.createSession({
      title: 'Main Pipeline Architecture',
      cost: 1.5,
    });

    const forked = SessionPersistenceService.forkSession(parent.id, 'Alternative Refactor Branch');

    expect(owner.forkWholeSession).toHaveBeenCalledWith(parent.id, {
      title: 'Alternative Refactor Branch',
      surface: 'session-persistence',
    });
    expect(forked).not.toBeInstanceOf(Promise);
    expect(forked).not.toBeNull();
    expect(forked?.parentId).toBe(parent.id);
    expect(forked?.title).toBe('Alternative Refactor Branch');
  });

  it('fails closed when no fork owner is bound', () => {
    const parent = SessionPersistenceService.createSession({ title: 'Unowned session' });

    expect(() => SessionPersistenceService.forkSession(parent.id)).toThrow(
      SessionForkRuntimeUnavailableError,
    );
  });

  it('rereads a persisted branch when the process cache does not contain it', () => {
    SessionPersistenceService.listSessions();
    const sessionId = 'ses_persisted_cross_process';
    const filePath = path.join(SessionPersistenceService.getStorageDir(), `${sessionId}.json`);
    fs.writeFileSync(
      filePath,
      JSON.stringify({
        id: sessionId,
        parentId: 'ses_remote_parent',
        title: 'Persisted in another process',
        directory: '/workspace',
        model: 'test-model',
        variant: 'medium',
        cost: 0,
        costStatus: 'complete',
        unpricedTurns: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
        todos: [],
        messagesCount: 0,
        timeCreated: '2026-11-15T00:00:00.000Z',
        timeUpdated: '2026-11-15T00:00:00.000Z',
      }),
      'utf-8',
    );

    expect(SessionPersistenceService.getSession(sessionId)?.title).toBe('Persisted in another process');

    fs.rmSync(filePath, { force: true });
  });

  it('should manage session todos', () => {
    const session = SessionPersistenceService.createSession({ title: 'Task Session' });
    const todo = SessionPersistenceService.addTodo(session.id, 'Fix 149 failing tests');
    expect(todo).not.toBeNull();
    expect(todo?.content).toBe('Fix 149 failing tests');
    expect(todo?.status).toBe('pending');

    const updated = SessionPersistenceService.updateTodoStatus(session.id, todo!.id, 'completed');
    expect(updated).toBe(true);

    const reloaded = SessionPersistenceService.getSession(session.id);
    expect(reloaded?.todos[0].status).toBe('completed');
  });

  it('should filter sessions and render SessionPickerModal view', () => {
    SessionPersistenceService.createSession({ title: 'Full Code Review', model: 'GPT-4o' });
    const s2 = SessionPersistenceService.createSession({ title: 'Database Optimization', model: 'Claude 3.7' });

    const sessions = SessionPersistenceService.listSessions();
    const filtered = SessionPickerModal.filterSessions(sessions, 'Database');
    expect(filtered.length).toBe(1);
    expect(filtered[0].title).toBe('Database Optimization');

    const modalView = SessionPickerModal.renderModal({
      searchQuery: 'Database',
      selectedIndex: 0,
      currentSessionId: s2.id,
      sessions,
    });

    const clean = stripCliAnsi(modalView);
    expect(clean).toContain('Select session');
    expect(clean).toContain('Search Database');
    expect(clean).toContain('Database Optimization');
    expect(clean).toContain('Resume');
    expect(clean).toContain('Fork');
  });
});
