/**
 * Renderer console/error capture shared by every renderer-content window.
 *
 * Historically only the primary window (`createWindow()`) attached a
 * `console-message` hook, so a renderer crash in ANY other window — secondary
 * session windows, instance windows, the HUD, quick entry, the pet overlay —
 * evaporated with the window: nothing in desktop.log, nothing to attach to a
 * bug report (#79428 defect B). The React error boundary logs crashes via
 * `console.error`, so windows without the hook also lost every boundary catch.
 *
 * `attachRendererConsoleCapture` is the one owner of that hook. Every window
 * that loads our renderer must go through it; the label says which window the
 * line came from so multi-window reports are diagnosable. Windows that load
 * EXTERNAL content (OAuth portals) must NOT attach — third-party pages can log
 * tokens or PII we never want on disk.
 */
interface WebContentsLike {
    on(event: 'console-message', listener: (...args: unknown[]) => void): unknown;
}
interface WindowLike {
    webContents: WebContentsLike;
}
/** Normalize Electron's two `console-message` signatures into one line, or
 *  null for non-error levels. Canonical (Electron 36+): `(event, details)`;
 *  deprecated positional: `(event, level, message, line, sourceId)`.
 *  `level` is numeric 0..3, where 3 === error. */
export declare function formatRendererConsoleLine(label: string, detailsOrLevel: unknown, message?: unknown, line?: unknown, sourceId?: unknown): string | null;
/** Attach the error-level console hook to a renderer window. `log` is the
 *  desktop.log sink (rememberLog in main.ts). */
export declare function attachRendererConsoleCapture(win: WindowLike, label: string, log: (line: string) => void): void;
/** Format a renderer error-boundary report (hermes:logs:renderer-error IPC)
 *  for desktop.log. Boundary catches carry the component stack — the one piece
 *  of context a minified console line loses — so persist it alongside.
 *  Inputs are renderer-supplied: clamp so a hostile/buggy payload cannot bloat
 *  the log. */
export declare function formatRendererBoundaryReport(label: unknown, boundary: unknown, message: unknown, componentStack: unknown): string;
export {};
