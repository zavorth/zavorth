import React, { useState } from 'react';
import { IconEar, IconMicrophone, IconVolume } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';
import { isWakeWordEnabled, setWakeWordEnabled } from '../../../core/voice/voiceCommands.js';

const AUTO_SPEAK_KEY = 'zavorth.composer.autoSpeak.v1';

function readBoolPref(key: string): boolean {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return false;
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeBoolPref(key: string, next: boolean): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  try {
    window.localStorage.setItem(key, next ? '1' : '0');
  } catch (error) { rendererLogger.debug('Ignore storage restrictions.', error); }
}

export interface VoiceFanMenuProps {
  readonly isRecording: boolean;
  readonly voiceTitle: string;
  readonly onToggleVoice: () => void;
}

/** Compact floating voice controls above the mic button for spoken replies and wake-word listening. */
export const VoiceFanMenu: React.FC<VoiceFanMenuProps> = ({
  isRecording,
  voiceTitle,
  onToggleVoice,
}) => {
  const t = useTranslator();
  const [fanOpen, setFanOpen] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => readBoolPref(AUTO_SPEAK_KEY));
  const [wakeWord, setWakeWord] = useState<boolean>(() => isWakeWordEnabled());

  return (
    <div
      className="relative flex items-center"
      onMouseEnter={() => setFanOpen(true)}
      onMouseLeave={() => setFanOpen(false)}
      onFocus={() => setFanOpen(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFanOpen(false);
        }
      }}
    >
      {fanOpen && (
        <div
          data-testid="voice-fan-menu"
          className="zv-popover-enter absolute bottom-full right-8 mb-2 flex items-center gap-1 rounded-xl border border-zv-line/80 bg-zv-canvas/95 backdrop-blur-xl p-1 shadow-zv-lg z-40"
        >
          <button
            type="button"
            data-testid="voice-fan-autospeak"
            aria-pressed={autoSpeak}
            onClick={() => {
              const next = !autoSpeak;
              setAutoSpeak(next);
              writeBoolPref(AUTO_SPEAK_KEY, next);
            }}
            title="Read agent replies aloud automatically"
            aria-label="Read agent replies aloud automatically"
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              autoSpeak
                ? 'bg-zv-primary text-zv-canvas shadow-xs'
                : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
            }`}
          >
            <IconVolume size={13} stroke={1.7} />
            <span>{t('chat.action.speak')}</span>
          </button>

          <button
            type="button"
            data-testid="voice-fan-wakeword"
            aria-pressed={wakeWord}
            onClick={() => {
              const next = !wakeWord;
              setWakeWord(next);
              setWakeWordEnabled(next);
            }}
            title="Hands-free voice trigger (Hey Zavorth)"
            aria-label="Hands-free voice trigger (Hey Zavorth)"
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              wakeWord
                ? 'bg-zv-primary text-zv-canvas shadow-xs'
                : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
            }`}
          >
            <IconEar size={13} stroke={1.7} />
            <span>Wake word</span>
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={onToggleVoice}
        aria-pressed={isRecording}
        data-testid="composer-voice-btn"
        className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
          isRecording
            ? 'bg-zv-accent-soft text-zv-primary'
            : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
        }`}
        title={voiceTitle}
        aria-label={voiceTitle}
      >
        <IconMicrophone size={15} stroke={1.4} />
      </button>
    </div>
  );
};
