import type { TaskWorkItem } from '../../domain/workboard/PrismWorkboard';

export interface WorkboardRepositoryPort {
  loadTasks(): Promise<readonly TaskWorkItem[]>;
  saveTask(task: TaskWorkItem): Promise<void>;
  deleteTask(taskId: string): Promise<void>;
}
