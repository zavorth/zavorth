/**
 * Unified Command Architecture — Phase A Foundation.
 *
 * CommandResult is a pure typed DTO: handlers produce structured data only.
 * Rendering (ANSI panels, Markdown cards, buttons, QR layout) is 100% the
 * SurfaceAdapter's job, decided from the current surface's sensory
 * modalities. No handler may embed terminal escape codes, panel borders,
 * or platform-specific formatting into the result.
 */

/** A single key-value row inside a data table. */
export interface CommandResultTableRow {
  readonly label: string;
  readonly value: string;
  readonly tone?: 'positive' | 'neutral' | 'warning' | 'negative';
}

/** A table of labeled rows (capabilities list, config summary, etc.). */
export interface CommandResultTable {
  readonly kind: 'table';
  readonly title?: string;
  readonly rows: readonly CommandResultTableRow[];
}

/** A free-text paragraph or list of steps. */
export interface CommandResultText {
  readonly kind: 'text';
  readonly title?: string;
  readonly lines: readonly string[];
}

/** An action the user can take next (CLI command, button label, link). */
export interface CommandResultAction {
  readonly kind: 'action';
  readonly label: string;
  readonly command?: string;
  readonly url?: string;
}

/** A QR code payload for channel pairing. */
export interface CommandResultQrCode {
  readonly kind: 'qr';
  readonly raw: string;
  readonly dataUrl?: string;
  /** Pre-rendered terminal QR art (monospace); the adapter only positions it. */
  readonly qrAscii?: string;
  readonly instructions: readonly string[];
}

/** A status indicator with a semantic tone. */
export interface CommandResultStatus {
  readonly kind: 'status';
  readonly state: 'ready' | 'connecting' | 'waiting' | 'error' | 'standby';
  readonly message: string;
}

/** A suggestion for the next step (surface may render as a callout). */
export interface CommandResultHint {
  readonly kind: 'hint';
  readonly message: string;
}

/** Union of all renderable blocks a handler can produce. */
export type CommandResultBlock =
  | CommandResultTable
  | CommandResultText
  | CommandResultQrCode
  | CommandResultStatus
  | CommandResultHint
  | CommandResultAction;

/** Machine-readable error info when a command fails. */
export interface CommandResultError {
  readonly code: string;
  readonly message: string;
  readonly recoverable: boolean;
  readonly suggestedAction?: string;
}

/**
 * The full result a command handler returns. Pure data — the
 * SurfaceAdapter consumes this and produces the actual visual output
 * for the current surface (terminal panel, Telegram card, web card…).
 */
export interface CommandResult {
  readonly ok: boolean;
  readonly title: string;
  readonly blocks: readonly CommandResultBlock[];
  readonly error?: CommandResultError;
  /** Locale the handler produced this result in. */
  readonly locale: string;
  /** Raw data for surfaces that want to build custom UI (dashboard, desktop). */
  readonly data?: Record<string, unknown>;
}
