export interface EditorDocumentPosition {
  readonly line: number;
  readonly column: number;
}

export interface EditorDocumentSelection {
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export interface EditorDocumentHunk {
  readonly id: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly originalContent: string;
  readonly modifiedContent: string;
  readonly status: 'pending' | 'accepted' | 'rejected';
}

export type DocumentGitStatus = 'unmodified' | 'modified' | 'untracked' | 'added' | 'deleted';

export interface EditorDocument {
  readonly uri: string;
  readonly fileName: string;
  readonly languageId: string;
  readonly content: string;
  readonly version: number;
  readonly isDirty: boolean;
  readonly hunks?: readonly EditorDocumentHunk[];
  readonly gitStatus?: DocumentGitStatus;
}
