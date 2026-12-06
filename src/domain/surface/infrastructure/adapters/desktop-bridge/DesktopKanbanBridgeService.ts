import path from 'node:path';
import {
  ZavorthKanbanBoardService,
  type KanbanBoardState,
  type KanbanColumnId,
  type KanbanTask,
  type TaskPriority,
} from '../../../../../domain/workspace/kanban/ZavorthKanbanBoardService.js';
import { logger } from '../../../../../logger.js';

export class DesktopKanbanBridgeService {
  private readonly boardService: ZavorthKanbanBoardService;

  constructor(boardService?: ZavorthKanbanBoardService | null, storageFilePath?: string) {
    this.boardService =
      boardService ||
      new ZavorthKanbanBoardService({
        storageFilePath: storageFilePath ?? path.join(process.cwd(), '.zavorth', 'kanban-board.json'),
      });
  }

  public getBoardState(): KanbanBoardState {
    this.boardService.reloadFromDisk();
    return this.boardService.getBoardState();
  }

  public createTask(input: {
    title: string;
    description?: string;
    priority?: TaskPriority;
    column?: KanbanColumnId;
    blockedBy?: readonly string[];
  }): KanbanTask {
    const task = this.boardService.createTask(input);
    logger.info(`[DesktopKanbanBridgeService] Created kanban task: ${task.id} (${task.title})`);
    return task;
  }

  public moveTask(taskId: string, targetColumn: KanbanColumnId): KanbanTask | null {
    const res = this.boardService.moveTask(taskId, targetColumn);
    if (res.success && res.task) {
      logger.info(`[DesktopKanbanBridgeService] Moved kanban task ${taskId} to column: ${targetColumn}`);
      return res.task;
    }
    return null;
  }

  public assignTask(taskId: string, assigneeSubagentId: string): KanbanTask | null {
    const res = this.boardService.assignSubagent(taskId, assigneeSubagentId);
    if (res.success && res.task) {
      logger.info(`[DesktopKanbanBridgeService] Assigned kanban task ${taskId} to subagent: ${assigneeSubagentId}`);
      return res.task;
    }
    return null;
  }

  public updateTask(
    taskId: string,
    patch: {
      readonly title?: string;
      readonly description?: string;
      readonly priority?: TaskPriority;
      readonly column?: KanbanColumnId;
    },
  ): KanbanTask | null {
    const res = this.boardService.updateTask(taskId, patch);
    if (res.success && res.task) {
      logger.info(`[DesktopKanbanBridgeService] Updated kanban task: ${taskId}`);
      return res.task;
    }
    return null;
  }

  public deleteTask(taskId: string): boolean {
    const deleted = this.boardService.deleteTask(taskId);
    if (deleted) {
      logger.info(`[DesktopKanbanBridgeService] Deleted kanban task: ${taskId}`);
    }
    return deleted;
  }

  public getAllTasks(): readonly KanbanTask[] {
    this.boardService.reloadFromDisk();
    return this.boardService.getAllTasks();
  }
}
