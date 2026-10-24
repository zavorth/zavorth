export interface TipRotationState {
  lastShownId: null | string
  retired: readonly string[]
  seen: readonly string[]
}

export function nextTip(
  order: readonly string[],
  available: readonly string[],
  state: TipRotationState
): null | string {
  const initialOffset = state.lastShownId == null ? -1 : order.indexOf(state.lastShownId)

  for (let step = 1; step <= order.length; step += 1) {
    const candidateTipId = order[(initialOffset + step + order.length) % order.length]
    const isCandidateAvailable = available.includes(candidateTipId)
    const isRetired = state.retired.includes(candidateTipId)
    const hasBeenSeen = state.seen.includes(candidateTipId)

    if (isCandidateAvailable && !isRetired && !hasBeenSeen) {
      return candidateTipId
    }
  }

  return null
}
