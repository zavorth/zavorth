/**
 * Zavorth motion state.
 *
 * The surface a component is drawn on is in exactly one of three motion
 * states. Encoding the state as a data attribute keeps the decision in CSS,
 * where it belongs, and keeps components free of timing constants.
 */

/** The three motion states a Zavorth surface can be in. */
export type ZavorthMotionState = 'animating' | 'dragging' | 'steady';

/** Attribute that carries the motion state to CSS. */
export const ZAVORTH_MOTION_ATTRIBUTE = 'data-zv-motion';

export const ZAVORTH_MOTION_STATES = ['animating', 'dragging', 'steady'] as const;

/**
 * Builds the attributes that publish a motion state.
 *
 * The steady state is expressed by removing the attribute rather than by
 * writing `steady`, so a surface that never animates carries no motion
 * attribute at all.
 */
export function motionStateAttributes(state: ZavorthMotionState): Record<string, string> {
  if (state === 'steady') {
    return {};
  }
  return { [ZAVORTH_MOTION_ATTRIBUTE]: state };
}

/**
 * Reports whether the operator asked for reduced motion.
 *
 * Returns `false` when the host cannot answer, so a missing media-query API
 * never silently disables animation for an operator who did not ask for it.
 */
export function prefersReducedMotion(): boolean {
  if (typeof globalThis === 'undefined') {
    return false;
  }
  const view = globalThis as { matchMedia?: (query: string) => { matches: boolean } };
  if (typeof view.matchMedia !== 'function') {
    return false;
  }
  return view.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export {
  MotionCurves,
  lerpScalar,
  clampScalar,
  normalizedSegment,
  createCubicBezierSolver,
  SmoothCollapseCurve,
} from './curves';
export type { EasingFunction } from './curves';

export { SHEET_SPRING, SpringSimulation, TrackedScalar } from './spring';
export type { SpringParameters, TrackedScalarMode } from './spring';

export {
  getAudioContext,
  getMasterAudioGain,
  isAudioMuted,
  setAudioMuted,
  toggleAudioMuted,
  startPad,
  playTick,
  playSwell,
  playLatch,
  playResolve,
  playWakeSound,
  startThinkingSound,
  stopThinkingSound,
  isThinkingSoundActive,
  playCompletionSound,
  COMPLETION_SOUND_PRESETS,
  resolveCompletionSoundPreset,
  registerAudioObserver,
  dispatchAudioEvent,
} from './audio';
export type { IntroPad, CompletionSoundPreset, AudioDispatchEvent, AudioDispatchObserver } from './audio';

export {
  HAPTIC_INTENT_REGISTRY,
  isHapticsMuted,
  setHapticsMuted,
  toggleHapticsMuted,
  registerHapticChannel,
  getHapticChannel,
  triggerHaptic,
} from './haptics';
export type {
  HapticIntent,
  HapticPulse,
  HapticPattern,
  HapticTriggerOptions,
  HapticChannel,
} from './haptics';


