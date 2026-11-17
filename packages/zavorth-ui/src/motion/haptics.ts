/**
 * Sensory Haptic Intent Registry and Dispatch Engine for Zavorth Surfaces.
 *
 * Provides a clean adapter boundary for physical tactile feedback across desktop,
 * mobile, and web runtimes. Haptics are enabled by default and dispatch through
 * an injected channel with built-in rate limiting and selection debouncing.
 */

export type HapticIntent =
  | 'cancel'
  | 'close'
  | 'crisp'
  | 'error'
  | 'open'
  | 'selection'
  | 'streamDone'
  | 'streamStart'
  | 'submit'
  | 'success'
  | 'tap'
  | 'warning';

export interface HapticPulse {
  readonly duration: number;
  readonly intensity?: number;
  readonly delay?: number;
}

export type HapticPattern = readonly HapticPulse[];

export interface HapticTriggerOptions {
  readonly intent?: HapticIntent;
  readonly [key: string]: unknown;
}

export type HapticChannel = (
  pattern: HapticPattern,
  options?: HapticTriggerOptions,
) => Promise<void> | void;

const SELECTION_PATTERN: HapticPattern = [{ duration: 16, intensity: 0.52 }];
const CRISP_PATTERN: HapticPattern = [{ duration: 10, intensity: 0.92 }];
const AFFIRMATIVE_PATTERN: HapticPattern = [
  { duration: 28, intensity: 0.5 },
  { delay: 42, duration: 30, intensity: 0.68 },
  { delay: 48, duration: 38, intensity: 0.86 },
];
const ENTER_PATTERN: HapticPattern = [
  { duration: 18, intensity: 0.42 },
  { delay: 36, duration: 22, intensity: 0.66 },
];
const EXIT_PATTERN: HapticPattern = [
  { duration: 22, intensity: 0.58 },
  { delay: 32, duration: 16, intensity: 0.34 },
];

export const HAPTIC_INTENT_REGISTRY: Readonly<Record<HapticIntent, HapticPattern>> = {
  cancel: [
    { duration: 34, intensity: 0.72 },
    { delay: 54, duration: 26, intensity: 0.38 },
  ],
  close: EXIT_PATTERN,
  crisp: CRISP_PATTERN,
  error: [
    { duration: 34, intensity: 0.82 },
    { delay: 42, duration: 34, intensity: 0.72 },
    { delay: 58, duration: 44, intensity: 0.86 },
  ],
  open: ENTER_PATTERN,
  selection: SELECTION_PATTERN,
  streamDone: AFFIRMATIVE_PATTERN,
  streamStart: [{ duration: 10, intensity: 0.32 }],
  submit: [
    { duration: 24, intensity: 0.58 },
    { delay: 48, duration: 36, intensity: 0.82 },
  ],
  success: AFFIRMATIVE_PATTERN,
  tap: [
    { duration: 14, intensity: 0.58 },
    { delay: 30, duration: 12, intensity: 0.42 },
  ],
  warning: [
    { duration: 34, intensity: 0.64 },
    { delay: 84, duration: 42, intensity: 0.5 },
  ],
};

let activeChannel: HapticChannel | null = null;
let hapticsMuted = false; // Enabled by default
let lastSelectionTimestamp = 0;
const RATE_WINDOW_MS = 1000;
const MAX_RATE_PER_WINDOW = 5;
let dispatchHistory: number[] = [];

/**
 * Returns whether haptic feedback is globally muted.
 */
export function isHapticsMuted(): boolean {
  return hapticsMuted;
}

/**
 * Sets the global haptics mute state.
 */
export function setHapticsMuted(muted: boolean): void {
  hapticsMuted = muted;
}

/**
 * Toggles the global haptics mute state.
 */
export function toggleHapticsMuted(): boolean {
  hapticsMuted = !hapticsMuted;
  return hapticsMuted;
}

/**
 * Registers an external platform haptic channel (e.g. navigator.vibrate, native bridge).
 * Passing null removes the active channel and safely silences dispatching.
 */
export function registerHapticChannel(channel: HapticChannel | null): void {
  activeChannel = channel;
}

/**
 * Returns the currently active injected haptic channel, or null if none registered.
 */
export function getHapticChannel(): HapticChannel | null {
  return activeChannel;
}

/**
 * Triggers a sensory haptic vibration pattern for a given intent.
 * Evaluates rate limits (max 5 per second) and selection debouncing (50ms).
 */
export function triggerHaptic(
  intent: HapticIntent = 'selection',
  options?: HapticTriggerOptions,
): void {
  if (hapticsMuted || !activeChannel) {
    return;
  }

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (intent === 'selection') {
    if (now - lastSelectionTimestamp < 50) {
      return;
    }
    lastSelectionTimestamp = now;
  }

  dispatchHistory = dispatchHistory.filter((t) => now - t < RATE_WINDOW_MS);
  if (dispatchHistory.length >= MAX_RATE_PER_WINDOW) {
    return;
  }

  dispatchHistory.push(now);

  const pattern = HAPTIC_INTENT_REGISTRY[intent] ?? SELECTION_PATTERN;
  try {
    const outcome = activeChannel(pattern, { ...options, intent });
    if (outcome && typeof outcome.catch === 'function') {
      outcome.catch(() => undefined);
    }
  } catch {
    // Suppress external channel errors
  }
}

/**
 * For testing purposes: resets dispatch rate tracking and registered channel.
 */
export function resetHapticsForTesting(): void {
  activeChannel = null;
  hapticsMuted = false;
  lastSelectionTimestamp = 0;
  dispatchHistory = [];
}
