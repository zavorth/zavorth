import type { DiffSummary } from './DiffTypes.js';
import { DiffEngine } from './DiffEngine.js';

export interface DocumentModelInit {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly language?: string;
  readonly content: string;
  readonly originalContent?: string;
}

export class DocumentModel {
  public readonly id: string;
  public readonly path: string;
  public readonly name: string;
  public readonly language: string;
  public readonly originalContent: string;
  public readonly currentContent: string;
  public readonly isDirty: boolean;
  public readonly lineCount: number;
  public readonly byteSize: number;

  constructor(init: DocumentModelInit) {
    this.id = init.id;
    this.path = init.path;
    this.name = init.name;
    this.language = init.language || 'text';
    this.originalContent = init.originalContent ?? init.content;
    this.currentContent = init.content;
    this.isDirty = this.currentContent !== this.originalContent;
    this.lineCount = this.calculateLineCount(this.currentContent);
    this.byteSize = new TextEncoder().encode(this.currentContent).length;
  }

  public get hasPendingChanges(): boolean {
    return this.isDirty;
  }

  public updateContent(nextContent: string): DocumentModel {
    if (nextContent === this.currentContent) {
      return this;
    }

    return new DocumentModel({
      id: this.id,
      path: this.path,
      name: this.name,
      language: this.language,
      content: nextContent,
      originalContent: this.originalContent,
    });
  }

  public markSaved(): DocumentModel {
    if (!this.isDirty) {
      return this;
    }

    return new DocumentModel({
      id: this.id,
      path: this.path,
      name: this.name,
      language: this.language,
      content: this.currentContent,
      originalContent: this.currentContent,
    });
  }

  public revert(): DocumentModel {
    if (!this.isDirty) {
      return this;
    }

    return new DocumentModel({
      id: this.id,
      path: this.path,
      name: this.name,
      language: this.language,
      content: this.originalContent,
      originalContent: this.originalContent,
    });
  }

  public computeDiffSummary(): DiffSummary {
    const engine = new DiffEngine();
    const hunks = engine.computeUnifiedDiff(this.originalContent, this.currentContent);
    return engine.computeSummary(hunks);
  }

  private calculateLineCount(text: string): number {
    if (text.length === 0) {
      return 0;
    }
    return text.split('\n').length;
  }
}
