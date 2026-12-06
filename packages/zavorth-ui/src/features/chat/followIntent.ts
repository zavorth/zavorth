export type FollowPauseReason = 'user-scroll' | 'selection';

export interface FollowIntentState {
  readonly following: boolean;
  readonly pauseReason: FollowPauseReason | null;
}

export const FOLLOW_RESUME_THRESHOLD_PX = 80;
export const TURN_STREAM_HOLD_MS = 3000;

/** Creates the initial auto-follow state anchored to the bottom of the transcript. */
export function createFollowIntentState(): FollowIntentState {
  return {
    following: true,
    pauseReason: null,
  };
}

/** Pauses auto-follow only when caused by explicit user input or text selection. */
export function pauseFollowOnUserInput(
  state: FollowIntentState,
  reason: FollowPauseReason,
): FollowIntentState {
  if (!state.following && state.pauseReason === reason) {
    return state;
  }
  return {
    following: false,
    pauseReason: reason,
  };
}

/** Updates auto-follow from scroll geometry without breaking follow on layout growth. */
export function reconcileFollowOnScroll(
  state: FollowIntentState,
  distanceToBottomPx: number,
  thresholdPx: number = FOLLOW_RESUME_THRESHOLD_PX,
): FollowIntentState {
  if (distanceToBottomPx <= thresholdPx) {
    if (state.following && state.pauseReason === null) {
      return state;
    }
    return {
      following: true,
      pauseReason: null,
    };
  }
  return state;
}

/** Explicitly resumes auto-follow when the user clicks Jump to Bottom or sends a turn. */
export function resumeFollowIntent(): FollowIntentState {
  return {
    following: true,
    pauseReason: null,
  };
}
