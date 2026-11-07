import type { WorkboardRepositoryPort } from '../../application/ports/WorkboardRepositoryPort';
import type { TaskWorkItem } from '../../domain/workboard/PrismWorkboard';

const WORKBOARD_KEY = 'zavorth_cockpit_workboard_tasks_v2';

export class LocalStorageWorkboardAdapter implements WorkboardRepositoryPort {
  public async loadTasks(): Promise<readonly TaskWorkItem[]> {
    try {
      const raw = localStorage.getItem(WORKBOARD_KEY);
      if (!raw) return [];
      return JSON.parse(raw) as TaskWorkItem[];
    } catch {
      return [];
    }
  }

  public async saveTask(task: TaskWorkItem): Promise<void> {
    try {
      const tasks = await this.loadTasks();
      const existing = tasks.findIndex((t) => t.id === task.id);
      const updated = existing >= 0 ? tasks.map((t, i) => (i === existing ? task : t)) : [task, ...tasks];
      localStorage.setItem(WORKBOARD_KEY, JSON.stringify(updated));
    } catch {
      // Storage fallback
    }
  }

  public async deleteTask(taskId: string): Promise<void> {
    try {
      const tasks = await this.loadTasks();
      const filtered = tasks.filter((t) => t.id !== taskId);
      localStorage.setItem(WORKBOARD_KEY, JSON.stringify(filtered));
    } catch {
      // Storage fallback
    }
  }
}
