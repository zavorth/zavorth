export const WAKE_INDICATOR_WINDOW_WIDTH = 176;
export const WAKE_INDICATOR_WINDOW_HEIGHT = 52;
export const WAKE_INDICATOR_FADE_MS = 500;

export const WAKE_INDICATOR_STATES = ['hidden', 'detected', 'capturing'] as const;
export type WakeIndicatorState = (typeof WAKE_INDICATOR_STATES)[number];

export interface DisplayViewportDescriptor {
  bounds: {
    height: number;
    width: number;
    x: number;
    y: number;
  };
  internal?: boolean;
}

export interface WakeIndicatorBounds {
  height: number;
  width: number;
  x: number;
  y: number;
}

export class WakeIndicatorGeometryManager {
  public static sanitizeState(candidateValue: unknown): WakeIndicatorState {
    if (
      typeof candidateValue === 'string' &&
      WAKE_INDICATOR_STATES.includes(candidateValue as WakeIndicatorState)
    ) {
      return candidateValue as WakeIndicatorState;
    }
    return 'hidden';
  }

  public static determineDisplayTarget<T extends DisplayViewportDescriptor>(
    allDisplays: readonly T[],
    fallbackPrimary: T,
  ): T {
    const internalPanel = allDisplays.find((item) => item.internal === true);
    return internalPanel ?? fallbackPrimary;
  }

  public static computeCenteringBounds(targetDisplay: DisplayViewportDescriptor): WakeIndicatorBounds {
    const centeredX = Math.round(
      targetDisplay.bounds.x + (targetDisplay.bounds.width - WAKE_INDICATOR_WINDOW_WIDTH) / 2,
    );

    return {
      width: WAKE_INDICATOR_WINDOW_WIDTH,
      height: WAKE_INDICATOR_WINDOW_HEIGHT,
      x: centeredX,
      y: Math.round(targetDisplay.bounds.y),
    };
  }
}

export function normalizeWakeIndicatorState(value: unknown): WakeIndicatorState {
  return WakeIndicatorGeometryManager.sanitizeState(value);
}

export function selectWakeIndicatorDisplay<T extends DisplayViewportDescriptor>(
  displays: T[],
  primary: T,
): T {
  return WakeIndicatorGeometryManager.determineDisplayTarget(displays, primary);
}

export function wakeIndicatorWindowBounds(display: DisplayViewportDescriptor): WakeIndicatorBounds {
  return WakeIndicatorGeometryManager.computeCenteringBounds(display);
}
