import type {
  ICodeEditorPort,
  CodeEditorMarker,
} from '../domain/ports/ICodeEditorPort.js';
import type {
  EditorDocument,
  EditorDocumentSelection,
  EditorDocumentHunk,
} from '../domain/entities/EditorDocument.js';
import type { EditorSession } from '../domain/entities/EditorSession.js';
import type { IWorkspaceFileSystemPort } from '../domain/ports/IWorkspaceFileSystemPort.js';

export interface MonacoCodeEditorAdapterOptions {
  readonly sessionId?: string;
  readonly fileSystem?: IWorkspaceFileSystemPort;
}

export class MonacoCodeEditorAdapter implements ICodeEditorPort {
  private readonly sessionId: string;
  private readonly fileSystem?: IWorkspaceFileSystemPort;
  private readonly documents: Map<string, EditorDocument> = new Map();
  private readonly markers: Map<string, readonly CodeEditorMarker[]> = new Map();
  private activeDocumentUri: string | null = null;
  private activeSelection: EditorDocumentSelection | null = null;
  private cursorPosition: { line: number; column: number } | null = null;
  private inlinePromptOpen = false;
  private quickOpenActive = false;

  public constructor(options: MonacoCodeEditorAdapterOptions = {}) {
    this.sessionId = options.sessionId ?? `editor-session-${Date.now()}`;
    this.fileSystem = options.fileSystem;
  }

  public async openDocument(uri: string, initialLine = 1): Promise<EditorDocument> {
    const normalizedUri = uri.replace(/\\/g, '/');
    let doc = this.documents.get(normalizedUri);

    if (!doc) {
      let content = '';
      if (this.fileSystem) {
        try {
          content = await this.fileSystem.readFile(normalizedUri);
        } catch {
          content = '';
        }
      }

      const fileName = normalizedUri.split('/').pop() ?? normalizedUri;
      const languageId = this.detectLanguageId(fileName);

      doc = {
        uri: normalizedUri,
        fileName,
        languageId,
        content,
        version: 1,
        isDirty: false,
      };
      this.documents.set(normalizedUri, doc);
    }

    this.activeDocumentUri = normalizedUri;
    this.cursorPosition = { line: Math.max(1, initialLine), column: 1 };
    return doc;
  }

  public async closeDocument(uri: string): Promise<void> {
    const normalizedUri = uri.replace(/\\/g, '/');
    this.documents.delete(normalizedUri);
    this.markers.delete(normalizedUri);

    if (this.activeDocumentUri === normalizedUri) {
      const remaining = Array.from(this.documents.keys());
      this.activeDocumentUri = remaining.length > 0 ? remaining[0] : null;
      this.cursorPosition = this.activeDocumentUri ? { line: 1, column: 1 } : null;
      this.activeSelection = null;
    }
  }

  public async saveDocument(uri: string): Promise<void> {
    const normalizedUri = uri.replace(/\\/g, '/');
    const doc = this.documents.get(normalizedUri);
    if (!doc) {
      throw new Error(`Cannot save untracked document: ${uri}`);
    }

    if (this.fileSystem) {
      await this.fileSystem.writeFile(normalizedUri, doc.content);
    }

    const updatedDoc: EditorDocument = {
      ...doc,
      isDirty: false,
    };
    this.documents.set(normalizedUri, updatedDoc);
  }

  public updateContent(uri: string, newContent: string): void {
    const normalizedUri = uri.replace(/\\/g, '/');
    const doc = this.documents.get(normalizedUri);
    if (!doc) return;

    const updatedDoc: EditorDocument = {
      ...doc,
      content: newContent,
      version: doc.version + 1,
      isDirty: true,
    };
    this.documents.set(normalizedUri, updatedDoc);
  }

  public revealLine(uri: string, line: number, column = 1): void {
    const normalizedUri = uri.replace(/\\/g, '/');
    if (this.documents.has(normalizedUri)) {
      this.activeDocumentUri = normalizedUri;
      this.cursorPosition = { line: Math.max(1, line), column: Math.max(1, column) };
    }
  }

  public setSelection(uri: string, selection: EditorDocumentSelection): void {
    const normalizedUri = uri.replace(/\\/g, '/');
    if (this.documents.has(normalizedUri)) {
      this.activeDocumentUri = normalizedUri;
      this.activeSelection = selection;
    }
  }

  public setMarkers(uri: string, markers: readonly CodeEditorMarker[]): void {
    const normalizedUri = uri.replace(/\\/g, '/');
    this.markers.set(normalizedUri, markers);
  }

  public async applyHunk(uri: string, hunkId: string, accept: boolean): Promise<void> {
    const normalizedUri = uri.replace(/\\/g, '/');
    const doc = this.documents.get(normalizedUri);
    if (!doc || !doc.hunks) return;

    const targetHunk = doc.hunks.find((h) => h.id === hunkId);
    if (!targetHunk) return;

    const updatedHunks: EditorDocumentHunk[] = doc.hunks.map((h) =>
      h.id === hunkId ? { ...h, status: accept ? ('accepted' as const) : ('rejected' as const) } : h,
    );

    let updatedContent = doc.content;
    if (accept) {
      const lines = doc.content.split('\n');
      const startIdx = Math.max(0, targetHunk.startLine - 1);
      const endIdx = Math.min(lines.length, targetHunk.endLine);
      const replacementLines = targetHunk.modifiedContent.split('\n');
      lines.splice(startIdx, endIdx - startIdx, ...replacementLines);
      updatedContent = lines.join('\n');
    }

    const updatedDoc: EditorDocument = {
      ...doc,
      content: updatedContent,
      hunks: updatedHunks,
      isDirty: accept,
      version: doc.version + 1,
    };
    this.documents.set(normalizedUri, updatedDoc);
  }

  public openInlinePrompt(selection: EditorDocumentSelection): void {
    this.activeSelection = selection;
    this.inlinePromptOpen = true;
  }

  public closeInlinePrompt(): void {
    this.inlinePromptOpen = false;
  }

  public setQuickOpen(active: boolean): void {
    this.quickOpenActive = active;
  }

  public getSession(): EditorSession {
    return {
      id: this.sessionId,
      activeDocumentUri: this.activeDocumentUri,
      openDocuments: Array.from(this.documents.values()),
      activeSelection: this.activeSelection,
      cursorPosition: this.cursorPosition,
      inlinePromptOpen: this.inlinePromptOpen,
      quickOpenActive: this.quickOpenActive,
    };
  }

  private detectLanguageId(fileName: string): string {
    const ext = fileName.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'ts':
      case 'mts':
      case 'cts':
        return 'typescript';
      case 'tsx':
        return 'typescriptreact';
      case 'js':
      case 'mjs':
      case 'cjs':
        return 'javascript';
      case 'jsx':
        return 'javascriptreact';
      case 'json':
        return 'json';
      case 'md':
      case 'markdown':
        return 'markdown';
      case 'css':
        return 'css';
      case 'html':
        return 'html';
      case 'py':
        return 'python';
      case 'sh':
      case 'bash':
        return 'shell';
      case 'yaml':
      case 'yml':
        return 'yaml';
      default:
        return 'plaintext';
    }
  }
}
