/**
 * Last-chance forensics for the Electron main process.
 *
 * Electron installs its own `uncaughtException` listener and only warns on
 * unhandled rejections, so the app usually survives — but the reason lands on
 * stderr alone, which is discarded entirely when the app is launched from
 * Finder or the Start menu. Without a record in desktop.log, a main-process
 * fault is invisible in a `hermes debug share` bundle and the user is left
 * describing symptoms instead of showing a stack.
 */
export interface CrashForensicsTarget {
    on: (event: 'uncaughtException' | 'unhandledRejection', listener: (value: unknown) => void) => unknown;
}
export interface CrashForensicsOptions {
    flush: () => void;
    log: (message: string) => void;
    target?: CrashForensicsTarget;
}
/** Render a thrown value for the log, preferring a stack over a bare message. */
export declare function describeCrashReason(reason: unknown): string;
/**
 * Record main-process faults to desktop.log and flush synchronously, since a
 * fault that does prove fatal leaves no chance for the batched async flush.
 */
export declare function installCrashForensics({ flush, log, target }: CrashForensicsOptions): void;
