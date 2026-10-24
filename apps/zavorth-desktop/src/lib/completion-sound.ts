/**
 * Zavorth Turn Completion Sound Synthesis Bank.
 * Procedural WebAudio sound cues indicating agent turn conclusion and system notifications.
 */

import { getAudioContext } from '@/lib/audio-context'
import { ownsAmbientCue } from '@/store/ambient'
import { $completionSoundVariantId, resolveCompletionSoundVariantId } from '@/store/completion-sound'
import { $hapticsMuted } from '@/store/haptics'

type OscType = OscillatorType

interface ToneSpec {
  attack?: number
  dur: number
  freq: number
  gain?: number
  start?: number
  type?: OscType
}

interface PluckSpec {
  attack?: number
  decay: number
  freqFrom: number
  freqTo: number
  gain: number
  glide?: number
  start?: number
}

interface BloomSpec {
  attack: number
  decay: number
  detune?: number
  freq: number
  freqTo?: number
  gain: number
  hold?: number
  start?: number
  type?: OscType
}

interface AirPuffSpec {
  decay: number
  freq: number
  gain: number
  q?: number
  start?: number
}

interface WhooshSpec {
  decay: number
  freqFrom: number
  freqTo: number
  gain: number
  q?: number
  start?: number
}

interface SweepSpec {
  attack?: number
  decay: number
  freqFrom: number
  freqTo: number
  gain: number
  start?: number
  type?: OscType
}

function synthesizeToneVoice(ac: AudioContext, masterBus: GainNode, t0: number, spec: ToneSpec): void {
  const osc = ac.createOscillator()
  const envelope = ac.createGain()
  const startTime = t0 + (spec.start ?? 0)
  const peakGain = spec.gain ?? 0.5
  const attackDuration = spec.attack ?? 0.006
  const endTime = startTime + spec.dur

  osc.type = spec.type ?? 'sine'
  osc.frequency.setValueAtTime(spec.freq, startTime)

  envelope.gain.setValueAtTime(0.0001, startTime)
  envelope.gain.exponentialRampToValueAtTime(Math.max(peakGain, 0.0002), startTime + attackDuration)
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime)

  osc.connect(envelope)
  envelope.connect(masterBus)
  osc.start(startTime)
  osc.stop(endTime + 0.02)
}

function synthesizePluckVoice(ac: AudioContext, masterBus: GainNode, t0: number, spec: PluckSpec): void {
  const osc = ac.createOscillator()
  const envelope = ac.createGain()
  const startTime = t0 + (spec.start ?? 0)
  const attackDuration = spec.attack ?? 0.004
  const glideDuration = spec.glide ?? 0.16
  const endTime = startTime + spec.decay

  osc.type = 'triangle'
  osc.frequency.setValueAtTime(spec.freqFrom, startTime)
  osc.frequency.exponentialRampToValueAtTime(spec.freqTo, startTime + glideDuration)

  envelope.gain.setValueAtTime(0.0001, startTime)
  envelope.gain.exponentialRampToValueAtTime(Math.max(spec.gain, 0.0002), startTime + attackDuration)
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime)

  osc.connect(envelope)
  envelope.connect(masterBus)
  osc.start(startTime)
  osc.stop(endTime + 0.02)
}

function synthesizeBloomVoice(ac: AudioContext, masterBus: GainNode, t0: number, spec: BloomSpec): void {
  const osc = ac.createOscillator()
  const envelope = ac.createGain()
  const startTime = t0 + (spec.start ?? 0)
  const holdDuration = spec.hold ?? 0.08
  const endTime = startTime + spec.attack + holdDuration + spec.decay

  osc.type = spec.type ?? 'sine'
  osc.frequency.setValueAtTime(spec.freq, startTime)

  if (spec.freqTo) {
    osc.frequency.exponentialRampToValueAtTime(spec.freqTo, startTime + spec.attack + holdDuration * 0.6)
  }

  osc.detune.setValueAtTime(spec.detune ?? 0, startTime)

  envelope.gain.setValueAtTime(0.0001, startTime)
  envelope.gain.exponentialRampToValueAtTime(Math.max(spec.gain, 0.0002), startTime + spec.attack)
  envelope.gain.setValueAtTime(Math.max(spec.gain, 0.0002), startTime + spec.attack + holdDuration)
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime)

  osc.connect(envelope)
  envelope.connect(masterBus)
  osc.start(startTime)
  osc.stop(endTime + 0.02)
}

function generateNoiseBuffer(ac: AudioContext, lengthSeconds: number): AudioBufferSourceNode {
  const bufferLength = Math.floor(ac.sampleRate * lengthSeconds)
  const noiseBuf = ac.createBuffer(1, bufferLength, ac.sampleRate)
  const channelData = noiseBuf.getChannelData(0)

  for (let idx = 0; idx < bufferLength; idx += 1) {
    channelData[idx] = Math.random() * 2 - 1
  }

  const srcNode = ac.createBufferSource()
  srcNode.buffer = noiseBuf
  return srcNode
}

function synthesizeAirPuff(ac: AudioContext, masterBus: GainNode, t0: number, spec: AirPuffSpec): void {
  const noise = generateNoiseBuffer(ac, 0.12)
  const filter = ac.createBiquadFilter()
  const envelope = ac.createGain()
  const startTime = t0 + (spec.start ?? 0)
  const endTime = startTime + spec.decay

  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(spec.freq, startTime)
  filter.Q.setValueAtTime(spec.q ?? 1.2, startTime)

  envelope.gain.setValueAtTime(0.0001, startTime)
  envelope.gain.exponentialRampToValueAtTime(Math.max(spec.gain, 0.0002), startTime + 0.018)
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime)

  noise.connect(filter)
  filter.connect(envelope)
  envelope.connect(masterBus)
  noise.start(startTime)
  noise.stop(endTime + 0.02)
}

function synthesizeWhoosh(ac: AudioContext, masterBus: GainNode, t0: number, spec: WhooshSpec): void {
  const noise = generateNoiseBuffer(ac, 0.4)
  const filter = ac.createBiquadFilter()
  const envelope = ac.createGain()
  const startTime = t0 + (spec.start ?? 0)
  const endTime = startTime + spec.decay

  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(spec.freqFrom, startTime)
  filter.frequency.exponentialRampToValueAtTime(spec.freqTo, endTime)
  filter.Q.setValueAtTime(spec.q ?? 0.8, startTime)

  envelope.gain.setValueAtTime(0.0001, startTime)
  envelope.gain.exponentialRampToValueAtTime(Math.max(spec.gain, 0.0002), startTime + 0.03)
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime)

  noise.connect(filter)
  filter.connect(envelope)
  envelope.connect(masterBus)
  noise.start(startTime)
  noise.stop(endTime + 0.02)
}

function synthesizeSweep(ac: AudioContext, masterBus: GainNode, t0: number, spec: SweepSpec): void {
  const osc = ac.createOscillator()
  const envelope = ac.createGain()
  const startTime = t0 + (spec.start ?? 0)
  const attackDuration = spec.attack ?? 0.003
  const endTime = startTime + spec.decay

  osc.type = spec.type ?? 'triangle'
  osc.frequency.setValueAtTime(spec.freqFrom, startTime)
  osc.frequency.exponentialRampToValueAtTime(spec.freqTo, endTime - 0.02)

  envelope.gain.setValueAtTime(0.0001, startTime)
  envelope.gain.exponentialRampToValueAtTime(Math.max(spec.gain, 0.0002), startTime + attackDuration)
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime)

  osc.connect(envelope)
  envelope.connect(masterBus)
  osc.start(startTime)
  osc.stop(endTime + 0.02)
}

let cachedReverbBuffer: AudioBuffer | null = null

function buildRoomConvolver(ac: AudioContext): ConvolverNode {
  if (!cachedReverbBuffer) {
    const reverbDuration = 1.6
    const sampleCount = Math.floor(ac.sampleRate * reverbDuration)
    cachedReverbBuffer = ac.createBuffer(2, sampleCount, ac.sampleRate)

    for (let ch = 0; ch < 2; ch += 1) {
      const channelArray = cachedReverbBuffer.getChannelData(ch)
      for (let i = 0; i < sampleCount; i += 1) {
        channelArray[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount) ** 2.6
      }
    }
  }

  const convolver = ac.createConvolver()
  convolver.buffer = cachedReverbBuffer
  return convolver
}

export interface CompletionSoundVariant {
  id: number
  name: string
  play: (ac: AudioContext, master: GainNode, t0: number) => void
}

const A2 = 110
const A3 = 220
const A4 = 440
const A5 = 880
const B5 = 987.77
const C3 = 130.81
const C4 = 261.63
const E4 = 329.63
const E5 = 659.25
const E6 = 1318.51
const G4 = 392
const G5 = 783.99
const C5 = 523.25
const C6 = 1046.5

export const COMPLETION_SOUND_VARIANTS: readonly CompletionSoundVariant[] = [
  {
    id: 1,
    name: 'Two-note comfort',
    play: (ac, master, t0) => {
      synthesizeToneVoice(ac, master, t0, { freq: E4, dur: 0.22, gain: 0.05, attack: 0.03, type: 'sine' })
      synthesizeToneVoice(ac, master, t0 + 0.08, { freq: C4, dur: 0.52, gain: 0.07, attack: 0.08, type: 'sine' })
      synthesizeToneVoice(ac, master, t0 + 0.08, { freq: C3, dur: 0.46, gain: 0.02, attack: 0.1, type: 'sine' })
    }
  },
  {
    id: 2,
    name: 'Glass ping',
    play: (ac, master, t0) => {
      synthesizeToneVoice(ac, master, t0, { freq: C6, dur: 0.55, gain: 0.032, attack: 0.002, type: 'sine' })
      synthesizeToneVoice(ac, master, t0 + 0.01, { freq: E5, dur: 0.42, gain: 0.018, attack: 0.004, type: 'sine' })
      synthesizeAirPuff(ac, master, t0, { freq: 3200, gain: 0.004, decay: 0.1, q: 1.4 })
    }
  },
  {
    id: 3,
    name: 'Soft marimba',
    play: (ac, master, t0) => {
      synthesizePluckVoice(ac, master, t0, { freqFrom: E5, freqTo: G5, gain: 0.03, decay: 0.14, glide: 0.08 })
      synthesizeBloomVoice(ac, master, t0 + 0.04, { freq: C5, gain: 0.028, attack: 0.08, hold: 0.04, decay: 0.62 })
      synthesizeBloomVoice(ac, master, t0 + 0.06, { freq: G4, gain: 0.014, attack: 0.12, hold: 0.06, decay: 0.55 })
    }
  },
  {
    id: 4,
    name: 'Tri-tone message',
    play: (ac, master, t0) => {
      synthesizeToneVoice(ac, master, t0, { freq: C6, dur: 0.14, gain: 0.045, attack: 0.004, type: 'sine' })
      synthesizeToneVoice(ac, master, t0 + 0.1, { freq: A5, dur: 0.16, gain: 0.04, attack: 0.004, type: 'sine' })
      synthesizeToneVoice(ac, master, t0 + 0.2, { freq: G5, dur: 0.22, gain: 0.035, attack: 0.006, type: 'sine' })
    }
  },
  {
    id: 5,
    name: 'Airy whoosh',
    play: (ac, master, t0) => {
      synthesizeWhoosh(ac, master, t0, { freqFrom: 4200, freqTo: 900, gain: 0.022, decay: 0.28, q: 0.7 })
      synthesizeToneVoice(ac, master, t0 + 0.12, { freq: A5, dur: 0.35, gain: 0.02, attack: 0.02, type: 'sine' })
    }
  },
  {
    id: 6,
    name: 'Discovery cluster',
    play: (ac, master, t0) => {
      const clusterDetunes = [-14, -5, 0, 7, 12]
      clusterDetunes.forEach((detune, idx) => {
        synthesizeBloomVoice(ac, master, t0 + idx * 0.03, {
          freq: A3,
          gain: 0.012,
          attack: 0.38,
          hold: 0.12,
          decay: 1.05,
          detune
        })
      })
      synthesizeBloomVoice(ac, master, t0 + 0.1, { freq: E4, gain: 0.008, attack: 0.45, hold: 0.08, decay: 0.9, detune: 3 })
    }
  },
  {
    id: 7,
    name: 'Systems online',
    play: (ac, master, t0) => {
      synthesizeToneVoice(ac, master, t0, { freq: C5, dur: 0.16, gain: 0.04, attack: 0.006, type: 'sine' })
      synthesizeToneVoice(ac, master, t0 + 0.09, { freq: G5, dur: 0.28, gain: 0.042, attack: 0.008, type: 'sine' })
      synthesizeToneVoice(ac, master, t0 + 0.09, { freq: C4, dur: 0.24, gain: 0.012, attack: 0.01, type: 'sine' })
    }
  },
  {
    id: 8,
    name: 'IBM terminal',
    play: (ac, master, t0) => {
      synthesizeToneVoice(ac, master, t0, { freq: B5, dur: 0.12, gain: 0.038, attack: 0.002, type: 'square' })
      synthesizeToneVoice(ac, master, t0 + 0.14, { freq: E5, dur: 0.1, gain: 0.028, attack: 0.002, type: 'square' })
    }
  },
  {
    id: 9,
    name: 'Modem chirp',
    play: (ac, master, t0) => {
      synthesizeSweep(ac, master, t0, { freqFrom: 320, freqTo: 2200, gain: 0.024, decay: 0.16, type: 'triangle' })
      synthesizeSweep(ac, master, t0 + 0.1, { freqFrom: 480, freqTo: 1400, gain: 0.014, decay: 0.12, type: 'sine' })
    }
  },
  {
    id: 10,
    name: 'Wind chimes',
    play: (ac, master, t0) => {
      const chimes = [G5, C6, E5, A5]
      chimes.forEach((f, idx) => {
        synthesizeToneVoice(ac, master, t0 + idx * 0.13, {
          freq: f,
          dur: 0.72,
          gain: 0.028 - idx * 0.003,
          attack: 0.003,
          type: 'sine'
        })
      })
    }
  },
  {
    id: 11,
    name: 'Singing bowl',
    play: (ac, master, t0) => {
      synthesizeBloomVoice(ac, master, t0, { freq: A3, gain: 0.022, attack: 0.58, hold: 0.16, decay: 1.35 })
      synthesizeBloomVoice(ac, master, t0 + 0.08, { freq: E4, gain: 0.01, attack: 0.62, hold: 0.12, decay: 1.2, detune: 4 })
      synthesizeBloomVoice(ac, master, t0 + 0.14, { freq: A4, gain: 0.006, attack: 0.68, hold: 0.08, decay: 1.05, detune: -3 })
    }
  },
  {
    id: 12,
    name: 'Harp lift',
    play: (ac, master, t0) => {
      const notes = [C5, E5, G5, C6]
      notes.forEach((f, idx) => {
        synthesizeToneVoice(ac, master, t0 + idx * 0.075, {
          freq: f,
          dur: 0.38,
          gain: 0.034 - idx * 0.004,
          attack: 0.012,
          type: 'sine'
        })
      })
      synthesizeBloomVoice(ac, master, t0 + 0.2, { freq: C4, gain: 0.01, attack: 0.18, hold: 0.06, decay: 0.7 })
    }
  },
  {
    id: 13,
    name: 'Sonar ping',
    play: (ac, master, t0) => {
      synthesizeToneVoice(ac, master, t0, { freq: A2, dur: 0.95, gain: 0.036, attack: 0.008, type: 'sine' })
      synthesizeToneVoice(ac, master, t0 + 0.42, { freq: A3, dur: 0.55, gain: 0.014, attack: 0.01, type: 'sine' })
      synthesizeAirPuff(ac, master, t0, { freq: 600, gain: 0.005, decay: 0.2, q: 0.5 })
    }
  },
  {
    id: 14,
    name: 'Music box',
    play: (ac, master, t0) => {
      const notes = [E6, C6, G5, E5]
      notes.forEach((f, idx) => {
        synthesizePluckVoice(ac, master, t0 + idx * 0.09, {
          freqFrom: f,
          freqTo: f * 0.998,
          gain: 0.02 - idx * 0.002,
          decay: 0.2,
          glide: 0.06
        })
      })
    }
  }
] as const

function executeSoundVariant(variantId: number): void {
  const targetVariant = COMPLETION_SOUND_VARIANTS.find(v => v.id === variantId)
  if (!targetVariant) return

  const audioContext = getAudioContext()
  if (!audioContext) return

  const masterGain = audioContext.createGain()
  const lowPassFilter = audioContext.createBiquadFilter()
  lowPassFilter.type = 'lowpass'
  lowPassFilter.frequency.setValueAtTime(3800, audioContext.currentTime)
  lowPassFilter.Q.setValueAtTime(0.32, audioContext.currentTime)
  masterGain.gain.setValueAtTime(0.48, audioContext.currentTime)
  masterGain.connect(lowPassFilter)

  const dryGain = audioContext.createGain()
  dryGain.gain.setValueAtTime(0.88, audioContext.currentTime)
  lowPassFilter.connect(dryGain)
  dryGain.connect(audioContext.destination)

  const convolver = buildRoomConvolver(audioContext)
  const wetGain = audioContext.createGain()
  wetGain.gain.setValueAtTime(0.34, audioContext.currentTime)
  lowPassFilter.connect(convolver)
  convolver.connect(wetGain)
  wetGain.connect(audioContext.destination)

  targetVariant.play(audioContext, masterGain, audioContext.currentTime + 0.01)
}

export function previewCompletionSound(variantId?: number): void {
  executeSoundVariant(resolveCompletionSoundVariantId(variantId ?? $completionSoundVariantId.get()))
}

export function playCompletionSound(dedupeKey?: string): void {
  if ($hapticsMuted.get()) return

  const trigger = () => executeSoundVariant($completionSoundVariantId.get())
  if (!dedupeKey) {
    return trigger()
  }

  void ownsAmbientCue(`sound:${dedupeKey}`).then(owns => {
    if (owns) trigger()
  })
}
