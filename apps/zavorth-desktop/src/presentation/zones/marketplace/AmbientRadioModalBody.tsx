import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconPlayerPlay, IconPlayerStop, IconVolume } from '@tabler/icons-react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import {
  ambientRadioStore,
  getAmbientRadioFrequencyLevels,
  setAmbientRadioVolume,
  startAmbientRadio,
  stopAmbientRadio,
  type AmbientRadioStationId,
} from '@/core/audio/AmbientRadioEngine';

const STATIONS: readonly {
  readonly id: AmbientRadioStationId;
  readonly label: string;
  readonly subtitleKey: MessageKey;
}[] = [
  { id: 'lofi-focus', label: 'Lo-Fi Focus', subtitleKey: 'extensions.radio.station.lofiSubtitle' },
  { id: 'deep-space', label: 'Deep Space Pad', subtitleKey: 'extensions.radio.station.deepSpaceSubtitle' },
  { id: 'soft-rain', label: 'Calm Horizon', subtitleKey: 'extensions.radio.station.softRainSubtitle' },
];

export const AmbientRadioModalBody: React.FC = () => {
  const t = useTranslator();
  const radio = useStore(ambientRadioStore);
  const [levels, setLevels] = useState<readonly number[]>(() => getAmbientRadioFrequencyLevels(12));

  useEffect(() => {
    if (!radio.playing) {
      setLevels(getAmbientRadioFrequencyLevels(12));
      return;
    }
    const interval = window.setInterval(() => {
      setLevels(getAmbientRadioFrequencyLevels(12));
    }, 90);
    return () => window.clearInterval(interval);
  }, [radio.playing]);

  return (
    <div className="space-y-4" data-testid="ambient-radio-body">
      <div
        data-testid="radio-fft-equalizer"
        className="flex items-end justify-center gap-1 h-8 rounded-xl border border-zv-line/45 bg-zv-canvas px-3 py-1.5"
        aria-hidden="true"
      >
        {levels.map((level, idx) => (
          <span
            key={idx}
            className={`w-1.5 rounded-full transition-all duration-100 ${
              radio.playing ? 'bg-zv-accent-solid' : 'bg-zv-line-strong'
            }`}
            style={{ height: `${Math.round((radio.playing ? level : 0.16) * 100)}%` }}
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-2">
        {STATIONS.map((st) => {
          const active = radio.station === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => startAmbientRadio(st.id)}
              data-testid={`radio-station-${st.id}`}
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer ${
                active && radio.playing
                  ? 'border-zv-accent bg-zv-accent-soft/50 text-zv-primary'
                  : 'border-zv-line/60 bg-zv-sunken/45 hover:bg-zv-hover/70 text-zv-primary'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">{st.label}</div>
                <div className="text-[11.5px] text-zv-muted">{t(st.subtitleKey)}</div>
              </div>
              <span className="shrink-0 text-[11px] font-medium text-zv-accent">
                {active && radio.playing ? t('extensions.radio.playing') : t('extensions.radio.listen')}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-zv-line/60 bg-zv-sunken/50 px-4 py-3">
        <div className="flex items-center gap-2.5 flex-1">
          <IconVolume size={15} className="text-zv-muted shrink-0" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={radio.volume}
            onChange={(e) => setAmbientRadioVolume(Number(e.target.value))}
            aria-label={t('extensions.radio.volumeAria')}
            className="w-full accent-zv-accent-solid cursor-pointer"
          />
        </div>
        {radio.playing ? (
          <button
            type="button"
            onClick={() => stopAmbientRadio()}
            data-testid="radio-stop-btn"
            className="inline-flex items-center gap-1.5 rounded-full bg-zv-danger-solid px-3.5 py-1.5 text-[12px] font-medium text-white cursor-pointer"
          >
            <IconPlayerStop size={13} />
            <span>{t('island.stop')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => startAmbientRadio(radio.station)}
            data-testid="radio-play-btn"
            className="inline-flex items-center gap-1.5 rounded-full bg-zv-accent-solid px-3.5 py-1.5 text-[12px] font-medium text-zv-canvas cursor-pointer"
          >
            <IconPlayerPlay size={13} />
            <span>{t('chat.media.play')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
