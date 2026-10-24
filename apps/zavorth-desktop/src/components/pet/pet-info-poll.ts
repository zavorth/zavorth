export const PET_POLL_MS = 3_000
export const PET_ACTIVE_REFRESH_MS = 15_000
export const PET_BACKSTOP_MS = 15_000
export const PET_STARTUP_RETRY_MS = [1_000, 3_000, 8_000] as const

export function petInfoPollIntervalMs(changeEventsAvailable: boolean, active: boolean): number {
  if (changeEventsAvailable) {
    return PET_BACKSTOP_MS
  }

  return active ? PET_ACTIVE_REFRESH_MS : PET_POLL_MS
}
