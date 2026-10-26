import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  KanbanSQLiteDispatcherService,
  KanbanChildIsolationError,
} from '../../../src/domain/workspace/KanbanSQLiteDispatcherService.js';

describe('KanbanSQLiteDispatcherService - Child Subagent Isolation', () => {
  let tempDir: string;
  let service: KanbanSQLiteDispatcherService;
  const boardId = 'board_isolation_test';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-kanban-test-'));
    service = new KanbanSQLiteDispatcherService({ storageDir: tempDir });
    service.createBoard(boardId, ['todo', 'in_progress', 'done']);
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // cleanup safety
    }
  });

  it('prohibits a child subagent from moving or completing a card owned by its parent supervisor', () => {
    // 1. Parent card created for supervisor
    service.addCard(boardId, 'Parent Architecture Epic', {
      assignee: 'supervisor',
      column: 'todo',
    });

    const board = service.getBoardFull(boardId);
    expect(board?.cards).toHaveLength(1);
    const parentCard = board!.cards[0];

    // 2. Child subagent attempts to move the parent card to 'done'
    const childContext = {
      callerSubagentId: 'subagent-worker-1',
      callerDepth: 1,
      parentSubagentId: 'supervisor',
    };

    expect(() => {
      service.moveCard(boardId, parentCard.id, 'done', 'Done by child', childContext);
    }).toThrow(KanbanChildIsolationError);

    // Verify card is still in 'todo'
    const cardAfter = service.getCard(parentCard.id);
    expect(cardAfter?.column_name).toBe('todo');
  });

  it('allows a child subagent to move and complete cards assigned to itself', () => {
    // 1. Card assigned directly to child subagent
    service.addCard(boardId, 'Child Unit Task', {
      assignee: 'subagent-worker-1',
      column: 'todo',
    });

    const board = service.getBoardFull(boardId);
    const childCard = board!.cards[0];

    const childContext = {
      callerSubagentId: 'subagent-worker-1',
      callerDepth: 1,
      parentSubagentId: 'supervisor',
    };

    const moveMsg = service.moveCard(boardId, childCard.id, 'done', 'Child finished own work', childContext);
    expect(moveMsg).toContain('moved from "todo" to "done"');

    const cardAfter = service.getCard(childCard.id);
    expect(cardAfter?.column_name).toBe('done');
  });

  it('allows supervisor (depth 0) to manage and resolve cards across the board', () => {
    service.addCard(boardId, 'Supervised Task', {
      assignee: 'subagent-worker-2',
      column: 'todo',
    });

    const board = service.getBoardFull(boardId);
    const card = board!.cards[0];

    const supervisorContext = {
      callerSubagentId: 'supervisor',
      callerDepth: 0,
      parentSubagentId: null,
    };

    const moveMsg = service.moveCard(boardId, card.id, 'done', 'Supervised closure', supervisorContext);
    expect(moveMsg).toContain('moved from "todo" to "done"');
  });
});
