import { getAudioContext } from '@/lib/audio-context'
import { $hapticsMuted } from '@/store/haptics'
import { $thinkingSoundEnabled } from '@/store/voice-prefs'

let audioTimerHandle: number | null = null
let soundIteration = 0

function emitGentleTone(context: AudioContext, frequencyHz: number): void {
  const startTime = context.currentTime + 0.01
  const noteDuration = 0.16
  const oscillator = context.createOscillator()
  const gainNode = context.createGain()

  oscillator.type = 'sine'
  oscillator.frequency.setValueAtTime(frequencyHz, startTime)
  oscillator.frequency.exponentialRampToValueAtTime(frequencyHz * 0.72, startTime + noteDuration)

  gainNode.gain.setValueAtTime(0.0001, startTime)
  gainNode.gain.exponentialRampToValueAtTime(0.08, startTime + 0.02)
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + noteDuration)

  oscillator.connect(gainNode)
  gainNode.connect(context.destination)
  oscillator.start(startTime)
  oscillator.stop(startTime + noteDuration + 0.02)
}

export function isThinkingSoundActive(): boolean {
  return audioTimerHandle !== null
}

export function startThinkingSound(): void {
  if (audioTimerHandle !== null || !$thinkingSoundEnabled.get()) {
    return
  }

  const triggerNextTone = () => {
    if ($hapticsMuted.get() === false) {
      const audioCtx = getAudioContext()
      if (audioCtx) {
        try {
          const pitch = soundIteration % 2 === 0 ? 392 : 329.6
          emitGentleTone(audioCtx, pitch)
        } catch {
          // Keep loop non-crashing if WebAudio fails
        }
      }
    }

    soundIteration += 1
    const randomInterval = 800 + Math.random() * 400
    audioTimerHandle = window.setTimeout(triggerNextTone, randomInterval)
  }

  audioTimerHandle = window.setTimeout(triggerNextTone, 400)
}

export function stopThinkingSound(): void {
  if (audioTimerHandle !== null) {
    window.clearTimeout(audioTimerHandle)
    audioTimerHandle = null
  }
}
