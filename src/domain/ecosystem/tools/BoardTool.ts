/**
 * BoardTool — agentic board operations over the unified SurfaceBoardBlock.
 *
 * Exposes board_create, board_update and board_view so the LLM can create,
 * mutate and read structured kanban boards as a response format. Boards are
 * validated through the canonical Zod schema, persisted via the
 * SurfaceWidgetStore, and returned as signed receipts alongside the
 * assembled board block. Language-agnostic: all text is opaque data chosen
 * by the calling agent in the conversation's language.
 */

import { z } from 'zod';

import { BaseTool } from './BaseTool.js';
import { surfaceBoardBlockSchema, type ValidatedSurfaceBoardBlock } from '../../../contracts/surface/SurfaceBoardSchema.js';
import type { SurfaceWidgetStore, PinWidgetInput } from '../../surface/widgets/SurfaceWidgetStore.js';

type ToolExecuteFn = BaseTool['execute'];

const boardBlockInputSchema = z.object({
  title: z.string().min(1),
  columns: z.array(z.object({
    id: z.string().optional(),
    label: z.string().min(1),
    cards: z.array(z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      description: z.string().nullable().optional(),
      status: z.string().nullable().optional(),
      labels: z.array(z.string()).optional(),
      assignee: z.string().nullable().optional(),
      order: z.number().optional(),
    })),
  })).min(1),
  tone: z.enum(['neutral', 'info', 'success', 'warning', 'danger']).optional(),
});

export interface BoardToolDeps {
  readonly widgetStore: SurfaceWidgetStore;
  readonly sessionId: string;
}

export class BoardTool extends BaseTool {
  public readonly name = 'board';
  public readonly description =
    'Creates, updates, or views structured kanban boards. Use this tool when the answer is a process, a sequence of steps, a plan, a workflow, or any structure best represented as columns with cards — instead of plain text.';

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: {
        type: 'string',
        enum: ['create', 'update', 'view'],
        description: "Board operation: 'create' (build a new board), 'update' (mutate an existing board), 'view' (read a board).",
      },
      widgetId: {
        type: 'string',
        description: 'Board widget ID (required for update and view).',
      },
      block: {
        type: 'object',
        description: 'BoardBlock payload: { title, columns: [{ label, cards: [{ id, title, description?, status?, labels?, assignee?, order? }] }], tone? }.',
      },
      sessionId: {
        type: 'string',
        description: 'Session that owns the board. Defaults to the current session.',
      },
      surfaceTarget: {
        type: 'string',
        description: "Target surface for pinned boards: 'all', 'web', 'desktop', 'cli', 'channel'. Defaults to 'all'.",
      },
    },
    required: ['action'],
  };

  private readonly deps: BoardToolDeps;

  constructor(deps: BoardToolDeps) {
    super();
    this.deps = deps;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim().toLowerCase();
    const sessionId = String(args.sessionId || this.deps.sessionId || 'default-session').trim();

    switch (action) {
      case 'create':
        return this.createBoard(args, sessionId);
      case 'update':
        return this.updateBoard(args, sessionId);
      case 'view':
        return this.viewBoard(args, sessionId);
      default:
        return JSON.stringify({ error: `Unknown action '${String(args.action)}'. Supported: 'create', 'update', 'view'.` });
    }
  }

  private async createBoard(args: Record<string, unknown>, sessionId: string): Promise<string> {
    const parsed = this.parseBlock(args.block);
    if (!parsed.success) {
      return JSON.stringify({ error: 'Invalid board block.', details: (parsed as { success: false; error: unknown }).error });
    }
    const block = this.buildBlock(parsed.data, String(args.widgetId || ''));
    const input: PinWidgetInput = {
      sessionId,
      widgetId: typeof args.widgetId === 'string' && args.widgetId.trim() ? args.widgetId : undefined,
      block,
      position: typeof args.position === 'number' ? args.position : 0,
      surfaceTarget: typeof args.surfaceTarget === 'string' ? args.surfaceTarget : 'all',
    };
    const receipt = await this.deps.widgetStore.pinWidget(input);
    return JSON.stringify({ success: true, action: 'created', receipt, board: block });
  }

  private async updateBoard(args: Record<string, unknown>, sessionId: string): Promise<string> {
    const widgetId = String(args.widgetId || '').trim();
    if (!widgetId) {
      return JSON.stringify({ error: 'widgetId is required for update.' });
    }
    const parsed = this.parseBlock(args.block);
    if (!parsed.success) {
      return JSON.stringify({ error: 'Invalid board block.', details: (parsed as { success: false; error: unknown }).error });
    }
    const block = this.buildBlock(parsed.data, widgetId);
    const receipt = await this.deps.widgetStore.updateWidget(widgetId, block);
    if (!receipt) {
      return JSON.stringify({ error: `Board not found: ${widgetId}` });
    }
    return JSON.stringify({ success: true, action: 'updated', receipt, board: block });
  }

  private async viewBoard(args: Record<string, unknown>, sessionId: string): Promise<string> {
    const widgetId = String(args.widgetId || '').trim();
    const surfaceTarget = typeof args.surfaceTarget === 'string' ? args.surfaceTarget : undefined;
    const widgets = await this.deps.widgetStore.listPinnedWidgets(sessionId, surfaceTarget);
    if (widgetId) {
      const found = widgets.find((widget) => widget.widgetId === widgetId);
      if (!found) {
        return JSON.stringify({ error: `Board not found: ${widgetId}` });
      }
      return JSON.stringify({ success: true, board: found });
    }
    return JSON.stringify({ success: true, sessionId, count: widgets.length, boards: widgets });
  }

  private parseBlock(raw: unknown): { success: true; data: ValidatedSurfaceBoardBlock } | { success: false; error: string } {
    if (!raw || typeof raw !== 'object') {
      return { success: false, error: 'A block object is required.' };
    }
    const blockCandidate = { kind: 'board' as const, ...(raw as Record<string, unknown>) };
    const result = surfaceBoardBlockSchema.safeParse(blockCandidate);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`).join('; ');
      return { success: false, error: issues };
    }
    return { success: true, data: result.data };
  }

  private buildBlock(data: ValidatedSurfaceBoardBlock, widgetId: string): ValidatedSurfaceBoardBlock & { id?: string } {
    return {
      ...data,
      id: widgetId || data.id || undefined,
    };
  }
}
