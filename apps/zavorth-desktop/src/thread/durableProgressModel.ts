export type DurableProgressStatus = 'running' | 'completed' | 'paused' | 'failed';

export interface DurableProgressStep {
  readonly id: string;
  readonly label: string;
  readonly status: 'pending' | 'active' | 'done' | 'failed' | 'skipped';
  readonly completedAt?: string;
  readonly durationMs?: number;
}

export interface DurableTouchedFile {
  readonly path: string;
  readonly action: 'created' | 'modified' | 'deleted' | 'read';
}

export interface DurableSubagentProgress {
  readonly id: string;
  readonly role: string;
  readonly status: string;
  readonly taskSummary: string;
}

export interface DurableProgressCardModel {
  readonly taskId: string;
  readonly title: string;
  readonly status: DurableProgressStatus;
  readonly progressPercentage: number;
  readonly currentStep?: string;
  readonly steps: DurableProgressStep[];
  readonly touchedFiles: DurableTouchedFile[];
  readonly subagents?: DurableSubagentProgress[];
  readonly startedAt: string;
  readonly updatedAt: string;
  readonly pauseReason?: string;
  readonly errorSummary?: string;
}

const STORAGE_PREFIX = 'zavorth:progress:';

export function saveDurableProgressState(model: DurableProgressCardModel): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${model.taskId}`, JSON.stringify(model));
  } catch {
    /* localStorage quota safety */
  }
}

export function loadDurableProgressState(taskId: string): DurableProgressCardModel | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${taskId}`);
    return raw ? (JSON.parse(raw) as DurableProgressCardModel) : null;
  } catch {
    return null;
  }
}

export function clearDurableProgressState(taskId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${taskId}`);
  } catch {
    /* ignore */
  }
}
