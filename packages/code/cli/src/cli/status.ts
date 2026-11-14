/**
 * @file packages/code/cli/src/cli/status.ts
 *
 * The marks the terminal draws.
 *
 * A terminal has no icon set: every mark it shows is a character. This
 * module is the one place that owns them, so the CLI and the TUI speak one
 * visual language and a change of mark is a change in one file instead of a
 * hunt through thirty.
 *
 * A mark carries state, and it is read in a stream of text where a word
 * would cost more space than it explains. These are therefore typography, not
 * emoji: there is no pictograph here, only a shape that means one thing.
 */

/** The marks the terminal draws. */
export const MARK = {
  /** A thing that succeeded. */
  ok: '✓',
  /** A thing that failed. */
  fail: '✗',
  /** A thing that needs the operator's attention. */
  warn: '⚠',
  /** A thing that has not happened yet. */
  pending: '○',
  /** A thing that is happening now. */
  running: '•',
  /** A search through files or through content. */
  search: '✱',
  /** A tool the agent called. */
  tool: '⚙',
  /** A run that repeats on a schedule. */
  repeat: '↻',
  /** A workflow in motion. */
  workflow: '▸',
  /** Voice input, live. */
  voice: '●',
  /** Something the operator closes. */
  close: '×',
} as const;

/** The name of a mark the terminal draws. */
export type MarkName = keyof typeof MARK;
