import path from 'node:path';
import { z } from 'zod';
import type {
  IZavorthTool,
  ToolExecutionResult,
} from '../tool-runtime/types/IZavorthTool.js';
import {
  ZavorthKanbanBoardService,
  type KanbanColumnId as DomainColumnId,
  type KanbanTask,
  type TaskPriority as DomainPriority,
} from '../../workspace/kanban/ZavorthKanbanBoardService.js';

export type AgentKanbanColumn = 'todo' | 'in_progress' | 'done';
export type AgentKanbanPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface PersistedKanbanCard {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly priority: AgentKanbanPriority;
  readonly column: AgentKanbanColumn;
  readonly sessionId: string | null;
  readonly botName: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export const kanbanManageSchema = z.object({
  action: z.enum(['create_card', 'move_card', 'update_priority', 'delete_card', 'list_cards']),
  cardId: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  column: z.enum(['todo', 'in_progress', 'done']).optional(),
  botName: z.string().optional(),
  sessionId: z.string().optional(),
});

export interface KanbanBoardToolOptions {
  readonly storageFilePath?: string;
  readonly boardService?: ZavorthKanbanBoardService;
  readonly onBoardMutated?: (cards: readonly PersistedKanbanCard[]) => void;
}

function toDomainColumn(col?: AgentKanbanColumn): DomainColumnId {
  if (col === 'in_progress') return 'RUNNING';
  if (col === 'done') return 'DONE';
  return 'TODO';
}

function fromDomainColumn(col: DomainColumnId): AgentKanbanColumn {
  if (col === 'DONE') return 'done';
  if (col === 'RUNNING' || col === 'REVIEW' || col === 'AUTO_REPAIR') return 'in_progress';
  return 'todo';
}

function toDomainPriority(priority?: AgentKanbanPriority): DomainPriority {
  return (priority ?? 'medium').toUpperCase() as DomainPriority;
}

function fromDomainPriority(priority: DomainPriority): AgentKanbanPriority {
  return priority.toLowerCase() as AgentKanbanPriority;
}

function toPersistedCard(task: KanbanTask, fallbackSessionId: string | null = null): PersistedKanbanCard {
  return {
    id: task.id,
    title: task.title,
    ...(task.description ? { description: task.description } : {}),
    priority: fromDomainPriority(task.priority),
    column: fromDomainColumn(task.column),
    sessionId: fallbackSessionId,
    botName: task.assigneeSubagentId ?? null,
    createdAtIso: new Date(task.createdAt).toISOString(),
    updatedAtIso: new Date(task.updatedAt).toISOString(),
  };
}

/**
 * Agentic tool backed by the shared `ZavorthKanbanBoardService` persistence
 * layer so cards created by agents appear immediately in `/api/kanban/board`
 * and the Desktop Project Board UI.
 */
export class KanbanBoardTool implements IZavorthTool {
  public readonly name = 'kanban.manage';
  public readonly description =
    'Manages non-recurring project task cards on the Kanban Project Board (backlog, bugs, engineering issues, to-dos, and work in progress). Use whenever the user asks to track, record, prioritize, or move a task/issue without a recurring time schedule. Do NOT use for recurring cron schedules or timed reminders.';
  public readonly schema = kanbanManageSchema;
  public readonly category = 'INTERNAL' as const;
  public readonly dangerLevel = 'safe' as const;
  public readonly requiresPermission = false;

  private readonly boardService: ZavorthKanbanBoardService;
  private readonly onBoardMutated?: (cards: readonly PersistedKanbanCard[]) => void;

  constructor(options: KanbanBoardToolOptions = {}) {
    const storageFilePath =
      options.storageFilePath ?? path.join(process.cwd(), '.zavorth', 'kanban-board.json');
    this.boardService =
      options.boardService ?? new ZavorthKanbanBoardService({ storageFilePath });
    this.onBoardMutated = options.onBoardMutated;
  }

  private notifyMutated(): readonly PersistedKanbanCard[] {
    const cards = this.boardService.getAllTasks().map((t) => toPersistedCard(t));
    this.onBoardMutated?.(cards);
    return cards;
  }

  public async execute(
    params: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<ToolExecutionResult> {
    const parsed = kanbanManageSchema.safeParse(params);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((i) => i.message).join('; ') };
    }

    const input = parsed.data;
    this.boardService.reloadFromDisk();

    if (input.action === 'list_cards') {
      const cards = this.boardService.getAllTasks().map((t) => toPersistedCard(t));
      return { success: true, data: { count: cards.length, cards } };
    }

    if (input.action === 'create_card') {
      if (!input.title?.trim()) {
        return { success: false, error: 'title is required for create_card' };
      }
      const agentName =
        input.botName ?? (typeof context?.agentName === 'string' ? context.agentName : 'Zavorth Agent');
      const task = this.boardService.createTask({
        title: input.title.trim(),
        description: input.description?.trim() || undefined,
        priority: toDomainPriority(input.priority),
        column: toDomainColumn(input.column),
        assigneeSubagentId: agentName,
      });
      const cards = this.notifyMutated();
      const sessionId =
        input.sessionId ?? (typeof context?.sessionId === 'string' ? context.sessionId : null);
      return {
        success: true,
        data: { card: toPersistedCard(task, sessionId), totalCards: cards.length },
      };
    }

    if (!input.cardId) {
      return { success: false, error: `cardId is required for ${input.action}` };
    }

    if (input.action === 'move_card') {
      if (!input.column) return { success: false, error: 'column is required for move_card' };
      const res = this.boardService.moveTask(input.cardId, toDomainColumn(input.column));
      if (!res.success) return { success: false, error: res.error ?? 'Failed to move card' };
      this.notifyMutated();
      return { success: true, data: { cardId: input.cardId, column: input.column } };
    }

    if (input.action === 'update_priority') {
      if (!input.priority) return { success: false, error: 'priority is required for update_priority' };
      const res = this.boardService.updateTask(input.cardId, {
        priority: toDomainPriority(input.priority),
      });
      if (!res.success) return { success: false, error: res.error ?? 'Failed to update priority' };
      this.notifyMutated();
      return { success: true, data: { cardId: input.cardId, priority: input.priority } };
    }

    const deleted = this.boardService.deleteTask(input.cardId);
    const cards = this.notifyMutated();
    return { success: deleted, data: { deletedCardId: input.cardId, totalCards: cards.length } };
  }
}
