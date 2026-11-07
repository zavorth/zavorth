export interface DiffLine {
  readonly type: 'add' | 'delete' | 'context';
  readonly lineNumberOld?: number;
  readonly lineNumberNew?: number;
  readonly content: string;
}

export interface SecurityHunk {
  readonly filePath: string;
  readonly header: string;
  readonly isDestructive: boolean;
  readonly lines: readonly DiffLine[];
}
