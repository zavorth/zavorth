export interface TipRotationState {
  lastShownId: string | null
  retired: readonly string[]
  seen: readonly string[]
}

export function nextTip(
  order: readonly string[],
  available: readonly string[],
  state: TipRotationState
): string | null {
  const startIndex = state.lastShownId == null ? -1 : order.indexOf(state.lastShownId)

  for (let step = 1; step <= order.length; step += 1) {
    const tipId = order[(startIndex + step + order.length) % order.length]
    if (available.includes(tipId) && !state.retired.includes(tipId) && !state.seen.includes(tipId)) {
      return tipId
    }
  }

  return null
}
