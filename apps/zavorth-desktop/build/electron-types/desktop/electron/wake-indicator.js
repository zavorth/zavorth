export const WAKE_INDICATOR_WINDOW_WIDTH = 176;
export const WAKE_INDICATOR_WINDOW_HEIGHT = 52;
export const WAKE_INDICATOR_FADE_MS = 500;
export const WAKE_INDICATOR_STATES = ['hidden', 'detected', 'capturing'];
export function normalizeWakeIndicatorState(value) {
    return WAKE_INDICATOR_STATES.includes(value) ? value : 'hidden';
}
export function selectWakeIndicatorDisplay(displays, primary) {
    return displays.find(display => display.internal === true) ?? primary;
}
export function wakeIndicatorWindowBounds(display) {
    return {
        height: WAKE_INDICATOR_WINDOW_HEIGHT,
        width: WAKE_INDICATOR_WINDOW_WIDTH,
        x: Math.round(display.bounds.x + (display.bounds.width - WAKE_INDICATOR_WINDOW_WIDTH) / 2),
        y: Math.round(display.bounds.y)
    };
}
