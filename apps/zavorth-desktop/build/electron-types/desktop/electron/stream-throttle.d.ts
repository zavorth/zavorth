export interface ThrottleWindowLike {
    isDestroyed(): boolean;
    webContents?: {
        isDestroyed(): boolean;
        setBackgroundThrottling(allowed: boolean): void;
    } | null;
}
interface TimersLike {
    clearTimeout(handle: unknown): void;
    setTimeout(fn: () => void, ms: number): unknown;
}
export interface StreamThrottle {
    /** True while windows are currently unthrottled (streaming or trailing). */
    isUnthrottled(): boolean;
    /** Track a chat window; applies the current state immediately and stops
     * tracking on close. */
    register(win: ThrottleWindowLike & {
        on?: (event: string, fn: () => void) => void;
    }): void;
    /** Report whether any turn is in flight across all renderers. */
    update(busy: boolean): void;
}
export declare function createStreamThrottle(timers?: TimersLike, delayMs?: number): StreamThrottle;
export {};
