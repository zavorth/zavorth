import { getAudioContext } from '@/lib/audio-context'
import { $hapticsMuted } from '@/store/haptics'
import { $thinkingSoundEnabled } from '@/store/voice-prefs'

class ThinkingSoundSynthesizer {
  private activeTimerId: number | null = null
  private cycleStep = 0

  private readonly PITCH_A_HZ = 392.0
  private readonly PITCH_B_HZ = 329.63

  private synthesizeBubbleImpulse(audioContext: AudioContext, baseFrequency: number): void {
    const startTime = audioContext.currentTime + 0.01
    const pulseDurationSeconds = 0.16
    const oscillatorNode = audioContext.createOscillator()
    const gainEnvelopeNode = audioContext.createGain()

    oscillatorNode.type = 'sine'
    oscillatorNode.frequency.setValueAtTime(baseFrequency, startTime)
    oscillatorNode.frequency.exponentialRampToValueAtTime(baseFrequency * 0.72, startTime + pulseDurationSeconds)

    gainEnvelopeNode.gain.setValueAtTime(0.0001, startTime)
    gainEnvelopeNode.gain.exponentialRampToValueAtTime(0.08, startTime + 0.02)
    gainEnvelopeNode.gain.exponentialRampToValueAtTime(0.0001, startTime + pulseDurationSeconds)

    oscillatorNode.connect(gainEnvelopeNode)
    gainEnvelopeNode.connect(audioContext.destination)

    oscillatorNode.start(startTime)
    oscillatorNode.stop(startTime + pulseDurationSeconds + 0.02)
  }

  public isActive(): boolean {
    return this.activeTimerId !== null
  }

  public start(): void {
    if (this.activeTimerId !== null || !$thinkingSoundEnabled.get()) {
      return
    }

    const scheduleNextIteration = (): void => {
      if (!$hapticsMuted.get()) {
        const audioContext = getAudioContext()
        if (audioContext) {
          try {
            const frequency = this.cycleStep % 2 === 0 ? this.PITCH_A_HZ : this.PITCH_B_HZ
            this.synthesizeBubbleImpulse(audioContext, frequency)
          } catch {
            // Audio context failure gracefully degraded
          }
        }
      }

      this.cycleStep += 1
      const jitteredIntervalMs = 800 + Math.random() * 400
      this.activeTimerId = window.setTimeout(scheduleNextIteration, jitteredIntervalMs)
    }

    this.activeTimerId = window.setTimeout(scheduleNextIteration, 400)
  }

  public stop(): void {
    if (this.activeTimerId !== null) {
      window.clearTimeout(this.activeTimerId)
      this.activeTimerId = null
    }
  }
}

const synthesizer = new ThinkingSoundSynthesizer()

export function isThinkingSoundActive(): boolean {
  return synthesizer.isActive()
}

export function startThinkingSound(): void {
  synthesizer.start()
}

export function stopThinkingSound(): void {
  synthesizer.stop()
}
