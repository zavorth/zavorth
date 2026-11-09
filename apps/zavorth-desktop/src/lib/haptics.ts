import type { HapticInput, TriggerOptions } from 'web-haptics'
import { $hapticsMuted } from '@/store/haptics'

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
  | 'warning'

interface HapticPreset {
  options?: TriggerOptions
  pattern: HapticInput
}

const AIRY_SELECTION = [{ duration: 16, intensity: 0.52 }]
const CRISP_SELECTION = [{ duration: 10, intensity: 0.92 }]

const AFFIRMATIVE_CHIME = [
  { duration: 28, intensity: 0.5 },
  { delay: 42, duration: 30, intensity: 0.68 },
  { delay: 48, duration: 38, intensity: 0.86 }
]

const SMOOTH_ENTER = [
  { duration: 18, intensity: 0.42 },
  { delay: 36, duration: 22, intensity: 0.66 }
]

const SMOOTH_EXIT = [
  { duration: 22, intensity: 0.58 },
  { delay: 32, duration: 16, intensity: 0.34 }
]

const HAPTIC_INTENT_REGISTRY: Record<HapticIntent, HapticPreset> = {
  cancel: {
    pattern: [
      { duration: 34, intensity: 0.72 },
      { delay: 54, duration: 26, intensity: 0.38 }
    ]
  },
  close: { pattern: SMOOTH_EXIT },
  crisp: { pattern: CRISP_SELECTION },
  error: {
    pattern: [
      { duration: 34, intensity: 0.82 },
      { delay: 42, duration: 34, intensity: 0.72 },
      { delay: 58, duration: 44, intensity: 0.86 }
    ]
  },
  open: { pattern: SMOOTH_ENTER },
  selection: { pattern: AIRY_SELECTION },
  streamDone: { pattern: AFFIRMATIVE_CHIME },
  streamStart: { pattern: [{ duration: 10, intensity: 0.32 }] },
  submit: {
    pattern: [
      { duration: 24, intensity: 0.58 },
      { delay: 48, duration: 36, intensity: 0.82 }
    ]
  },
  success: { pattern: AFFIRMATIVE_CHIME },
  tap: {
    pattern: [
      { duration: 14, intensity: 0.58 },
      { delay: 30, duration: 12, intensity: 0.42 }
    ]
  },
  warning: {
    pattern: [
      { duration: 34, intensity: 0.64 },
      { delay: 84, duration: 42, intensity: 0.5 }
    ]
  }
}

export type HapticTrigger = (input?: HapticInput, options?: TriggerOptions) => Promise<void> | undefined

let activeTriggerFunction: HapticTrigger | null = null
let previousSelectionEpoch = 0

const RATE_WINDOW_MS = 1000
const MAX_RATE_PER_WINDOW = 5
let triggerHistoryTimes: number[] = []

export function registerHapticTrigger(trigger: HapticTrigger | null): void {
  activeTriggerFunction = trigger
}

export function triggerHaptic(intent: HapticIntent = 'selection'): void {
  if ($hapticsMuted.get() || !activeTriggerFunction) {
    return
  }

  const currentEpoch = performance.now()

  if (intent === 'selection') {
    if (currentEpoch - previousSelectionEpoch < 50) {
      return
    }
    previousSelectionEpoch = currentEpoch
  }

  triggerHistoryTimes = triggerHistoryTimes.filter(t => currentEpoch - t < RATE_WINDOW_MS)

  if (triggerHistoryTimes.length >= MAX_RATE_PER_WINDOW) {
    return
  }

  triggerHistoryTimes.push(currentEpoch)

  const preset = HAPTIC_INTENT_REGISTRY[intent]
  void activeTriggerFunction(preset.pattern, preset.options)?.catch(() => undefined)
}
