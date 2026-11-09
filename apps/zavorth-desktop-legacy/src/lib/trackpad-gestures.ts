export interface WheelLike {
  ctrlKey: boolean
  deltaX: number
  deltaY: number
}

export function isSmartZoomWheel(e: WheelLike): boolean {
  return e.ctrlKey && e.deltaX === 0 && e.deltaY === 0
}

export function isPinchZoomWheel(e: WheelLike): boolean {
  return e.ctrlKey && (e.deltaX !== 0 || e.deltaY !== 0)
}

export const DOUBLE_TAP_MS = 300

export function createDoubleTapDetector(thresholdMs: number = DOUBLE_TAP_MS): (now?: number) => boolean {
  let previousTapEpoch = 0

  return (currentEpoch: number = Date.now()): boolean => {
    if (currentEpoch - previousTapEpoch < thresholdMs) {
      previousTapEpoch = 0
      return true
    }

    previousTapEpoch = currentEpoch
    return false
  }
}
