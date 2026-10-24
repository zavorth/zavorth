export interface WheelLike {
  ctrlKey: boolean
  deltaX: number
  deltaY: number
}

export function isSmartZoomWheel(wheelEvent: WheelLike): boolean {
  return wheelEvent.ctrlKey && wheelEvent.deltaX === 0 && wheelEvent.deltaY === 0
}

export function isPinchZoomWheel(wheelEvent: WheelLike): boolean {
  return wheelEvent.ctrlKey && (wheelEvent.deltaX !== 0 || wheelEvent.deltaY !== 0)
}

export const DOUBLE_TAP_MS = 300

export function createDoubleTapDetector(
  activationThresholdMs: number = DOUBLE_TAP_MS
): (eventTimestamp?: number) => boolean {
  let previousTapTimestamp = 0

  return (eventTimestamp: number = Date.now()): boolean => {
    if (eventTimestamp - previousTapTimestamp < activationThresholdMs) {
      previousTapTimestamp = 0
      return true
    }

    previousTapTimestamp = eventTimestamp
    return false
  }
}
