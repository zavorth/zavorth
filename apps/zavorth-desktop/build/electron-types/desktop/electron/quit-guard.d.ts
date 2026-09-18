export interface ActiveWork {
    /** Titles of sessions running a turn. Untitled sessions contribute a count only. */
    titles: string[];
    /** Running turns, including untitled ones — always >= titles.length. */
    count: number;
}
export declare const NO_ACTIVE_WORK: ActiveWork;
/** Coerce an IPC payload from an untrusted renderer into an ActiveWork. */
export declare function normalizeActiveWork(payload: unknown): ActiveWork;
/** Merge every window's report into one. Windows can show the same session. */
export declare function mergeActiveWork(reports: Iterable<ActiveWork>): ActiveWork;
export interface QuitPrompt {
    detail: string;
    message: string;
}
/**
 * The confirmation to show, or null when quitting should just proceed.
 *
 * `quittingForHandoff` covers the update / swap / uninstall relaunches: those
 * are the app replacing itself, not the user walking away, and a modal there
 * would strand the detached script waiting on a PID that never exits.
 */
export declare function quitPromptFor(work: ActiveWork, quittingForHandoff: boolean): null | QuitPrompt;
