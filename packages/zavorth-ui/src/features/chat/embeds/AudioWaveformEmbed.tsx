import React, { useMemo, useRef, useState } from 'react';
import { Icon } from '../../../icons';
import { useTranslator } from '../../../i18n';
import type { AudioEmbedSpec } from './richEmbedParsers';

const TARGET_BAR_COUNT = 96;

const DEFAULT_WAVEFORM_PEAKS = [
  22, 28, 34, 46, 58, 50, 42, 60, 76, 70, 64, 50, 38, 62, 84, 78,
  70, 58, 48, 55, 62, 46, 30, 54, 78, 68, 56, 50, 44, 68, 92, 76,
  60, 48, 36, 54, 72, 69, 66, 76, 86, 68, 52, 60, 68, 50, 34, 40,
  46, 60, 74, 64, 54, 68, 82, 61, 40, 51, 62, 70, 78, 62, 48, 57,
  66, 50, 36, 47, 58, 65, 72, 58, 44, 62, 80, 66, 52, 45, 38, 51,
  64, 57, 50, 62, 74, 58, 42, 49, 56, 45, 34, 40, 46, 36, 26, 22,
] as const;

const PLAYBACK_RATES = [1, 1.25, 1.5, 2, 0.75] as const;

function resamplePeaks(input: readonly number[] | undefined): readonly number[] {
  if (!input || input.length === 0) return DEFAULT_WAVEFORM_PEAKS;
  const out: number[] = [];
  for (let i = 0; i < TARGET_BAR_COUNT; i += 1) {
    const pos = (i / (TARGET_BAR_COUNT - 1)) * (input.length - 1);
    const low = Math.floor(pos);
    const high = Math.min(input.length - 1, Math.ceil(pos));
    const t = pos - low;
    const val = (input[low] ?? 30) * (1 - t) + (input[high] ?? 30) * t;
    out.push(Math.max(16, Math.min(100, Math.round(val))));
  }
  return out;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function isSafeAudioSource(src?: string): boolean {
  if (!src) return false;
  const lower = src.trim().toLowerCase();
  if (!lower) return false;
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html') ||
    /^[a-z]:[\\/]/.test(lower) ||
    lower.startsWith('\\\\')
  ) {
    return false;
  }
  return true;
}

export interface AudioWaveformEmbedProps {
  readonly spec: AudioEmbedSpec;
}

/** Studio-grade compact inline audio player with slim centered waveform bars and expandable transcript. */
export const AudioWaveformEmbed: React.FC<AudioWaveformEmbedProps> = ({ spec }) => {
  const t = useTranslator();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [rateIndex, setRateIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(spec.durationSec ?? 0);
  const [showTranscript, setShowTranscript] = useState(false);

  const safeSrc = useMemo(() => (isSafeAudioSource(spec.src) ? spec.src : undefined), [spec.src]);
  const bars = useMemo(() => resamplePeaks(spec.peaks), [spec.peaks]);
  const playbackRate = PLAYBACK_RATES[rateIndex] ?? 1;
  const effectiveDuration = duration > 0 ? duration : spec.durationSec ?? 0;
  const progressRatio =
    effectiveDuration > 0 ? Math.max(0, Math.min(1, currentTime / effectiveDuration)) : 0;

  const seekToTime = (nextSec: number) => {
    const clamped = Math.max(0, effectiveDuration > 0 ? Math.min(effectiveDuration, nextSec) : nextSec);
    setCurrentTime(clamped);
    if (audioRef.current) {
      audioRef.current.currentTime = clamped;
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !safeSrc) return;
    if (el.paused) {
      el.playbackRate = playbackRate;
      void el.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const cycleRate = () => {
    const nextIdx = (rateIndex + 1) % PLAYBACK_RATES.length;
    setRateIndex(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = PLAYBACK_RATES[nextIdx] ?? 1;
    }
  };

  return (
    <div
      data-testid="rich-embed-audio-waveform"
      className="my-3 max-w-[520px] rounded-2xl border border-zv-line/60 bg-zv-raised/40 overflow-hidden"
    >
      {safeSrc && (
        <audio
          ref={audioRef}
          src={safeSrc}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onEnded={() => setIsPlaying(false)}
        />
      )}

      <div className="px-3.5 py-3 flex items-center gap-3">
        <button
          type="button"
          data-testid="audio-embed-play-toggle"
          disabled={!safeSrc}
          onClick={togglePlay}
          aria-label={isPlaying ? t('chat.embed.audioPause') : t('chat.embed.audioPlay')}
          className="h-9 w-9 rounded-full border border-zv-line bg-zv-surface text-zv-primary flex items-center justify-center shrink-0 hover:bg-zv-hover disabled:opacity-35 transition-colors cursor-pointer"
        >
          <Icon name={isPlaying ? 'chrome.player-stop' : 'chrome.player-play'} size={14} />
        </button>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <span className="font-medium text-zv-primary/95 truncate">
              {spec.title ?? t('chat.embed.audioTitle')}
            </span>
            <span className="font-mono text-[10.5px] text-zv-muted tabular-nums shrink-0">
              {formatTime(currentTime)} / {formatTime(effectiveDuration)}
            </span>
          </div>

          <div
            data-testid="audio-embed-waveform-bars"
            className="h-6 flex items-center justify-between gap-[1px] cursor-pointer"
            role="slider"
            tabIndex={0}
            aria-label={t('chat.embed.audioTitle')}
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(currentTime)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0 || effectiveDuration <= 0) return;
              seekToTime(((e.clientX - rect.left) / rect.width) * effectiveDuration);
            }}
          >
            {bars.map((height, idx) => {
              const isPlayed = progressRatio > 0 && idx / bars.length <= progressRatio;
              return (
                <span
                  key={idx}
                  className={`w-[1.5px] rounded-full transition-colors ${
                    isPlayed ? 'bg-zv-accent' : 'bg-zv-muted/45 hover:bg-zv-muted/75'
                  }`}
                  style={{ height: `${height}%` }}
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="audio-embed-speed-btn"
            onClick={cycleRate}
            title={t('chat.embed.audioSpeed')}
            className="rounded-full border border-zv-line/60 bg-zv-canvas/50 px-2 py-0.5 font-mono text-[10.5px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          >
            {playbackRate}{t('common.multiple')}
          </button>

          {spec.transcript && spec.transcript.length > 0 && (
            <button
              type="button"
              data-testid="audio-embed-transcript-toggle"
              onClick={() => setShowTranscript((prev) => !prev)}
              className={`rounded-full px-2 py-0.5 text-[10.5px] transition-colors cursor-pointer ${
                showTranscript
                  ? 'bg-zv-hover text-zv-primary'
                  : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover/60'
              }`}
            >
              {showTranscript ? t('chat.embed.audioHideTranscript') : t('chat.embed.audioTranscript')}
            </button>
          )}
        </div>
      </div>

      {!safeSrc && (
        <div className="px-3.5 pb-2.5 text-[11px] text-zv-muted">
          {t('chat.embed.audioUnsafeSource')}
        </div>
      )}

      {showTranscript && spec.transcript && spec.transcript.length > 0 && (
        <div
          data-testid="audio-embed-transcript"
          className="px-3.5 py-2.5 border-t border-zv-line/45 bg-zv-canvas/40 max-h-[160px] overflow-y-auto space-y-1"
        >
          {spec.transcript.map((cue, idx) => {
            const isCurrent =
              currentTime >= cue.startSec &&
              (cue.endSec === undefined || currentTime <= cue.endSec);
            return (
              <button
                key={`${cue.startSec}-${idx}`}
                type="button"
                onClick={() => seekToTime(cue.startSec)}
                className={`w-full text-left rounded-lg px-2 py-1 text-[11.5px] flex items-baseline gap-2.5 transition-colors cursor-pointer ${
                  isCurrent ? 'bg-zv-hover text-zv-primary' : 'hover:bg-zv-hover/50 text-zv-secondary'
                }`}
              >
                <span className="font-mono text-[10px] text-zv-muted tabular-nums shrink-0">
                  {formatTime(cue.startSec)}
                </span>
                {cue.speaker && (
                  <span className="font-medium text-zv-primary shrink-0">{cue.speaker}</span>
                )}
                <span className="leading-relaxed">{cue.text}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
