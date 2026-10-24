import { $hapticsMuted } from '@/store/haptics'

interface IntroAudioWindow extends Window {
  webkitAudioContext?: typeof AudioContext
}

interface IntroPad {
  setLevel: (level: number) => void
  stop: () => void
}

let audioContextInstance: AudioContext | null = null
let masterGainNode: GainNode | null = null

function getAudioContext(): AudioContext | null {
  if (globalThis.window === undefined) {
    return null
  }

  try {
    if (!audioContextInstance) {
      const audioWin: IntroAudioWindow = window
      const AudioConstructor = window.AudioContext || audioWin.webkitAudioContext

      if (!AudioConstructor) {
        return null
      }

      audioContextInstance = new AudioConstructor()
      masterGainNode = audioContextInstance.createGain()
      masterGainNode.gain.value = 0.55
      masterGainNode.connect(audioContextInstance.destination)
    }

    if (audioContextInstance.state === 'suspended') {
      void audioContextInstance.resume().catch(() => undefined)
    }

    return audioContextInstance
  } catch {
    return null
  }
}

function applyEnvelope(
  gain: GainNode,
  startTime: number,
  peakLevel: number,
  attackTime: number,
  decayTime: number
): void {
  gain.gain.setValueAtTime(0.0001, startTime)
  gain.gain.exponentialRampToValueAtTime(Math.max(peakLevel, 0.0002), startTime + attackTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + attackTime + decayTime)
}

export function startPad(): IntroPad {
  const context = getAudioContext()

  if (!context || !masterGainNode || $hapticsMuted.get()) {
    return { setLevel: () => undefined, stop: () => undefined }
  }

  const lowpassFilter = context.createBiquadFilter()
  lowpassFilter.type = 'lowpass'
  lowpassFilter.frequency.value = 440
  lowpassFilter.Q.value = 1.2

  const padGain = context.createGain()
  padGain.gain.setValueAtTime(0.0001, context.currentTime)
  padGain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 1.2)

  const chordFrequencies = [110, 164.81, 220, 329.63]
  const oscillators = chordFrequencies.map((frequency, index) => {
    const osc = context.createOscillator()
    osc.type = index % 2 === 0 ? 'sine' : 'triangle'
    osc.frequency.value = frequency
    osc.detune.value = (index - 1.5) * 4

    const subGain = context.createGain()
    subGain.gain.value = 0.25

    osc.connect(subGain)
    subGain.connect(lowpassFilter)
    osc.start()
    return osc
  })

  lowpassFilter.connect(padGain)
  padGain.connect(masterGainNode)

  return {
    setLevel: targetLevel => {
      if (context.state === 'closed') {
        return
      }
      padGain.gain.cancelScheduledValues(context.currentTime)
      padGain.gain.linearRampToValueAtTime(Math.max(0.0001, targetLevel), context.currentTime + 0.15)
    },
    stop: () => {
      try {
        padGain.gain.cancelScheduledValues(context.currentTime)
        padGain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.6)
        setTimeout(() => {
          oscillators.forEach(osc => {
            try {
              osc.stop()
              osc.disconnect()
            } catch {
              // Ignore stopped node
            }
          })
          padGain.disconnect()
          lowpassFilter.disconnect()
        }, 650)
      } catch {
        // Safe shutdown
      }
    }
  }
}

export function playTick(pitch = 1): void {
  const context = getAudioContext()
  if (!context || !masterGainNode || $hapticsMuted.get()) {
    return
  }

  const osc = context.createOscillator()
  const gain = context.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(587.33 * pitch, context.currentTime)
  osc.frequency.exponentialRampToValueAtTime(440 * pitch, context.currentTime + 0.12)

  applyEnvelope(gain, context.currentTime, 0.09, 0.004, 0.22)

  osc.connect(gain)
  gain.connect(masterGainNode)
  osc.start(context.currentTime)
  osc.stop(context.currentTime + 0.3)
}

export function playLatch(): void {
  const context = getAudioContext()
  if (!context || !masterGainNode || $hapticsMuted.get()) {
    return
  }

  const osc = context.createOscillator()
  const gain = context.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(440, context.currentTime)
  osc.frequency.exponentialRampToValueAtTime(880, context.currentTime + 0.08)

  applyEnvelope(gain, context.currentTime, 0.18, 0.005, 0.075)

  osc.connect(gain)
  gain.connect(masterGainNode)
  osc.start(context.currentTime)
  osc.stop(context.currentTime + 0.085)
}

export function playSwell(): void {
  const context = getAudioContext()
  if (!context || !masterGainNode || $hapticsMuted.get()) {
    return
  }

  const osc = context.createOscillator()
  const gain = context.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(220, context.currentTime)
  osc.frequency.exponentialRampToValueAtTime(440, context.currentTime + 0.4)

  applyEnvelope(gain, context.currentTime, 0.22, 0.15, 0.25)

  osc.connect(gain)
  gain.connect(masterGainNode)
  osc.start(context.currentTime)
  osc.stop(context.currentTime + 0.42)
}

export function playResolve(): void {
  const context = getAudioContext()
  if (!context || !masterGainNode || $hapticsMuted.get()) {
    return
  }

  const frequencies = [523.25, 659.25, 783.99]
  frequencies.forEach(freq => {
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq

    applyEnvelope(gain, context.currentTime, 0.12, 0.04, 0.8)

    osc.connect(gain)
    gain.connect(masterGainNode!)
    osc.start(context.currentTime)
    osc.stop(context.currentTime + 0.85)
  })
}
