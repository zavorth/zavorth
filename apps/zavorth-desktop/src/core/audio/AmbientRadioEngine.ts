import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

export type AmbientRadioStationId = 'lofi-focus' | 'deep-space' | 'soft-rain';

export interface AmbientRadioState {
  readonly playing: boolean;
  readonly station: AmbientRadioStationId;
  readonly volume: number;
}

export const ambientRadioStore = atom<AmbientRadioState>({
  playing: false,
  station: 'lofi-focus',
  volume: 0.25,
});

const STATION_FREQUENCIES: Readonly<Record<AmbientRadioStationId, readonly number[]>> = {
  'lofi-focus': [130.81, 164.81, 196.0, 246.94], // Cmaj7 warm pad
  'deep-space': [98.0, 146.83, 220.0], // G5 open drone
  'soft-rain': [110.0, 164.81, 220.0], // A5 calm bed
};

let activeCtx: AudioContext | null = null;
let activeGain: GainNode | null = null;
let activeAnalyser: AnalyserNode | null = null;
let activeOscillators: OscillatorNode[] = [];
const RADIO_BROADCAST_CHANNEL = 'zavorth:radio:playback';

function broadcastRadioState(state: AmbientRadioState): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(RADIO_BROADCAST_CHANNEL);
    channel.postMessage(state);
    channel.close();
  } catch (error) { rendererLogger.debug('Ignore restricted frame broadcast errors.', error); }
}

function teardownAudioGraph(): void {
  for (const osc of activeOscillators) {
    try {
      osc.stop();
      osc.disconnect();
    } catch (error) { rendererLogger.debug('ignore already stopped oscillator', error); }
  }
  activeOscillators = [];
  if (activeAnalyser) {
    try {
      activeAnalyser.disconnect();
    } catch (error) { rendererLogger.debug('ignore', error); }
    activeAnalyser = null;
  }
  if (activeGain) {
    try {
      activeGain.disconnect();
    } catch (error) { rendererLogger.debug('ignore', error); }
    activeGain = null;
  }
  if (activeCtx) {
    void activeCtx.close().catch(() => undefined);
    activeCtx = null;
  }
}

/** Returns normalized 0..1 FFT bar levels for live radio equalizer rendering. */
export function getAmbientRadioFrequencyLevels(barCount = 12): readonly number[] {
  const count = Math.max(4, Math.min(32, barCount));
  if (!activeAnalyser) {
    return Array.from({ length: count }, () => 0.15);
  }
  const bins = new Uint8Array(activeAnalyser.frequencyBinCount);
  activeAnalyser.getByteFrequencyData(bins);
  const step = Math.max(1, Math.floor(bins.length / count));
  return Array.from({ length: count }, (_, idx) => {
    const sample = bins[Math.min(bins.length - 1, idx * step)] ?? 0;
    return Math.max(0.12, Math.min(1, sample / 255));
  });
}

/** Starts a local-first Web Audio ambient focus soundscape with zero external streams. */
export function startAmbientRadio(station?: AmbientRadioStationId): boolean {
  const current = ambientRadioStore.get();
  const nextStation = station ?? current.station;
  teardownAudioGraph();

  const AudioCtxCtor =
    typeof window !== 'undefined'
      ? (window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;

  if (!AudioCtxCtor) {
    ambientRadioStore.set({ ...current, station: nextStation, playing: false });
    return false;
  }

  try {
    const ctx = new AudioCtxCtor();
    const masterGain = ctx.createGain();
    const analyser = typeof ctx.createAnalyser === 'function' ? ctx.createAnalyser() : null;
    if (analyser) {
      analyser.fftSize = 64;
    }
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = nextStation === 'deep-space' ? 420 : 680;

    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.01, current.volume * 0.18),
      ctx.currentTime + 0.6,
    );

    if (analyser) {
      filter.connect(analyser);
      analyser.connect(masterGain);
    } else {
      filter.connect(masterGain);
    }
    masterGain.connect(ctx.destination);

    const freqs = STATION_FREQUENCIES[nextStation];
    const oscs: OscillatorNode[] = freqs.map((hz, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = hz;
      osc.connect(filter);
      osc.start();
      return osc;
    });

    activeCtx = ctx;
    activeGain = masterGain;
    activeAnalyser = analyser;
    activeOscillators = oscs;
    const nextState: AmbientRadioState = { ...current, station: nextStation, playing: true };
    ambientRadioStore.set(nextState);
    broadcastRadioState(nextState);
    return true;
  } catch {
    teardownAudioGraph();
    ambientRadioStore.set({ ...current, station: nextStation, playing: false });
    return false;
  }
}

export function stopAmbientRadio(): void {
  teardownAudioGraph();
  const current = ambientRadioStore.get();
  const nextState: AmbientRadioState = { ...current, playing: false };
  ambientRadioStore.set(nextState);
  broadcastRadioState(nextState);
}

export function setAmbientRadioVolume(volume: number): void {
  const clamped = Math.max(0, Math.min(1, volume));
  const current = ambientRadioStore.get();
  ambientRadioStore.set({ ...current, volume: clamped });
  if (activeGain && activeCtx) {
    activeGain.gain.setTargetAtTime(Math.max(0.001, clamped * 0.18), activeCtx.currentTime, 0.08);
  }
}
