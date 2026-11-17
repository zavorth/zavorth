/**
 * Zavorth Motion Audio: Completion Sound Synthesis Bank.
 *
 * Implements the complete bank of 14 curated presets for agent turn-end cues.
 * Incorporates multiple synthesis engines: enveloped oscillator voices, gliding plucks,
 * harmonic blooms, noise-source bandpass puffs, frequency-swept whooshes, chirp sweeps,
 * and an algorithmic convolution reverb impulse response.
 */

import { getAudioContext, isAudioMuted, notifyAudioDispatch } from './context';

export type OscillatorWaveform = OscillatorType;

export interface VoiceToneSpec {
  readonly freq: number;
  readonly dur: number;
  readonly gain?: number;
  readonly attack?: number;
  readonly start?: number;
  readonly type?: OscillatorWaveform;
}

export interface PluckToneSpec {
  readonly freqFrom: number;
  readonly freqTo: number;
  readonly decay: number;
  readonly gain: number;
  readonly attack?: number;
  readonly glide?: number;
  readonly start?: number;
}

export interface BloomToneSpec {
  readonly freq: number;
  readonly attack: number;
  readonly decay: number;
  readonly gain: number;
  readonly detune?: number;
  readonly freqTo?: number;
  readonly hold?: number;
  readonly start?: number;
  readonly type?: OscillatorWaveform;
}

export interface AirPuffToneSpec {
  readonly freq: number;
  readonly decay: number;
  readonly gain: number;
  readonly q?: number;
  readonly start?: number;
}

export interface WhooshToneSpec {
  readonly freqFrom: number;
  readonly freqTo: number;
  readonly decay: number;
  readonly gain: number;
  readonly q?: number;
  readonly start?: number;
}

export interface SweepChirpSpec {
  readonly freqFrom: number;
  readonly freqTo: number;
  readonly decay: number;
  readonly gain: number;
  readonly attack?: number;
  readonly start?: number;
  readonly type?: OscillatorWaveform;
}

export interface CompletionSoundPreset {
  readonly id: number;
  readonly name: string;
  readonly engineTypes: readonly string[];
  readonly voiceCount: number;
  readonly play: (context: AudioContext, master: GainNode, t0: number) => void;
}

// Low-mid equal temperament frequencies for app-grade warmth
const FREQ = {
  A2: 110.0,
  C3: 130.81,
  A3: 220.0,
  C4: 261.63,
  E4: 329.63,
  G4: 392.0,
  A4: 440.0,
  C5: 523.25,
  E5: 659.25,
  G5: 783.99,
  A5: 880.0,
  B5: 987.77,
  C6: 1046.5,
  E6: 1318.51,
} as const;

let cachedReverbImpulse: AudioBuffer | null = null;

function synthesizeWhiteNoise(context: AudioContext, durationSeconds: number): AudioBufferSourceNode {
  const sampleCount = Math.floor(context.sampleRate * durationSeconds);
  const audioBuffer = context.createBuffer(1, sampleCount, context.sampleRate);
  const channelData = audioBuffer.getChannelData(0);

  for (let sampleIdx = 0; sampleIdx < sampleCount; sampleIdx += 1) {
    channelData[sampleIdx] = Math.random() * 2 - 1;
  }

  const sourceNode = context.createBufferSource();
  sourceNode.buffer = audioBuffer;
  return sourceNode;
}

function resolveConvolverReverb(context: AudioContext): ConvolverNode {
  if (!cachedReverbImpulse) {
    const reverbLength = Math.floor(context.sampleRate * 1.6);
    cachedReverbImpulse = context.createBuffer(2, reverbLength, context.sampleRate);

    for (let channelIdx = 0; channelIdx < 2; channelIdx += 1) {
      const channel = cachedReverbImpulse.getChannelData(channelIdx);
      for (let i = 0; i < reverbLength; i += 1) {
        const decayEnvelope = Math.pow(1 - i / reverbLength, 2.6);
        channel[i] = (Math.random() * 2 - 1) * decayEnvelope;
      }
    }
  }

  const convolver = context.createConvolver();
  convolver.buffer = cachedReverbImpulse;
  return convolver;
}

function dispatchVoice(
  context: AudioContext,
  master: GainNode,
  t0: number,
  spec: VoiceToneSpec
): void {
  const osc = context.createOscillator();
  const envelope = context.createGain();
  const startTime = t0 + (spec.start ?? 0);
  const attackDuration = spec.attack ?? 0.006;
  const peakVolume = Math.max(spec.gain ?? 0.5, 0.0002);
  const endTime = startTime + spec.dur;

  osc.type = spec.type ?? 'sine';
  osc.frequency.setValueAtTime(spec.freq, startTime);

  envelope.gain.setValueAtTime(0.0001, startTime);
  envelope.gain.exponentialRampToValueAtTime(peakVolume, startTime + attackDuration);
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(envelope);
  envelope.connect(master);
  osc.start(startTime);
  osc.stop(endTime + 0.02);
}

function dispatchPluck(
  context: AudioContext,
  master: GainNode,
  t0: number,
  spec: PluckToneSpec
): void {
  const osc = context.createOscillator();
  const envelope = context.createGain();
  const startTime = t0 + (spec.start ?? 0);
  const attackDuration = spec.attack ?? 0.004;
  const glideDuration = spec.glide ?? 0.16;
  const peakVolume = Math.max(spec.gain, 0.0002);
  const endTime = startTime + spec.decay;

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(spec.freqFrom, startTime);
  osc.frequency.exponentialRampToValueAtTime(spec.freqTo, startTime + glideDuration);

  envelope.gain.setValueAtTime(0.0001, startTime);
  envelope.gain.exponentialRampToValueAtTime(peakVolume, startTime + attackDuration);
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(envelope);
  envelope.connect(master);
  osc.start(startTime);
  osc.stop(endTime + 0.02);
}

function dispatchBloom(
  context: AudioContext,
  master: GainNode,
  t0: number,
  spec: BloomToneSpec
): void {
  const osc = context.createOscillator();
  const envelope = context.createGain();
  const startTime = t0 + (spec.start ?? 0);
  const holdDuration = spec.hold ?? 0.08;
  const peakVolume = Math.max(spec.gain, 0.0002);
  const endTime = startTime + spec.attack + holdDuration + spec.decay;

  osc.type = spec.type ?? 'sine';
  osc.frequency.setValueAtTime(spec.freq, startTime);
  if (spec.freqTo) {
    osc.frequency.exponentialRampToValueAtTime(spec.freqTo, startTime + spec.attack + holdDuration * 0.6);
  }
  osc.detune.setValueAtTime(spec.detune ?? 0, startTime);

  envelope.gain.setValueAtTime(0.0001, startTime);
  envelope.gain.exponentialRampToValueAtTime(peakVolume, startTime + spec.attack);
  envelope.gain.setValueAtTime(peakVolume, startTime + spec.attack + holdDuration);
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(envelope);
  envelope.connect(master);
  osc.start(startTime);
  osc.stop(endTime + 0.02);
}

function dispatchAirPuff(
  context: AudioContext,
  master: GainNode,
  t0: number,
  spec: AirPuffToneSpec
): void {
  const noiseSourceNode = synthesizeWhiteNoise(context, 0.12);
  const biquadFilter = context.createBiquadFilter();
  const envelope = context.createGain();
  const startTime = t0 + (spec.start ?? 0);
  const endTime = startTime + spec.decay;

  biquadFilter.type = 'bandpass';
  biquadFilter.frequency.setValueAtTime(spec.freq, startTime);
  biquadFilter.Q.setValueAtTime(spec.q ?? 1.2, startTime);

  envelope.gain.setValueAtTime(0.0001, startTime);
  envelope.gain.exponentialRampToValueAtTime(Math.max(spec.gain, 0.0002), startTime + 0.018);
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime);

  noiseSourceNode.connect(biquadFilter);
  biquadFilter.connect(envelope);
  envelope.connect(master);
  noiseSourceNode.start(startTime);
  noiseSourceNode.stop(endTime + 0.02);
}

function dispatchWhoosh(
  context: AudioContext,
  master: GainNode,
  t0: number,
  spec: WhooshToneSpec
): void {
  const noiseSourceNode = synthesizeWhiteNoise(context, 0.4);
  const biquadFilter = context.createBiquadFilter();
  const envelope = context.createGain();
  const startTime = t0 + (spec.start ?? 0);
  const endTime = startTime + spec.decay;

  biquadFilter.type = 'bandpass';
  biquadFilter.frequency.setValueAtTime(spec.freqFrom, startTime);
  biquadFilter.frequency.exponentialRampToValueAtTime(spec.freqTo, endTime);
  biquadFilter.Q.setValueAtTime(spec.q ?? 0.8, startTime);

  envelope.gain.setValueAtTime(0.0001, startTime);
  envelope.gain.exponentialRampToValueAtTime(Math.max(spec.gain, 0.0002), startTime + 0.03);
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime);

  noiseSourceNode.connect(biquadFilter);
  biquadFilter.connect(envelope);
  envelope.connect(master);
  noiseSourceNode.start(startTime);
  noiseSourceNode.stop(endTime + 0.02);
}

function dispatchSweep(
  context: AudioContext,
  master: GainNode,
  t0: number,
  spec: SweepChirpSpec
): void {
  const osc = context.createOscillator();
  const envelope = context.createGain();
  const startTime = t0 + (spec.start ?? 0);
  const attackDuration = spec.attack ?? 0.003;
  const endTime = startTime + spec.decay;

  osc.type = spec.type ?? 'triangle';
  osc.frequency.setValueAtTime(spec.freqFrom, startTime);
  osc.frequency.exponentialRampToValueAtTime(spec.freqTo, endTime - 0.02);

  envelope.gain.setValueAtTime(0.0001, startTime);
  envelope.gain.exponentialRampToValueAtTime(Math.max(spec.gain, 0.0002), startTime + attackDuration);
  envelope.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(envelope);
  envelope.connect(master);
  osc.start(startTime);
  osc.stop(endTime + 0.02);
}

export const COMPLETION_SOUND_PRESETS: readonly CompletionSoundPreset[] = [
  {
    id: 1,
    name: 'Two-note comfort',
    engineTypes: ['voice'],
    voiceCount: 3,
    play: (ac, master, t0) => {
      dispatchVoice(ac, master, t0, { freq: FREQ.E4, dur: 0.22, gain: 0.05, attack: 0.03, type: 'sine' });
      dispatchVoice(ac, master, t0 + 0.08, { freq: FREQ.C4, dur: 0.52, gain: 0.07, attack: 0.08, type: 'sine' });
      dispatchVoice(ac, master, t0 + 0.08, { freq: FREQ.C3, dur: 0.46, gain: 0.02, attack: 0.1, type: 'sine' });
    },
  },
  {
    id: 2,
    name: 'Glass ping',
    engineTypes: ['voice', 'air-puff'],
    voiceCount: 3,
    play: (ac, master, t0) => {
      dispatchVoice(ac, master, t0, { freq: FREQ.C6, dur: 0.55, gain: 0.032, attack: 0.002, type: 'sine' });
      dispatchVoice(ac, master, t0 + 0.01, { freq: FREQ.E5, dur: 0.42, gain: 0.018, attack: 0.004, type: 'sine' });
      dispatchAirPuff(ac, master, t0, { freq: 3200, gain: 0.004, decay: 0.1, q: 1.4 });
    },
  },
  {
    id: 3,
    name: 'Soft marimba',
    engineTypes: ['pluck', 'bloom'],
    voiceCount: 3,
    play: (ac, master, t0) => {
      dispatchPluck(ac, master, t0, { freqFrom: FREQ.E5, freqTo: FREQ.G5, gain: 0.03, decay: 0.14, glide: 0.08 });
      dispatchBloom(ac, master, t0 + 0.04, { freq: FREQ.C5, gain: 0.028, attack: 0.08, hold: 0.04, decay: 0.62 });
      dispatchBloom(ac, master, t0 + 0.06, { freq: FREQ.G4, gain: 0.014, attack: 0.12, hold: 0.06, decay: 0.55 });
    },
  },
  {
    id: 4,
    name: 'Tri-tone message',
    engineTypes: ['voice'],
    voiceCount: 3,
    play: (ac, master, t0) => {
      dispatchVoice(ac, master, t0, { freq: FREQ.C6, dur: 0.14, gain: 0.045, attack: 0.004, type: 'sine' });
      dispatchVoice(ac, master, t0 + 0.1, { freq: FREQ.A5, dur: 0.16, gain: 0.04, attack: 0.004, type: 'sine' });
      dispatchVoice(ac, master, t0 + 0.2, { freq: FREQ.G5, dur: 0.22, gain: 0.035, attack: 0.006, type: 'sine' });
    },
  },
  {
    id: 5,
    name: 'Airy whoosh',
    engineTypes: ['whoosh', 'voice'],
    voiceCount: 2,
    play: (ac, master, t0) => {
      dispatchWhoosh(ac, master, t0, { freqFrom: 4200, freqTo: 900, gain: 0.022, decay: 0.28, q: 0.7 });
      dispatchVoice(ac, master, t0 + 0.12, { freq: FREQ.A5, dur: 0.35, gain: 0.02, attack: 0.02, type: 'sine' });
    },
  },
  {
    id: 6,
    name: 'Discovery cluster',
    engineTypes: ['bloom'],
    voiceCount: 6,
    play: (ac, master, t0) => {
      const clusterDetunes = [-14, -5, 0, 7, 12];
      clusterDetunes.forEach((detune, idx) => {
        dispatchBloom(ac, master, t0 + idx * 0.03, {
          freq: FREQ.A3,
          gain: 0.012,
          attack: 0.38,
          hold: 0.12,
          decay: 1.05,
          detune,
        });
      });
      dispatchBloom(ac, master, t0 + 0.1, {
        freq: FREQ.E4,
        gain: 0.008,
        attack: 0.45,
        hold: 0.08,
        decay: 0.9,
        detune: 3,
      });
    },
  },
  {
    id: 7,
    name: 'Systems online',
    engineTypes: ['voice'],
    voiceCount: 3,
    play: (ac, master, t0) => {
      dispatchVoice(ac, master, t0, { freq: FREQ.C5, dur: 0.16, gain: 0.04, attack: 0.006, type: 'sine' });
      dispatchVoice(ac, master, t0 + 0.09, { freq: FREQ.G5, dur: 0.28, gain: 0.042, attack: 0.008, type: 'sine' });
      dispatchVoice(ac, master, t0 + 0.09, { freq: FREQ.C4, dur: 0.24, gain: 0.012, attack: 0.01, type: 'sine' });
    },
  },
  {
    id: 8,
    name: 'IBM terminal',
    engineTypes: ['voice'],
    voiceCount: 2,
    play: (ac, master, t0) => {
      dispatchVoice(ac, master, t0, { freq: FREQ.B5, dur: 0.12, gain: 0.038, attack: 0.002, type: 'square' });
      dispatchVoice(ac, master, t0 + 0.14, { freq: FREQ.E5, dur: 0.1, gain: 0.028, attack: 0.002, type: 'square' });
    },
  },
  {
    id: 9,
    name: 'Modem chirp',
    engineTypes: ['sweep'],
    voiceCount: 2,
    play: (ac, master, t0) => {
      dispatchSweep(ac, master, t0, { freqFrom: 320, freqTo: 2200, gain: 0.024, decay: 0.16, type: 'triangle' });
      dispatchSweep(ac, master, t0 + 0.1, { freqFrom: 480, freqTo: 1400, gain: 0.014, decay: 0.12, type: 'sine' });
    },
  },
  {
    id: 10,
    name: 'Wind chimes',
    engineTypes: ['voice'],
    voiceCount: 4,
    play: (ac, master, t0) => {
      const chimeNotes = [FREQ.G5, FREQ.C6, FREQ.E5, FREQ.A5];
      chimeNotes.forEach((noteFreq, idx) => {
        dispatchVoice(ac, master, t0 + idx * 0.13, {
          freq: noteFreq,
          dur: 0.72,
          gain: 0.028 - idx * 0.003,
          attack: 0.003,
          type: 'sine',
        });
      });
    },
  },
  {
    id: 11,
    name: 'Singing bowl',
    engineTypes: ['bloom'],
    voiceCount: 3,
    play: (ac, master, t0) => {
      dispatchBloom(ac, master, t0, { freq: FREQ.A3, gain: 0.022, attack: 0.58, hold: 0.16, decay: 1.35 });
      dispatchBloom(ac, master, t0 + 0.08, { freq: FREQ.E4, gain: 0.01, attack: 0.62, hold: 0.12, decay: 1.2, detune: 4 });
      dispatchBloom(ac, master, t0 + 0.14, { freq: FREQ.A4, gain: 0.006, attack: 0.68, hold: 0.08, decay: 1.05, detune: -3 });
    },
  },
  {
    id: 12,
    name: 'Harp lift',
    engineTypes: ['voice', 'bloom'],
    voiceCount: 5,
    play: (ac, master, t0) => {
      const harpNotes = [FREQ.C5, FREQ.E5, FREQ.G5, FREQ.C6];
      harpNotes.forEach((noteFreq, idx) => {
        dispatchVoice(ac, master, t0 + idx * 0.075, {
          freq: noteFreq,
          dur: 0.38,
          gain: 0.034 - idx * 0.004,
          attack: 0.012,
          type: 'sine',
        });
      });
      dispatchBloom(ac, master, t0 + 0.2, { freq: FREQ.C4, gain: 0.01, attack: 0.18, hold: 0.06, decay: 0.7 });
    },
  },
  {
    id: 13,
    name: 'Sonar ping',
    engineTypes: ['voice', 'air-puff'],
    voiceCount: 3,
    play: (ac, master, t0) => {
      dispatchVoice(ac, master, t0, { freq: FREQ.A2, dur: 0.95, gain: 0.036, attack: 0.008, type: 'sine' });
      dispatchVoice(ac, master, t0 + 0.42, { freq: FREQ.A3, dur: 0.55, gain: 0.014, attack: 0.01, type: 'sine' });
      dispatchAirPuff(ac, master, t0, { freq: 600, gain: 0.005, decay: 0.2, q: 0.5 });
    },
  },
  {
    id: 14,
    name: 'Music box',
    engineTypes: ['pluck'],
    voiceCount: 4,
    play: (ac, master, t0) => {
      const boxNotes = [FREQ.E6, FREQ.C6, FREQ.G5, FREQ.E5];
      boxNotes.forEach((noteFreq, idx) => {
        dispatchPluck(ac, master, t0 + idx * 0.09, {
          freqFrom: noteFreq,
          freqTo: noteFreq * 0.998,
          gain: 0.02 - idx * 0.002,
          decay: 0.2,
          glide: 0.06,
        });
      });
    },
  },
] as const;

export function resolveCompletionSoundPreset(presetId = 1): CompletionSoundPreset {
  const matched = COMPLETION_SOUND_PRESETS.find((p) => p.id === presetId);
  return matched ?? (COMPLETION_SOUND_PRESETS[0] as CompletionSoundPreset);
}

/**
 * Synthesizes a completion chime corresponding to the designated preset ID (1..14).
 * Chains voices through a dedicated master lowpass tone filter, dry output,
 * and convolution reverb bus. Muted by default per ADR-004.
 */
export function playCompletionSound(presetId = 1): void {
  const context = getAudioContext();
  if (!context || isAudioMuted()) return;

  const preset = resolveCompletionSoundPreset(presetId);

  try {
    const t0 = context.currentTime + 0.01;

    // Master bus
    const masterGain = context.createGain();
    const toneFilter = context.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(3800, context.currentTime);
    toneFilter.Q.setValueAtTime(0.32, context.currentTime);
    masterGain.gain.setValueAtTime(0.48, context.currentTime);
    masterGain.connect(toneFilter);

    // Dry chain
    const dryGain = context.createGain();
    dryGain.gain.setValueAtTime(0.88, context.currentTime);
    toneFilter.connect(dryGain);
    dryGain.connect(context.destination);

    // Reverb send chain
    const convolverNode = resolveConvolverReverb(context);
    const wetGain = context.createGain();
    wetGain.gain.setValueAtTime(0.34, context.currentTime);
    toneFilter.connect(convolverNode);
    convolverNode.connect(wetGain);
    wetGain.connect(context.destination);

    preset.play(context, masterGain, t0);

    notifyAudioDispatch('completion', {
      presetId: preset.id,
      name: preset.name,
      voices: preset.voiceCount,
      engines: preset.engineTypes.join('+'),
    });
  } catch {
    // Suppress WebAudio graph exceptions safely
  }
}
