import type {
  DiffEngineOptions,
  DiffHunk,
  DiffLine,
  DiffSummary,
  SplitDiffRow,
} from './DiffTypes.js';

const DEFAULT_CONTEXT_LINES = 3;
const DEFAULT_MAX_DIFF_LINES = 10000;

export class DiffEngine {
  private readonly contextLines: number;
  private readonly maxDiffLines: number;

  constructor(options: DiffEngineOptions = {}) {
    this.contextLines = Math.max(0, options.contextLines ?? DEFAULT_CONTEXT_LINES);
    this.maxDiffLines = Math.max(100, options.maxDiffLines ?? DEFAULT_MAX_DIFF_LINES);
  }

  public computeUnifiedDiff(original: string, modified: string): readonly DiffHunk[] {
    if (original === modified) {
      return [];
    }

    const oldLines = this.splitLines(original);
    const newLines = this.splitLines(modified);

    if (oldLines.length + newLines.length > this.maxDiffLines) {
      return this.computeOversizedFallbackHunks(oldLines, newLines);
    }

    const editScript = this.computeMyersEditScript(oldLines, newLines);
    return this.groupIntoHunks(editScript);
  }

  public computeSummary(hunks: readonly DiffHunk[]): DiffSummary {
    let additions = 0;
    let deletions = 0;

    for (const hunk of hunks) {
      for (const line of hunk.lines) {
        if (line.kind === 'addition') {
          additions += 1;
        } else if (line.kind === 'deletion') {
          deletions += 1;
        }
      }
    }

    const modifications = Math.min(additions, deletions);
    return {
      additions,
      deletions,
      modifications,
      hunkCount: hunks.length,
    };
  }

  public computeSplitRows(hunks: readonly DiffHunk[]): readonly SplitDiffRow[] {
    const rows: SplitDiffRow[] = [];

    for (const hunk of hunks) {
      let lineIndex = 0;
      const hunkLines = hunk.lines;

      while (lineIndex < hunkLines.length) {
        const current = hunkLines[lineIndex];
        if (!current) break;

        if (current.kind === 'context') {
          rows.push({
            oldLine: current,
            newLine: current,
          });
          lineIndex += 1;
          continue;
        }

        const deletions: DiffLine[] = [];
        const additions: DiffLine[] = [];

        while (lineIndex < hunkLines.length && hunkLines[lineIndex]?.kind === 'deletion') {
          const item = hunkLines[lineIndex];
          if (item) deletions.push(item);
          lineIndex += 1;
        }

        while (lineIndex < hunkLines.length && hunkLines[lineIndex]?.kind === 'addition') {
          const item = hunkLines[lineIndex];
          if (item) additions.push(item);
          lineIndex += 1;
        }

        const maxPair = Math.max(deletions.length, additions.length);
        for (let pairIndex = 0; pairIndex < maxPair; pairIndex += 1) {
          rows.push({
            oldLine: deletions[pairIndex] ?? null,
            newLine: additions[pairIndex] ?? null,
          });
        }
      }
    }

    return rows;
  }

  private splitLines(text: string): readonly string[] {
    if (text.length === 0) {
      return [];
    }
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  }

  private computeMyersEditScript(
    oldLines: readonly string[],
    newLines: readonly string[],
  ): readonly DiffLine[] {
    const n = oldLines.length;
    const m = newLines.length;

    if (n === 0 && m === 0) {
      return [];
    }

    if (n === 0) {
      return newLines.map((text, idx) => ({
        kind: 'addition',
        text,
        oldLineNumber: null,
        newLineNumber: idx + 1,
      }));
    }

    if (m === 0) {
      return oldLines.map((text, idx) => ({
        kind: 'deletion',
        text,
        oldLineNumber: idx + 1,
        newLineNumber: null,
      }));
    }

    const max = n + m;
    const offset = max;
    const v: number[] = new Array<number>(2 * max + 1).fill(0);
    const trace: number[][] = [];

    for (let d = 0; d <= max; d += 1) {
      trace.push([...v]);
      for (let k = -d; k <= d; k += 2) {
        let x: number;
        if (k === -d || (k !== d && (v[k - 1 + offset] ?? 0) < (v[k + 1 + offset] ?? 0))) {
          x = v[k + 1 + offset] ?? 0;
        } else {
          x = (v[k - 1 + offset] ?? 0) + 1;
        }

        let y = x - k;
        while (x < n && y < m && oldLines[x] === newLines[y]) {
          x += 1;
          y += 1;
        }

        v[k + offset] = x;

        if (x >= n && y >= m) {
          return this.backtrackMyers(trace, oldLines, newLines, d, offset);
        }
      }
    }

    return this.computeFallbackDiff(oldLines, newLines);
  }

  private backtrackMyers(
    trace: readonly number[][],
    oldLines: readonly string[],
    newLines: readonly string[],
    d: number,
    offset: number,
  ): readonly DiffLine[] {
    const result: DiffLine[] = [];
    let currentX = oldLines.length;
    let currentY = newLines.length;

    for (let step = d; step > 0; step -= 1) {
      const v = trace[step] ?? [];
      const currentK = currentX - currentY;

      let prevK: number;
      if (
        currentK === -step ||
        (currentK !== step && (v[currentK - 1 + offset] ?? 0) < (v[currentK + 1 + offset] ?? 0))
      ) {
        prevK = currentK + 1;
      } else {
        prevK = currentK - 1;
      }

      const prevX = v[prevK + offset] ?? 0;
      const prevY = prevX - prevK;

      while (currentX > prevX && currentY > prevY) {
        currentX -= 1;
        currentY -= 1;
        result.push({
          kind: 'context',
          text: oldLines[currentX] ?? '',
          oldLineNumber: currentX + 1,
          newLineNumber: currentY + 1,
        });
      }

      if (currentX > prevX) {
        currentX -= 1;
        result.push({
          kind: 'deletion',
          text: oldLines[currentX] ?? '',
          oldLineNumber: currentX + 1,
          newLineNumber: null,
        });
      } else if (currentY > prevY) {
        currentY -= 1;
        result.push({
          kind: 'addition',
          text: newLines[currentY] ?? '',
          oldLineNumber: null,
          newLineNumber: currentY + 1,
        });
      }
    }

    while (currentX > 0 && currentY > 0) {
      currentX -= 1;
      currentY -= 1;
      result.push({
        kind: 'context',
        text: oldLines[currentX] ?? '',
        oldLineNumber: currentX + 1,
        newLineNumber: currentY + 1,
      });
    }

    return result.reverse();
  }

  private groupIntoHunks(lines: readonly DiffLine[]): readonly DiffHunk[] {
    const changeIndices: number[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i]?.kind !== 'context') {
        changeIndices.push(i);
      }
    }

    if (changeIndices.length === 0) {
      return [];
    }

    const firstChange = changeIndices[0] ?? 0;
    const clusters: Array<{ start: number; end: number }> = [];
    let currentStart = Math.max(0, firstChange - this.contextLines);
    let currentEnd = Math.min(lines.length - 1, firstChange + this.contextLines);

    for (let c = 1; c < changeIndices.length; c += 1) {
      const idx = changeIndices[c] ?? 0;
      const nextStart = Math.max(0, idx - this.contextLines);
      const nextEnd = Math.min(lines.length - 1, idx + this.contextLines);

      if (nextStart <= currentEnd + 1) {
        currentEnd = Math.max(currentEnd, nextEnd);
      } else {
        clusters.push({ start: currentStart, end: currentEnd });
        currentStart = nextStart;
        currentEnd = nextEnd;
      }
    }
    clusters.push({ start: currentStart, end: currentEnd });

    const hunks: DiffHunk[] = [];

    for (let i = 0; i < clusters.length; i += 1) {
      const cluster = clusters[i];
      if (!cluster) continue;
      const hunkLines = lines.slice(cluster.start, cluster.end + 1);

      let oldStart: number | null = null;
      let newStart: number | null = null;
      let oldCount = 0;
      let newCount = 0;

      for (const line of hunkLines) {
        if (line.kind === 'deletion') {
          if (oldStart === null && line.oldLineNumber !== null) oldStart = line.oldLineNumber;
          oldCount += 1;
        } else if (line.kind === 'addition') {
          if (newStart === null && line.newLineNumber !== null) newStart = line.newLineNumber;
          newCount += 1;
        } else {
          if (oldStart === null && line.oldLineNumber !== null) oldStart = line.oldLineNumber;
          if (newStart === null && line.newLineNumber !== null) newStart = line.newLineNumber;
          oldCount += 1;
          newCount += 1;
        }
      }

      const finalOldStart = oldStart ?? 1;
      const finalNewStart = newStart ?? 1;
      const header = `@@ -${finalOldStart},${oldCount} +${finalNewStart},${newCount} @@`;

      hunks.push({
        id: `hunk-${i + 1}`,
        oldStart: finalOldStart,
        oldCount,
        newStart: finalNewStart,
        newCount,
        header,
        lines: hunkLines,
        status: 'pending',
      });
    }

    return hunks;
  }

  private computeFallbackDiff(
    oldLines: readonly string[],
    newLines: readonly string[],
  ): readonly DiffLine[] {
    const deleted: DiffLine[] = oldLines.map((text, idx) => ({
      kind: 'deletion',
      text,
      oldLineNumber: idx + 1,
      newLineNumber: null,
    }));
    const added: DiffLine[] = newLines.map((text, idx) => ({
      kind: 'addition',
      text,
      oldLineNumber: null,
      newLineNumber: idx + 1,
    }));
    return [...deleted, ...added];
  }

  private computeOversizedFallbackHunks(
    oldLines: readonly string[],
    newLines: readonly string[],
  ): readonly DiffHunk[] {
    const lines = this.computeFallbackDiff(oldLines, newLines);
    return [
      {
        id: 'hunk-oversized-1',
        oldStart: 1,
        oldCount: oldLines.length,
        newStart: 1,
        newCount: newLines.length,
        header: `@@ -1,${oldLines.length} +1,${newLines.length} (large change) @@`,
        lines,
        status: 'pending',
      },
    ];
  }
}
