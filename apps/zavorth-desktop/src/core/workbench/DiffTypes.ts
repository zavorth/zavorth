export type DiffChangeKind = 'addition' | 'deletion' | 'context' | 'header';

export interface DiffLine {
  readonly kind: DiffChangeKind;
  readonly text: string;
  readonly oldLineNumber: number | null;
  readonly newLineNumber: number | null;
}

export interface DiffHunk {
  readonly id: string;
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
  readonly header: string;
  readonly lines: readonly DiffLine[];
  readonly status: 'pending' | 'accepted' | 'rejected';
}

export interface DiffSummary {
  readonly additions: number;
  readonly deletions: number;
  readonly modifications: number;
  readonly hunkCount: number;
}

export type DiffViewMode = 'inline' | 'split';

export interface SplitDiffRow {
  readonly oldLine: DiffLine | null;
  readonly newLine: DiffLine | null;
}

export interface DiffEngineOptions {
  readonly contextLines?: number;
  readonly maxDiffLines?: number;
}
