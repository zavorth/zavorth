import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IconCheck, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface VoiceWaveformBarProps {
  readonly active: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

const DEFAULT_BAR_COUNT = 96;
const MIN_BAR_COUNT = 36;
const MAX_BAR_COUNT = 128;
const BAR_PITCH_PX = 5.5;
const TICK_INTERVAL_MS = 46;

function createRestingWaveform(count: number): readonly number[] {
  return Array.from({ length: count }, () => 0.04);
}

/**
 * Generates an organic multi-syllable speech envelope value in [0.04, 1.0]
 * from incoming microphone energy and smooth temporal cadence, alternating
 * naturally between rounded speech bursts and quiet breath pauses.
 */
export function advanceWaveformSamples(
  previous: readonly number[],
  inputEnergy: number,
  tick: number,
): readonly number[] {
  const clamped = Math.max(0, Math.min(1, inputEnergy));
  const phraseEnvelope = Math.sin(tick * 0.16) * 0.5 + 0.5;
  const syllablePulse = Math.sin(tick * 0.42 + Math.cos(tick * 0.19)) * 0.5 + 0.5;
  const rawEnergy =
    clamped < 0.08
      ? 0.04
      : Math.min(
          1,
          clamped * (0.35 + 0.45 * syllablePulse + 0.28 * phraseEnvelope),
        );

  const raw = previous.slice(1);
  raw.push(rawEnergy);

  // Light spatial 3-tap blur softens jagged jumps into cohesive rounded wave domes
  return raw.map((val, idx) => {
    const left = raw[idx - 1] ?? val;
    const right = raw[idx + 1] ?? val;
    const blended = left * 0.22 + val * 0.56 + right * 0.22;
    return blended < 0.07 ? 0.04 : Math.min(1, blended);
  });
}

/** Shapes initial cadence so when speech begins, the bar strip avoids an awkward empty void while respecting actual mic energy on subsequent ticks. */
function seedInitialRibbon(count: number): readonly number[] {
  let buf: readonly number[] = createRestingWaveform(count);
  for (let i = 0; i < count; i += 1) {
    const simulatedBurst =
      Math.sin(i * 0.21) > -0.15
        ? 0.25 + (Math.sin(i * 0.37) * 0.5 + 0.5) * 0.55
        : 0.03;
    buf = advanceWaveformSamples(buf, simulatedBurst, i + 1);
  }
  return buf;
}

export const VoiceWaveformBar: React.FC<VoiceWaveformBarProps> = ({
  active,
  onConfirm,
  onCancel,
}) => {
  const t = useTranslator();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [barCount, setBarCount] = useState<number>(DEFAULT_BAR_COUNT);
  const [samples, setSamples] = useState<readonly number[]>(() => seedInitialRibbon(DEFAULT_BAR_COUNT));
  const latestEnergyRef = useRef<number>(0);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateCount = () => {
      const w = el.clientWidth;
      if (w <= 0) return;
      const computed = Math.max(MIN_BAR_COUNT, Math.min(MAX_BAR_COUNT, Math.floor(w / BAR_PITCH_PX)));
      setBarCount((prev) => (prev === computed ? prev : computed));
    };
    updateCount();
    const ro = new ResizeObserver(updateCount);
    ro.observe(el);
    return () => ro.disconnect();
  }, [active]);

  useEffect(() => {
    setSamples((prev) => {
      if (prev.length === barCount) return prev;
      if (prev.length > barCount) return prev.slice(prev.length - barCount);
      return [...createRestingWaveform(barCount - prev.length), ...prev];
    });
  }, [barCount]);

  useEffect(() => {
    if (!active) {
      latestEnergyRef.current = 0;
      setSamples(seedInitialRibbon(barCount));
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let rafId: number | null = null;
    let tick = 0;

    const startAudioAnalyser = async () => {
      try {
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== 'function' ||
          typeof AudioContext === 'undefined'
        ) {
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.78;
        source.connect(analyser);

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const pump = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(freqData);
          let peakWeighted = 0;
          const usableBins = Math.min(28, freqData.length);
          for (let i = 1; i < usableBins; i += 1) {
            peakWeighted += freqData[i] ?? 0;
          }
          const avg = usableBins > 1 ? peakWeighted / ((usableBins - 1) * 255) : 0;
          latestEnergyRef.current = Math.max(0, Math.min(1, avg * 2.6));
          rafId = window.requestAnimationFrame(pump);
        };
        rafId = window.requestAnimationFrame(pump);
      } catch (error) { rendererLogger.debug('Gentle cadence continues when audio hardware isn\'t granted/present', error); }
    };

    void startAudioAnalyser();

    const intervalId = window.setInterval(() => {
      tick += 1;
      const cadenceBurst =
        Math.sin(tick * 0.14) > -0.22
          ? 0.28 + (Math.sin(tick * 0.31) * 0.5 + 0.5) * 0.62
          : 0.03;
      const energy = latestEnergyRef.current > 0 ? latestEnergyRef.current : cadenceBurst;
      setSamples((prev) => advanceWaveformSamples(prev, energy, tick));
    }, TICK_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
      }
    };
  }, [active, barCount]);

  const renderedBars = useMemo(() => samples.slice(-barCount), [samples, barCount]);

  if (!active) return null;

  return (
    <div
      data-testid="composer-voice-waveform"
      role="status"
      aria-live="polite"
      aria-label={t('composer.voice.recording')}
      className="flex items-center justify-between gap-3 w-full px-0.5 py-0.5 select-none"
    >
      {/* Left: Clean Circular Cancel Button */}
      <button
        type="button"
        data-testid="composer-voice-cancel"
        onClick={onCancel}
        title={t('action.cancel')}
        aria-label={t('action.cancel')}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zv-line bg-zv-surface text-zv-primary hover:bg-zv-hover active:scale-95 transition-all duration-150 cursor-pointer"
      >
        <IconX size={15} stroke={2} />
      </button>

      {/* Center: Tightly-Spaced Organic Speech Wave (matches reference cadence) */}
      <div
        ref={trackRef}
        className="flex-1 min-w-0 h-8 flex items-center justify-center gap-[3px] overflow-hidden"
        aria-hidden="true"
      >
        {renderedBars.map((amplitude, idx) => {
          const edgeDist = Math.min(idx, renderedBars.length - 1 - idx);
          const edgeTaper = edgeDist < 6 ? 0.35 + (edgeDist / 6) * 0.65 : 1;
          const heightPx = amplitude <= 0.05 ? 2 : Math.max(3, Math.round((2 + amplitude * 22) * edgeTaper));
          const isQuietDot = heightPx <= 3;
          return (
            <span
              key={idx}
              className={`w-[2px] rounded-full shrink-0 transition-[height,opacity] duration-100 ease-out ${
                isQuietDot ? 'bg-zv-muted/40' : 'bg-zv-primary'
              }`}
              style={{ height: `${heightPx}px` }}
            />
          );
        })}
      </div>

      {/* Right: High-Contrast Circular Accept Button */}
      <button
        type="button"
        data-testid="composer-voice-stop"
        onClick={onConfirm}
        title={t('composer.voice.stop')}
        aria-label={t('composer.voice.stop')}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 active:scale-95 transition-all duration-150 shadow-xs cursor-pointer"
      >
        <IconCheck size={16} stroke={2.4} />
      </button>
    </div>
  );
};
