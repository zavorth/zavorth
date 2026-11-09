export class NativeNotificationBaselineGate {
  private static readonly DEFAULT_QUIET_DURATION_MS = 4000
  private suppressionDeadlineEpochMs = 0

  public markBaseline(durationMs: number = NativeNotificationBaselineGate.DEFAULT_QUIET_DURATION_MS): void {
    this.suppressionDeadlineEpochMs = Date.now() + durationMs
  }

  public isWithinQuietWindow(): boolean {
    return Date.now() < this.suppressionDeadlineEpochMs
  }

  public resetForTesting(): void {
    this.suppressionDeadlineEpochMs = 0
  }
}

const defaultGate = new NativeNotificationBaselineGate()

export function markNativeNotifyBaseline(): void {
  defaultGate.markBaseline()
}

export function withinNativeNotifyBaseline(): boolean {
  return defaultGate.isWithinQuietWindow()
}

export function __resetNativeNotifyBaselineForTests(): void {
  defaultGate.resetForTesting()
}
