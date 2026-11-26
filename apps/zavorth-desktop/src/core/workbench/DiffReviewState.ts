import type { DiffHunk, DiffSummary } from './DiffTypes.js';
import { DiffEngine } from './DiffEngine.js';

export class DiffReviewState {
  public readonly originalContent: string;
  public readonly modifiedContent: string;
  public readonly hunks: readonly DiffHunk[];
  public readonly activeHunkIndex: number;
  public readonly summary: DiffSummary;

  constructor(
    originalContent: string,
    modifiedContent: string,
    hunks?: readonly DiffHunk[],
    activeHunkIndex = 0,
  ) {
    this.originalContent = originalContent;
    this.modifiedContent = modifiedContent;

    const engine = new DiffEngine();
    this.hunks = hunks ?? engine.computeUnifiedDiff(originalContent, modifiedContent);
    this.activeHunkIndex =
      this.hunks.length > 0 ? Math.max(0, Math.min(activeHunkIndex, this.hunks.length - 1)) : 0;
    this.summary = engine.computeSummary(this.hunks);
  }

  public get activeHunk(): DiffHunk | null {
    if (this.hunks.length === 0) {
      return null;
    }
    return this.hunks[this.activeHunkIndex] ?? null;
  }

  public selectHunk(index: number): DiffReviewState {
    if (index === this.activeHunkIndex || index < 0 || index >= this.hunks.length) {
      return this;
    }
    return new DiffReviewState(
      this.originalContent,
      this.modifiedContent,
      this.hunks,
      index,
    );
  }

  public nextHunk(): DiffReviewState {
    if (this.hunks.length <= 1) {
      return this;
    }
    const nextIndex = (this.activeHunkIndex + 1) % this.hunks.length;
    return this.selectHunk(nextIndex);
  }

  public previousHunk(): DiffReviewState {
    if (this.hunks.length <= 1) {
      return this;
    }
    const prevIndex = (this.activeHunkIndex - 1 + this.hunks.length) % this.hunks.length;
    return this.selectHunk(prevIndex);
  }

  public acceptHunk(hunkId: string): DiffReviewState {
    const updatedHunks = this.hunks.map((hunk) => {
      if (hunk.id === hunkId) {
        return { ...hunk, status: 'accepted' as const };
      }
      return hunk;
    });
    return new DiffReviewState(
      this.originalContent,
      this.modifiedContent,
      updatedHunks,
      this.activeHunkIndex,
    );
  }

  public rejectHunk(hunkId: string): DiffReviewState {
    const updatedHunks = this.hunks.map((hunk) => {
      if (hunk.id === hunkId) {
        return { ...hunk, status: 'rejected' as const };
      }
      return hunk;
    });
    return new DiffReviewState(
      this.originalContent,
      this.modifiedContent,
      updatedHunks,
      this.activeHunkIndex,
    );
  }

  public acceptAll(): DiffReviewState {
    const updatedHunks = this.hunks.map((hunk) => ({
      ...hunk,
      status: 'accepted' as const,
    }));
    return new DiffReviewState(
      this.originalContent,
      this.modifiedContent,
      updatedHunks,
      this.activeHunkIndex,
    );
  }

  public rejectAll(): DiffReviewState {
    const updatedHunks = this.hunks.map((hunk) => ({
      ...hunk,
      status: 'rejected' as const,
    }));
    return new DiffReviewState(
      this.originalContent,
      this.modifiedContent,
      updatedHunks,
      this.activeHunkIndex,
    );
  }

  public computeResultContent(): string {
    const allAccepted = this.hunks.every((h) => h.status === 'accepted');
    if (allAccepted) {
      return this.modifiedContent;
    }

    const allRejected = this.hunks.every((h) => h.status === 'rejected');
    if (allRejected) {
      return this.originalContent;
    }

    const lines = this.originalContent.split('\n');
    const sortedHunks = [...this.hunks].sort((a, b) => b.oldStart - a.oldStart);

    for (const hunk of sortedHunks) {
      if (hunk.status !== 'accepted') {
        continue;
      }

      const startIndex = Math.max(0, hunk.oldStart - 1);
      const deleteCount = hunk.oldCount;
      const insertedLines = hunk.lines
        .filter((l) => l.kind === 'addition' || l.kind === 'context')
        .map((l) => l.text);

      lines.splice(startIndex, deleteCount, ...insertedLines);
    }

    return lines.join('\n');
  }
}
