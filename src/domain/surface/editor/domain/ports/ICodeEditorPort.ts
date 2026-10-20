import type {
  EditorDocument,
  EditorDocumentSelection,
} from '../entities/EditorDocument.js';
import type { EditorSession } from '../entities/EditorSession.js';

export interface CodeEditorMarker {
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly message: string;
  readonly severity: 'error' | 'warning' | 'info' | 'hint';
}

export interface InlinePromptRequest {
  readonly prompt: string;
  readonly selection: EditorDocumentSelection;
  readonly currentText: string;
}

export interface ICodeEditorPort {
  openDocument(uri: string, initialLine?: number): Promise<EditorDocument>;
  closeDocument(uri: string): Promise<void>;
  saveDocument(uri: string): Promise<void>;
  updateContent(uri: string, newContent: string): void;
  revealLine(uri: string, line: number, column?: number): void;
  setSelection(uri: string, selection: EditorDocumentSelection): void;
  setMarkers(uri: string, markers: readonly CodeEditorMarker[]): void;
  applyHunk(uri: string, hunkId: string, accept: boolean): Promise<void>;
  openInlinePrompt(selection: EditorDocumentSelection): void;
  closeInlinePrompt(): void;
  getSession(): EditorSession;
}
