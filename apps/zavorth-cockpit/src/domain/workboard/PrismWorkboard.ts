export type TaskLifecycleStage = 'backlog' | 'planning' | 'in_progress' | 'review' | 'completed';

export type TaskPriorityLevel = 'low' | 'medium' | 'high' | 'critical';

export interface TaskDependencyRef {
  readonly taskId: string;
  readonly dependencyType: 'blocks' | 'requires' | 'related';
}

export interface TaskWorkItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly stage: TaskLifecycleStage;
  readonly priority: TaskPriorityLevel;
  readonly assigneeAgentId?: string;
  readonly tags: readonly string[];
  readonly dependencies: readonly TaskDependencyRef[];
  readonly estimatedTokens?: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface PrismWorkboardManifest {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly version: string;
  readonly columns: readonly {
    readonly stage: TaskLifecycleStage;
    readonly label: string;
    readonly color: string;
    readonly limit?: number;
  }[];
}

export const DEFAULT_WORKBOARD_MANIFEST: PrismWorkboardManifest = {
  id: 'wb_sovereign_core',
  title: 'Autonomous Task Orchestration',
  description: 'Zavorth Sovereign Prism Workboard for Multi-Agent Task Sequencing',
  version: '2.0.0',
  columns: [
    { stage: 'backlog', label: 'Backlog', color: '#64748b' },
    { stage: 'planning', label: 'Planning & Design', color: '#3b82f6' },
    { stage: 'in_progress', label: 'In Progress', color: '#10b981' },
    { stage: 'review', label: 'Trust & Review', color: '#f59e0b' },
    { stage: 'completed', label: 'Completed', color: '#06b6d4' },
  ],
};
