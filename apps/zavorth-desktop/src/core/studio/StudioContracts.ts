import type { StudioViewMode } from './StudioStore.js';

export type StudioActionType = 'read' | 'create' | 'edit' | 'diff';

export interface StudioNavigationRequest {
  readonly filePath: string;
  readonly language?: string;
  readonly action: StudioActionType;
  readonly lineNumber?: number;
  readonly content?: string;
  readonly originalContent?: string;
  readonly viewMode?: StudioViewMode;
}

export interface StudioState {
  readonly isOpen: boolean;
  readonly activeFile: string | null;
  readonly activeLine: number | null;
  readonly currentAction: StudioActionType | null;
}
