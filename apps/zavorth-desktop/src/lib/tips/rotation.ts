export interface TipRotationState {
  readonly lastShownId: null | string;
  readonly retired: readonly string[];
  readonly seen: readonly string[];
}

/**
 * The next tip on the lap.
 *
 * The walk is one lap: a tip that was shown (timer or close) is as finished as
 * one that was retired, so the rotation never repeats itself. `available`
 * narrows the lap to tips whose anchor exists right now; a due tick with
 * nothing on screen to point at passes instead of burning a tip.
 */
export function nextTip(
  order: readonly string[],
  available: readonly string[],
  state: TipRotationState,
): null | string {
  const startIndex = state.lastShownId == null ? -1 : order.indexOf(state.lastShownId);

  for (let step = 1; step <= order.length; step += 1) {
    const tipId = order[(startIndex + step + order.length) % order.length];
    if (available.includes(tipId) && !state.retired.includes(tipId) && !state.seen.includes(tipId)) {
      return tipId;
    }
  }

  return null;
}
