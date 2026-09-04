export interface DiffHunkLine {
  readonly type: 'add' | 'delete' | 'context';
  readonly content: string;
  readonly oldLineNumber?: number;
  readonly newLineNumber?: number;
}

export interface DiffHunk {
  readonly header: string;
  readonly lines: readonly DiffHunkLine[];
}

export interface ParsedFileDiff {
  readonly oldPath: string;
  readonly newPath: string;
  readonly hunks: readonly DiffHunk[];
}

export class TerminalDiffViewerComponent {
  private static readonly COLOR_GREEN = '\x1b[32m';
  private static readonly COLOR_RED = '\x1b[31m';
  private static readonly COLOR_CYAN = '\x1b[36m';
  private static readonly COLOR_DIM = '\x1b[2m';
  private static readonly COLOR_BOLD = '\x1b[1m';
  private static readonly RESET = '\x1b[0m';

  public render(diffText: string, terminalWidth = 100, forceMode?: 'unified' | 'split'): string {
    const parsed = this.parseUnifiedDiff(diffText);
    if (parsed.length === 0) {
      return diffText.trim();
    }

    const mode = forceMode || (terminalWidth >= 120 ? 'split' : 'unified');

    if (mode === 'split') {
      return this.renderSplitDiff(parsed, terminalWidth);
    }

    return this.renderUnifiedDiff(parsed);
  }

  public parseUnifiedDiff(rawDiff: string): readonly ParsedFileDiff[] {
    const fileDiffs: ParsedFileDiff[] = [];
    const lines = rawDiff.split(/\r?\n/);

    let currentOldPath = '';
    let currentNewPath = '';
    const currentHunks: DiffHunk[] = [];
    let currentHunkLines: DiffHunkLine[] = [];
    let currentHunkHeader = '';
    let oldLineCounter = 1;
    let newLineCounter = 1;

    const flushPendingHunk = (): void => {
      if (currentHunkLines.length > 0) {
        currentHunks.push({ header: currentHunkHeader, lines: currentHunkLines });
        currentHunkLines = [];
      }
    };

    const flushCurrentFile = (): void => {
      flushPendingHunk();
      if (currentHunks.length === 0) return;
      fileDiffs.push({
        oldPath: currentOldPath || 'unknown',
        newPath: currentNewPath || 'unknown',
        hunks: [...currentHunks],
      });
      currentHunks.length = 0;
      currentOldPath = '';
      currentNewPath = '';
      currentHunkHeader = '';
    };

    for (const line of lines) {
      if (line.startsWith('--- ')) {
        flushCurrentFile();
        currentOldPath = line.slice(4).replace(/^[ab]\//, '');
        continue;
      }
      if (line.startsWith('+++ ')) {
        currentNewPath = line.slice(4).replace(/^[ab]\//, '');
        continue;
      }
      if (line.startsWith('@@ ')) {
        flushPendingHunk();
        currentHunkHeader = line;

        const match = line.match(/@@\s*-(\d+)(?:,\d+)?\s*\+(\d+)(?:,\d+)?\s*@@/);
        if (match) {
          oldLineCounter = parseInt(match[1], 10);
          newLineCounter = parseInt(match[2], 10);
        }
        continue;
      }

      if (!currentHunkHeader) {
        continue;
      }

      if (line.startsWith('+')) {
        currentHunkLines.push({
          type: 'add',
          content: line.slice(1),
          newLineNumber: newLineCounter++,
        });
      } else if (line.startsWith('-')) {
        currentHunkLines.push({
          type: 'delete',
          content: line.slice(1),
          oldLineNumber: oldLineCounter++,
        });
      } else if (line.startsWith(' ') || line === '') {
        currentHunkLines.push({
          type: 'context',
          content: line.startsWith(' ') ? line.slice(1) : line,
          oldLineNumber: oldLineCounter++,
          newLineNumber: newLineCounter++,
        });
      }
    }

    flushPendingHunk();

    if (currentOldPath || currentNewPath || currentHunks.length > 0) {
      fileDiffs.push({
        oldPath: currentOldPath || 'unknown',
        newPath: currentNewPath || 'unknown',
        hunks: currentHunks,
      });
    }

    return fileDiffs;
  }

  public renderUnifiedDiff(diffs: readonly ParsedFileDiff[]): string {
    const out: string[] = [];

    for (const diff of diffs) {
      out.push(`${TerminalDiffViewerComponent.COLOR_BOLD}diff: ${diff.oldPath} -> ${diff.newPath}${TerminalDiffViewerComponent.RESET}`);

      for (const hunk of diff.hunks) {
        out.push(`${TerminalDiffViewerComponent.COLOR_CYAN}${hunk.header}${TerminalDiffViewerComponent.RESET}`);

        for (const line of hunk.lines) {
          if (line.type === 'add') {
            const num = String(line.newLineNumber || '').padStart(4);
            out.push(`${TerminalDiffViewerComponent.COLOR_DIM}${num} ${TerminalDiffViewerComponent.COLOR_GREEN}+ ${line.content}${TerminalDiffViewerComponent.RESET}`);
          } else if (line.type === 'delete') {
            const num = String(line.oldLineNumber || '').padStart(4);
            out.push(`${TerminalDiffViewerComponent.COLOR_DIM}${num} ${TerminalDiffViewerComponent.COLOR_RED}- ${line.content}${TerminalDiffViewerComponent.RESET}`);
          } else {
            const num = String(line.newLineNumber || '').padStart(4);
            out.push(`${TerminalDiffViewerComponent.COLOR_DIM}${num}   ${line.content}${TerminalDiffViewerComponent.RESET}`);
          }
        }
      }
    }

    return out.join('\n');
  }

  public renderSplitDiff(diffs: readonly ParsedFileDiff[], terminalWidth: number): string {
    const out: string[] = [];
    const colWidth = Math.max(30, Math.floor((terminalWidth - 7) / 2));

    for (const diff of diffs) {
      const headerTitle = `=== ${diff.oldPath} (left) │ ${diff.newPath} (right) ===`;
      out.push(`${TerminalDiffViewerComponent.COLOR_BOLD}${TerminalDiffViewerComponent.COLOR_CYAN}${headerTitle}${TerminalDiffViewerComponent.RESET}`);

      for (const hunk of diff.hunks) {
        out.push(`${TerminalDiffViewerComponent.COLOR_DIM}${hunk.header}${TerminalDiffViewerComponent.RESET}`);

        // Pair delete and add lines side-by-side
        let i = 0;
        while (i < hunk.lines.length) {
          const line = hunk.lines[i];

          if (line.type === 'delete') {
            const nextLine = hunk.lines[i + 1];
            if (nextLine && nextLine.type === 'add') {
              // Paired modification (left = delete, right = add)
              const left = this.formatCol(line.oldLineNumber, '-', line.content, colWidth, TerminalDiffViewerComponent.COLOR_RED);
              const right = this.formatCol(nextLine.newLineNumber, '+', nextLine.content, colWidth, TerminalDiffViewerComponent.COLOR_GREEN);
              out.push(`${left} │ ${right}`);
              i += 2;
              continue;
            }

            const left = this.formatCol(line.oldLineNumber, '-', line.content, colWidth, TerminalDiffViewerComponent.COLOR_RED);
            const right = ' '.repeat(colWidth);
            out.push(`${left} │ ${right}`);
            i++;
            continue;
          }

          if (line.type === 'add') {
            const left = ' '.repeat(colWidth);
            const right = this.formatCol(line.newLineNumber, '+', line.content, colWidth, TerminalDiffViewerComponent.COLOR_GREEN);
            out.push(`${left} │ ${right}`);
            i++;
            continue;
          }

          // Context line
          const left = this.formatCol(line.oldLineNumber, ' ', line.content, colWidth, '');
          const right = this.formatCol(line.newLineNumber, ' ', line.content, colWidth, '');
          out.push(`${left} │ ${right}`);
          i++;
        }
      }
    }

    return out.join('\n');
  }

  private formatCol(
    lineNum: number | undefined,
    marker: string,
    content: string,
    width: number,
    colorCode: string
  ): string {
    const numStr = String(lineNum || '').padStart(4);
    const prefix = `${numStr} ${marker} `;
    const maxContentLen = Math.max(0, width - prefix.length);
    const truncatedContent = content.length > maxContentLen ? `${content.slice(0, maxContentLen - 1)}…` : content;
    const padded = (prefix + truncatedContent).padEnd(width);

    return colorCode ? `${colorCode}${padded}${TerminalDiffViewerComponent.RESET}` : padded;
  }
}

export type HunkDecision = 'accept' | 'reject';

export interface FocusedHunk {
  readonly fileIndex: number;
  readonly hunkIndex: number;
  readonly oldPath: string;
  readonly newPath: string;
  readonly hunk: DiffHunk;
  readonly decision: HunkDecision | null;
}

export interface HunkPagerSummary {
  readonly total: number;
  readonly decided: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly pending: number;
}

/**
 * DiffHunkPager — interactive hunk review state (concept: xai-grok-pager-diff).
 *
 * Pure navigation over parsed hunks with per-hunk accept/reject decisions.
 * Rendering stays with TerminalDiffViewerComponent; governed apply/reject
 * remains with the approval pipeline — this class never touches the
 * filesystem.
 */
export class DiffHunkPager {
  private readonly files: readonly ParsedFileDiff[];
  private readonly flat: Array<{ fileIndex: number; hunkIndex: number }> = [];
  private focus = 0;
  private readonly decisions = new Map<string, HunkDecision>();

  public constructor(diffText: string) {
    const viewer = new TerminalDiffViewerComponent();
    this.files = viewer.parseUnifiedDiff(diffText);
    this.files.forEach((file, fileIndex) => {
      file.hunks.forEach((_, hunkIndex) => {
        this.flat.push({ fileIndex, hunkIndex });
      });
    });
  }

  public get total(): number {
    return this.flat.length;
  }

  public current(): FocusedHunk | null {
    const position = this.flat[this.focus];
    if (!position) return null;
    const file = this.files[position.fileIndex];
    if (!file) return null;
    const hunk = file.hunks[position.hunkIndex];
    if (!hunk) return null;
    const key = DiffHunkPager.key(position.fileIndex, position.hunkIndex);
    return {
      fileIndex: position.fileIndex,
      hunkIndex: position.hunkIndex,
      oldPath: file.oldPath,
      newPath: file.newPath,
      hunk,
      decision: this.decisions.get(key) ?? null,
    };
  }

  public next(): FocusedHunk | null {
    if (this.flat.length === 0) return null;
    this.focus = Math.min(this.flat.length - 1, this.focus + 1);
    return this.current();
  }

  public previous(): FocusedHunk | null {
    if (this.flat.length === 0) return null;
    this.focus = Math.max(0, this.focus - 1);
    return this.current();
  }

  public first(): FocusedHunk | null {
    this.focus = 0;
    return this.current();
  }

  public last(): FocusedHunk | null {
    this.focus = Math.max(0, this.flat.length - 1);
    return this.current();
  }

  public nextPending(): FocusedHunk | null {
    for (let offset = 1; offset <= this.flat.length; offset += 1) {
      const index = (this.focus + offset) % this.flat.length;
      const position = this.flat[index];
      if (position && !this.decisions.has(DiffHunkPager.key(position.fileIndex, position.hunkIndex))) {
        this.focus = index;
        return this.current();
      }
    }
    return this.current();
  }

  public decide(decision: HunkDecision): FocusedHunk | null {
    const position = this.flat[this.focus];
    if (!position) return null;
    this.decisions.set(DiffHunkPager.key(position.fileIndex, position.hunkIndex), decision);
    return this.current();
  }

  public clearDecision(): FocusedHunk | null {
    const position = this.flat[this.focus];
    if (!position) return null;
    this.decisions.delete(DiffHunkPager.key(position.fileIndex, position.hunkIndex));
    return this.current();
  }

  public summary(): HunkPagerSummary {
    let accepted = 0;
    let rejected = 0;
    for (const decision of this.decisions.values()) {
      if (decision === 'accept') accepted += 1;
      else rejected += 1;
    }
    return {
      total: this.flat.length,
      decided: this.decisions.size,
      accepted,
      rejected,
      pending: this.flat.length - this.decisions.size,
    };
  }

  public renderFocused(terminalWidth = 100): string {
    const focused = this.current();
    if (!focused) return 'No hunks to review.';
    const viewer = new TerminalDiffViewerComponent();
    const single: ParsedFileDiff = {
      oldPath: focused.oldPath,
      newPath: focused.newPath,
      hunks: [focused.hunk],
    };
    const body = terminalWidth >= 120
      ? viewer.renderSplitDiff([single], terminalWidth)
      : viewer.renderUnifiedDiff([single]);
    const summary = this.summary();
    const decision = focused.decision ? ` [${focused.decision.toUpperCase()}]` : '';
    return `Hunk ${this.focus + 1}/${this.flat.length}${decision} — accepted ${summary.accepted}, rejected ${summary.rejected}, pending ${summary.pending}\n${body}`;
  }

  private static key(fileIndex: number, hunkIndex: number): string {
    return `${fileIndex}:${hunkIndex}`;
  }
}
