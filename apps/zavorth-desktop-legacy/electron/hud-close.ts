export interface HudCloseWindowLike {
  close(): void
  destroy(): void
  isDestroyed(): boolean
  once(event: 'closed', listener: () => void): unknown
}

export interface HudTimerScheduler {
  setTimer?: (callback: () => void, delayMs: number) => unknown
  clearTimer?: (timerHandle: unknown) => void
}

export const HUD_CLOSE_GRACE_MS = 1500

export class HudWindowTerminationManager {
  public static terminateWithGracePeriod(
    targetWindow: HudCloseWindowLike,
    scheduler: HudTimerScheduler = {},
    gracePeriodMs: number = HUD_CLOSE_GRACE_MS
  ): void {
    if (targetWindow.isDestroyed()) {
      return
    }

    const setTimerFn = scheduler.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
    const clearTimerFn =
      scheduler.clearTimer ?? (handle => clearTimeout(handle as ReturnType<typeof setTimeout>))

    const destructionTimer = setTimerFn(() => {
      if (!targetWindow.isDestroyed()) {
        targetWindow.destroy()
      }
    }, gracePeriodMs)

    targetWindow.once('closed', () => {
      clearTimerFn(destructionTimer)
    })

    targetWindow.close()
  }
}

export function requestHudClose(
  win: HudCloseWindowLike,
  scheduler: HudTimerScheduler = {},
  graceMs: number = HUD_CLOSE_GRACE_MS
): void {
  HudWindowTerminationManager.terminateWithGracePeriod(win, scheduler, graceMs)
}
