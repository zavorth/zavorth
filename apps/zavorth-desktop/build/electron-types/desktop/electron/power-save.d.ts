/**
 * Keep-awake — hold a single machine-global power-save blocker.
 *
 * `prevent-app-suspension` stops the system from sleeping (long overnight
 * agent runs keep going) while still letting the display dim. The renderer
 * owns the preference (persisted in localStorage) and mirrors it here over
 * IPC; the main process owns the one native blocker, same authority split as
 * translucency/zoom. Electron auto-releases the blocker on quit.
 */
export type KeepAwakeType = 'prevent-app-suspension' | 'prevent-display-sleep';
/** The slice of Electron's `powerSaveBlocker` we use (injected for testing). */
export interface PowerSaveBlockerLike {
    start(type: KeepAwakeType): number;
    stop(id: number): void;
    isStarted(id: number): boolean;
}
export interface KeepAwake {
    /** Turn the blocker on/off (idempotent). Returns the resulting state. */
    set(on: boolean): boolean;
    isActive(): boolean;
}
export declare function createKeepAwake(blocker: PowerSaveBlockerLike, type?: KeepAwakeType): KeepAwake;
