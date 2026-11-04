/**
 * Terminal Diff Viewer Component
 * 
 * Renders unified diffs with syntax highlighting in the terminal.
 * Supports side-by-side and inline diff modes.
 */

import { createHash } from 'node:crypto';

export interface DiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface DiffLine {
  type: 'context' | 'add' | 'remove';
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface TerminalDiffViewerOptions {
  mode?: 'unified' | 'side-by-side';
  contextLines?: number;
  colorize?: boolean;
  showLineNumbers?: boolean;
}

export class TerminalDiffViewerComponent {
  private options: Required<TerminalDiffViewerOptions>;

  constructor(options: TerminalDiffViewerOptions = {}) {
    this.options = {
      mode: options.mode ?? 'unified',
      contextLines: options.contextLines ?? 3,
      colorize: options.colorize ?? true,
      showLineNumbers: options.showLineNumbers ?? true,
    };
  }

  /**
   * Renders a unified diff string to terminal-friendly output
   */
  render(diffText: string): string {
    const parsed = this.parseUnifiedDiff(diffText);
    if (!parsed || parsed.length === 0) {
      return this.colorize('[Diff] No valid diff found', 'dim');
    }

    const output: string[] = [];
    
    for (const hunk of parsed) {
      output.push(...this.renderHunk(hunk));
    }

    return output.join('\n');
  }

  /**
   * Parses a unified diff string into structured hunks
   */
  private parseUnifiedDiff(diffText: string): DiffHunk[] {
    const lines = diffText.trim().split('\n');
    const hunks: DiffHunk[] = [];
    let currentHunk: DiffHunk | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Match hunk header: @@ -oldStart,oldLines +newStart,newLines @@
      const hunkHeaderMatch = line.match(/^@@\s+-(\d+),?(\d*)\s+\+(\d+),?(\d*)\s+@@/);
      if (hunkHeaderMatch) {
        if (currentHunk) {
          hunks.push(currentHunk);
        }
        const oldStart = parseInt(hunkHeaderMatch[1], 10);
        const oldLines = hunkHeaderMatch[2] ? parseInt(hunkHeaderMatch[2], 10) : 1;
        const newStart = parseInt(hunkHeaderMatch[3], 10);
        const newLines = hunkHeaderMatch[4] ? parseInt(hunkHeaderMatch[4], 10) : 1;

        currentHunk = {
          oldStart,
          oldLines,
          newStart,
          newLines,
          lines: [],
        };
        continue;
      }

      if (!currentHunk) continue;

      // Parse diff line
      if (line.startsWith('+')) {
        currentHunk.lines.push({
          type: 'add',
          content: line.slice(1),
          newLineNumber: currentHunk.newStart + currentHunk.lines.filter(l => l.type !== 'remove').length,
        });
      } else if (line.startsWith('-')) {
        currentHunk.lines.push({
          type: 'remove',
          content: line.slice(1),
          oldLineNumber: currentHunk.oldStart + currentHunk.lines.filter(l => l.type !== 'add').length,
        });
      } else if (line.startsWith(' ')) {
        currentHunk.lines.push({
          type: 'context',
          content: line.slice(1),
          oldLineNumber: currentHunk.oldStart + currentHunk.lines.filter(l => l.type !== 'add').length,
          newLineNumber: currentHunk.newStart + currentHunk.lines.filter(l => l.type !== 'remove').length,
        });
      }
    }

    if (currentHunk) {
      hunks.push(currentHunk);
    }

    return hunks;
  }

  /**
   * Renders a single hunk to terminal lines
   */
  private renderHunk(hunk: DiffHunk): string[] {
    const lines: string[] = [];

    // Hunk header
    const header = `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`;
    lines.push(this.colorize(header, 'cyan'));

    let oldLineNum = hunk.oldStart;
    let newLineNum = hunk.newStart;

    for (const line of hunk.lines) {
      const prefix = this.getLinePrefix(line.type);
      const oldNum = this.options.showLineNumbers && line.oldLineNumber ? String(line.oldLineNumber).padStart(4) : '    ';
      const newNum = this.options.showLineNumbers && line.newLineNumber ? String(line.newLineNumber).padStart(4) : '    ';

      let lineStr = '';
      if (this.options.mode === 'side-by-side') {
        lineStr = `${oldNum} | ${newNum} | ${prefix} ${line.content}`;
      } else {
        const num = line.type === 'remove' ? oldNum : (line.type === 'add' ? newNum : oldNum);
        lineStr = `${num} ${prefix} ${line.content}`;
      }

      lines.push(this.colorizeLine(lineStr, line.type));
    }

    return lines;
  }

  private getLinePrefix(type: DiffLine['type']): string {
    switch (type) {
      case 'add': return '+';
      case 'remove': return '-';
      case 'context': return ' ';
    }
  }

  private colorize(text: string, color: string): string {
    if (!this.options.colorize) return text;

    const colors: Record<string, string> = {
      red: '\x1b[31m',
      green: '\x1b[32m',
      yellow: '\x1b[33m',
      cyan: '\x1b[36m',
      dim: '\x1b[2m',
      reset: '\x1b[0m',
    };

    return `${colors[color] || ''}${text}${colors.reset}`;
  }

  private colorizeLine(line: string, type: DiffLine['type']): string {
    if (!this.options.colorize) return line;

    switch (type) {
      case 'add': return this.colorize(line, 'green');
      case 'remove': return this.colorize(line, 'red');
      case 'context': return this.colorize(line, 'dim');
    }
  }
}

export function createTerminalDiffViewer(options?: TerminalDiffViewerOptions): TerminalDiffViewerComponent {
  return new TerminalDiffViewerComponent(options);
}