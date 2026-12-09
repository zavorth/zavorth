import { atom } from 'nanostores';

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
let activeOscillators: OscillatorNode[] = [];

function teardownAudioGraph(): void {
  for (const osc of activeOscillators) {
    try {
      osc.stop();
      osc.disconnect();
    } catch {
      // ignore already stopped oscillator
    }
  }
  activeOscillators = [];
  if (activeGain) {
    try {
      activeGain.disconnect();
    } catch {
      // ignore
    }
    activeGain = null;
  }
  if (activeCtx) {
    void activeCtx.close().catch(() => undefined);
    activeCtx = null;
  }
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
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = nextStation === 'deep-space' ? 420 : 680;

    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.01, current.volume * 0.18),
      ctx.currentTime + 0.6,
    );

    filter.connect(masterGain);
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
    activeOscillators = oscs;
    ambientRadioStore.set({ ...current, station: nextStation, playing: true });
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
  ambientRadioStore.set({ ...current, playing: false });
}

export function setAmbientRadioVolume(volume: number): void {
  const clamped = Math.max(0, Math.min(1, volume));
  const current = ambientRadioStore.get();
  ambientRadioStore.set({ ...current, volume: clamped });
  if (activeGain && activeCtx) {
    activeGain.gain.setTargetAtTime(Math.max(0.001, clamped * 0.18), activeCtx.currentTime, 0.08);
  }
}
