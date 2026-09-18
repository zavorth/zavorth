export declare const WAKE_INDICATOR_WINDOW_WIDTH = 176;
export declare const WAKE_INDICATOR_WINDOW_HEIGHT = 52;
export declare const WAKE_INDICATOR_FADE_MS = 500;
export declare const WAKE_INDICATOR_STATES: readonly ["hidden", "detected", "capturing"];
export type WakeIndicatorState = (typeof WAKE_INDICATOR_STATES)[number];
interface DisplayLike {
    bounds: {
        height: number;
        width: number;
        x: number;
        y: number;
    };
    internal?: boolean;
}
export declare function normalizeWakeIndicatorState(value: unknown): WakeIndicatorState;
export declare function selectWakeIndicatorDisplay<T extends DisplayLike>(displays: T[], primary: T): T;
export declare function wakeIndicatorWindowBounds(display: DisplayLike): {
    height: number;
    width: number;
    x: number;
    y: number;
};
export {};
