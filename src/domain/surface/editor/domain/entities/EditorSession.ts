import type {
  EditorDocument,
  EditorDocumentPosition,
  EditorDocumentSelection,
} from './EditorDocument.js';

export interface EditorSession {
  readonly id: string;
  readonly activeDocumentUri: string | null;
  readonly openDocuments: readonly EditorDocument[];
  readonly activeSelection?: EditorDocumentSelection | null;
  readonly cursorPosition?: EditorDocumentPosition | null;
  readonly inlinePromptOpen: boolean;
  readonly quickOpenActive: boolean;
}
