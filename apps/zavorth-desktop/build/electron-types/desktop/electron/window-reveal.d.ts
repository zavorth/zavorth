type WindowRevealTarget = {
    isDestroyed: () => boolean;
    isVisible: () => boolean;
    show: () => void;
};
type TimerHandle = ReturnType<typeof setTimeout>;
type WindowRevealOptions = {
    onRevealed?: () => void;
    delayMs?: number;
    setTimer?: (callback: () => void, delayMs: number) => TimerHandle;
    clearTimer?: (timer: TimerHandle) => void;
};
export declare const WINDOW_REVEAL_FALLBACK_MS = 4000;
export declare function createWindowRevealController(window: WindowRevealTarget, { onRevealed, delayMs, setTimer, clearTimer }?: WindowRevealOptions): {
    dispose: () => void;
    reveal: () => boolean;
    scheduleFallback: () => void;
};
export {};
