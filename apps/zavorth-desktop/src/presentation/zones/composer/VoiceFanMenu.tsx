import React, { useState } from 'react';
import { IconEar, IconMicrophone, IconVolume } from '@tabler/icons-react';

const AUTO_SPEAK_KEY = 'zavorth.composer.autoSpeak.v1';
const WAKE_WORD_KEY = 'zavorth.composer.wakeWord.v1';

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
  } catch {
    // Ignore storage restrictions.
  }
}

export interface VoiceFanMenuProps {
  readonly isRecording: boolean;
  readonly voiceTitle: string;
  readonly onToggleVoice: () => void;
}

/** Hover/focus fan around the mic button exposing Auto-Speak & Wake Word toggles. */
export const VoiceFanMenu: React.FC<VoiceFanMenuProps> = ({
  isRecording,
  voiceTitle,
  onToggleVoice,
}) => {
  const [fanOpen, setFanOpen] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => readBoolPref(AUTO_SPEAK_KEY));
  const [wakeWord, setWakeWord] = useState<boolean>(() => readBoolPref(WAKE_WORD_KEY));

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
          className="zv-popover-enter absolute bottom-full right-0 mb-2 flex items-center gap-1 rounded-full border border-zv-line bg-zv-surface/95 backdrop-blur-xl px-1.5 py-1 shadow-zv-lg z-40"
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
            title={autoSpeak ? 'Auto-speak replies on' : 'Auto-speak replies off'}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              autoSpeak
                ? 'bg-zv-accent-soft text-zv-primary'
                : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
          >
            <IconVolume size={12} />
            <span>Auto-Speak</span>
          </button>

          <button
            type="button"
            data-testid="voice-fan-wakeword"
            aria-pressed={wakeWord}
            onClick={() => {
              const next = !wakeWord;
              setWakeWord(next);
              writeBoolPref(WAKE_WORD_KEY, next);
            }}
            title={wakeWord ? 'Wake word listening active' : 'Wake word listening inactive'}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              wakeWord
                ? 'bg-zv-accent-soft text-zv-primary'
                : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
          >
            <IconEar size={12} />
            <span>Hey Zavorth</span>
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
