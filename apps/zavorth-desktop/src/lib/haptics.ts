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

interface HapticPulseProfile {
  options?: TriggerOptions
  pattern: HapticInput
}

const AIRY_TAP_PULSE = [{ duration: 16, intensity: 0.52 }]
const CRISP_TAP_PULSE = [{ duration: 10, intensity: 0.92 }]

const RESOLVED_SUCCESS_SEQUENCE = [
  { duration: 28, intensity: 0.5 },
  { delay: 42, duration: 30, intensity: 0.68 },
  { delay: 48, duration: 38, intensity: 0.86 }
]

const INTENT_CATALOG: Record<HapticIntent, HapticPulseProfile> = {
  cancel: {
    pattern: [
      { duration: 34, intensity: 0.72 },
      { delay: 54, duration: 26, intensity: 0.38 }
    ]
  },
  close: {
    pattern: [
      { duration: 22, intensity: 0.58 },
      { delay: 32, duration: 16, intensity: 0.34 }
    ]
  },
  crisp: { pattern: CRISP_TAP_PULSE },
  error: {
    pattern: [
      { duration: 34, intensity: 0.82 },
      { delay: 42, duration: 34, intensity: 0.72 },
      { delay: 58, duration: 44, intensity: 0.86 }
    ]
  },
  open: {
    pattern: [
      { duration: 18, intensity: 0.42 },
      { delay: 36, duration: 22, intensity: 0.66 }
    ]
  },
  selection: { pattern: AIRY_TAP_PULSE },
  streamDone: { pattern: RESOLVED_SUCCESS_SEQUENCE },
  streamStart: { pattern: [{ duration: 10, intensity: 0.32 }] },
  submit: {
    pattern: [
      { duration: 24, intensity: 0.58 },
      { delay: 48, duration: 36, intensity: 0.82 }
    ]
  },
  success: { pattern: RESOLVED_SUCCESS_SEQUENCE },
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

class HapticDispatcher {
  private activeTrigger: HapticTrigger | null = null
  private previousSelectionTimestamp = 0
  private executionTimestamps: number[] = []

  private readonly throttleIntervalMs = 50
  private readonly rateWindowPeriodMs = 1000
  private readonly maxDispatchesPerWindow = 5

  public register(trigger: HapticTrigger | null): void {
    this.activeTrigger = trigger
  }

  public dispatch(intent: HapticIntent = 'selection'): void {
    if ($hapticsMuted.get() || !this.activeTrigger) {
      return
    }

    const currentMoment = performance.now()

    if (intent === 'selection') {
      if (currentMoment - this.previousSelectionTimestamp < this.throttleIntervalMs) {
        return
      }
      this.previousSelectionTimestamp = currentMoment
    }

    this.executionTimestamps = this.executionTimestamps.filter(
      recordedMoment => currentMoment - recordedMoment < this.rateWindowPeriodMs
    )

    if (this.executionTimestamps.length >= this.maxDispatchesPerWindow) {
      return
    }

    this.executionTimestamps.push(currentMoment)

    const profile = INTENT_CATALOG[intent]
    void this.activeTrigger(profile.pattern, profile.options)?.catch(() => undefined)
  }
}

const dispatcher = new HapticDispatcher()

export function registerHapticTrigger(trigger: HapticTrigger | null): void {
  dispatcher.register(trigger)
}

export function triggerHaptic(intent: HapticIntent = 'selection'): void {
  dispatcher.dispatch(intent)
}
