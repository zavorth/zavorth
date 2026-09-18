export interface RendererLifecycleDetails {
    reason?: string;
    exitCode?: number | string | undefined;
    isDestroyed?: boolean;
}
export interface RendererLifecycleEvent {
    kind: string;
    event: 'render-process-gone' | 'unresponsive' | 'did-fail-load';
    reason?: string;
    exitCode?: number | string | undefined;
    isDestroyed?: boolean;
    /** did-fail-load: only main-frame failures are meaningful (issue point 4). */
    isMainFrame?: boolean;
    /** did-fail-load: the Chromium error code (e.g. -3 = ERR_ABORTED). */
    errorCode?: number | string | undefined;
    /** did-fail-load: the URL that failed. */
    url?: string;
}
export interface ReloadPolicyDecision {
    reload: boolean;
    /** Why reload was refused, when it was. */
    suppressedReason?: 'crash-loop' | 'expected-teardown' | 'unrecoverable-reason';
    /**
     * The reload budget is exhausted and the window must not stay blank: the
     * caller should surface a visible error (load the renderer error page)
     * instead of silently doing nothing. Only ever true when `reload` is false.
     */
    surfaceError?: boolean;
}
export interface FailedLoadDetails {
    /** Electron `did-fail-load` errorCode (negative Chromium codes, e.g. -3 = ERR_ABORTED). */
    errorCode?: number | string | undefined;
    /** did-fail-load: only main-frame failures are meaningful (issue point 4). */
    isMainFrame?: boolean;
    /** did-fail-load: the URL that failed. */
    url?: string;
}
export interface WindowRendererLifecycleOptions {
    /** Stable label used in log lines: 'main' | 'secondary' | 'instance' |
     *  'overlay' | 'quick' | 'wake'. */
    kind: string;
    callbacks: {
        log: (message: string) => void;
        /** Omitted → log-only mode (helper windows never reload). */
        reload?: () => void;
        /** Called when the shared crash-loop budget suppresses a reload — the
         *  primary window uses it for the #38216 Windows sandbox relaunch check. */
        onCrashLoopSuppressed?: (details?: RendererLifecycleDetails) => void;
        /** Called when a main-frame load failure has exhausted the reload budget
         *  (`reloadOnFailedLoad`): the window would otherwise stay blank, so the
         *  caller should load a visible error page in its place. */
        onFailedLoadBudgetExhausted?: (details?: FailedLoadDetails) => void;
    };
    /** Rolling crash-loop window, ms. Defaults to 60_000 (RENDERER_RELOAD_WINDOW_MS). */
    reloadWindowMs?: number;
    /** Max reloads per rolling window. Defaults to 3 (RENDERER_RELOAD_MAX). */
    reloadMax?: number;
    /** Shared per-process reload budget. Omitted → per-window budget (tests). */
    recentReloadTimesRef?: {
        current: number[];
    };
    /** Enable bounded auto-reload + visible-error surfacing for main-frame
     *  `did-fail-load` (primary content windows; off by default so OAuth/portal
     *  windows loading remote URLs never auto-reload into a loop). */
    reloadOnFailedLoad?: boolean;
    now?: () => number;
}
/** Minimal structural surface of BrowserWindow / webContents used here. */
export interface LifecycleWindowLike {
    isDestroyed: () => boolean;
    webContents: {
        on: (event: string, listener: (...args: any[]) => void) => unknown;
        reload?: () => void;
        removeListener?: (event: string, listener: (...args: any[]) => void) => unknown;
    };
}
/** Drop reload timestamps outside the rolling window. Mutates + returns. */
export declare function pruneReloadTimes(times: number[], now: number, windowMs: number): number[];
/** Record a reload attempt timestamp. Mutates + returns. */
export declare function pushReloadTime(times: number[], now: number): number[];
/**
 * Decide whether a render-process-gone event should reload its window.
 *
 * Reload only for `crashed`/`oom` on a live window, bounded by the shared
 * rolling crash-loop budget. Anything else — expected teardown (`killed` after
 * close/destroy), unrecoverable reasons, unknown reasons — is log-only, exactly
 * like the primary window's previous behavior but now per window kind.
 */
export declare function shouldReloadAfterRendererGone(details: {
    reason?: string;
    isDestroyed?: boolean;
    recentReloadTimes: number[];
    reloadWindowMs?: number;
    reloadMax?: number;
    now?: () => number;
}): ReloadPolicyDecision;
/**
 * Decide whether a main-frame `did-fail-load` should reload its window.
 *
 * The primary window's old policy was log-only: a repeatable startup failure
 * would boot-loop. That left a torn renderer bundle (a post-update state:
 * index.html and its chunks from different generations) as a permanent white
 * screen with nothing but a desktop.log line. This policy instead:
 *
 * - never reloads sub-frame failures (page-internal assets fail all the time);
 * - never reloads ERR_ABORTED (-3) — a navigation superseded by another load
 *   is expected, not a failure;
 * - reloads other main-frame failures with the SAME bounded rolling budget as
 *   render-process-gone, so a transient failure (AV lock, busy file) heals
 *   itself while a repeatable one stops after `reloadMax` attempts;
 * - when the budget is exhausted, sets `surfaceError` so the caller can put a
 *   visible error page in the window instead of leaving it blank.
 */
export declare function shouldReloadAfterFailedLoad(details: {
    errorCode?: number | string | undefined;
    isMainFrame?: boolean;
    recentReloadTimes: number[];
    reloadWindowMs?: number;
    reloadMax?: number;
    now?: () => number;
}): ReloadPolicyDecision;
/**
 * One log line per renderer lifecycle event, e.g.
 *   [renderer:secondary] render-process-gone reason=crashed exitCode=3
 * Sanitizes unknown fields and annotates expected teardown so a support bundle
 * reads as a story, not a pile of question marks.
 */
export declare function describeRendererLifecycleEvent(event: RendererLifecycleEvent): string;
/**
 * Attach renderer lifecycle listeners to a window. Returns a dispose() that
 * removes every listener (window recreation must not stack handlers).
 *
 * `reload` is never invoked synchronously inside the event handler: Electron
 * warns about re-entrant webContents calls, and the primary window's previous
 * implementation deferred via setImmediate for the same reason.
 */
export declare function installWindowRendererLifecycle(win: LifecycleWindowLike, options: WindowRendererLifecycleOptions): () => void;
