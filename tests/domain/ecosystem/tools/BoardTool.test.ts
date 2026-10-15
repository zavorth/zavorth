/**
 * BoardTool + SurfaceBoardBlock schema tests.
 *
 * Validates the canonical Zod schema (valid payloads, corrupted payloads)
 * and the BoardTool operations (create / update / view / error paths)
 * against an in-memory SurfaceWidgetStore.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { BoardTool } from '../../../../src/domain/ecosystem/tools/BoardTool.js';
import { SurfaceWidgetStore } from '../../../../src/domain/surface/widgets/SurfaceWidgetStore.js';
import { surfaceBoardBlockSchema } from '../../../../src/contracts/surface/SurfaceBoardSchema.js';

function tempDbPath(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'board-tool-')), 'widgets.db');
}

function createStore(): SurfaceWidgetStore {
  return new SurfaceWidgetStore({ dbPath: tempDbPath() });
}

const validBlock = {
  title: 'Método científico',
  columns: [
    {
      id: 'step-1',
      label: 'Observação',
      cards: [
        { id: 'card-1', title: 'Observar o fenômeno', description: 'Registrar dados brutos', status: 'todo', labels: ['fase-1'], order: 1 },
      ],
    },
    {
      id: 'step-2',
      label: 'Hipótese',
      cards: [
        { id: 'card-2', title: 'Formular hipótese testável', assignee: 'operator', order: 2 },
      ],
    },
  ],
  tone: 'neutral' as const,
};

describe('SurfaceBoardBlock schema', () => {
  it('accepts a valid board block', () => {
    const result = surfaceBoardBlockSchema.safeParse({ kind: 'board', ...validBlock });
    expect(result.success).toBe(true);
  });

  it('rejects a block without columns', () => {
    const result = surfaceBoardBlockSchema.safeParse({ kind: 'board', title: 'Empty' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.includes('columns'))).toBe(true);
    }
  });

  it('rejects a column with an empty label', () => {
    const result = surfaceBoardBlockSchema.safeParse({
      kind: 'board',
      title: 'Bad label',
      columns: [{ label: '', cards: [] }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a card without an id', () => {
    const result = surfaceBoardBlockSchema.safeParse({
      kind: 'board',
      title: 'Bad card',
      columns: [{ label: 'Col', cards: [{ title: 'No id' }] }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a corrupted payload (string instead of object)', () => {
    const result = surfaceBoardBlockSchema.safeParse('not-a-board');
    expect(result.success).toBe(false);
  });
});

describe('BoardTool', () => {
  let store: SurfaceWidgetStore;
  let tool: BoardTool;

  beforeEach(() => {
    store = createStore();
    tool = new BoardTool({ widgetStore: store, sessionId: 'test-session' });
  });

  it('creates a board and returns a signed receipt', async () => {
    const raw = await tool.execute({ action: 'create', block: validBlock });
    const parsed = JSON.parse(raw) as { success: boolean; action: string; receipt: { receiptId: string; signature: string }; board: { kind: string } };
    expect(parsed.success).toBe(true);
    expect(parsed.action).toBe('created');
    expect(parsed.receipt.receiptId).toBeTruthy();
    expect(parsed.receipt.signature).toBeTruthy();
    expect(parsed.board.kind).toBe('board');
  });

  it('rejects create with an invalid block', async () => {
    const raw = await tool.execute({ action: 'create', block: { columns: [] } });
    const parsed = JSON.parse(raw) as { error: string };
    expect(parsed.error).toContain('Invalid board block');
  });

  it('rejects create without a block', async () => {
    const raw = await tool.execute({ action: 'create' });
    const parsed = JSON.parse(raw) as { error: string };
    expect(parsed.error).toContain('Invalid board block');
  });

  it('updates an existing board', async () => {
    const created = JSON.parse(await tool.execute({ action: 'create', block: validBlock })) as {
      receipt: { widgetId: string };
    };
    const widgetId = created.receipt.widgetId;
    const updatedBlock = { ...validBlock, title: 'Método científico (revisado)' };
    const raw = await tool.execute({ action: 'update', widgetId, block: updatedBlock });
    const parsed = JSON.parse(raw) as { success: boolean; action: string; board: { title: string } };
    expect(parsed.success).toBe(true);
    expect(parsed.action).toBe('updated');
    expect(parsed.board.title).toBe('Método científico (revisado)');
  });

  it('rejects update without a widgetId', async () => {
    const raw = await tool.execute({ action: 'update', block: validBlock });
    const parsed = JSON.parse(raw) as { error: string };
    expect(parsed.error).toContain('widgetId is required');
  });

  it('rejects update of a nonexistent board', async () => {
    const raw = await tool.execute({ action: 'update', widgetId: 'ghost-board', block: validBlock });
    const parsed = JSON.parse(raw) as { error: string };
    expect(parsed.error).toContain('Board not found');
  });

  it('views a specific board', async () => {
    const created = JSON.parse(await tool.execute({ action: 'create', block: validBlock })) as {
      receipt: { widgetId: string };
    };
    const raw = await tool.execute({ action: 'view', widgetId: created.receipt.widgetId });
    const parsed = JSON.parse(raw) as { success: boolean; board: { widgetId: string } };
    expect(parsed.success).toBe(true);
    expect(parsed.board.widgetId).toBe(created.receipt.widgetId);
  });

  it('lists all boards when no widgetId is given', async () => {
    await tool.execute({ action: 'create', block: validBlock });
    const raw = await tool.execute({ action: 'view' });
    const parsed = JSON.parse(raw) as { success: boolean; count: number };
    expect(parsed.success).toBe(true);
    expect(parsed.count).toBeGreaterThanOrEqual(1);
  });

  it('rejects an unknown action', async () => {
    const raw = await tool.execute({ action: 'explode' });
    const parsed = JSON.parse(raw) as { error: string };
    expect(parsed.error).toContain('Unknown action');
  });
});
