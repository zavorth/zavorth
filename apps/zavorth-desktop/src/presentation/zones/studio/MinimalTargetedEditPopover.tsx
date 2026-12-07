import React, { useEffect, useRef } from 'react';
import { IconArrowUp, IconLoader2, IconMicrophone, IconPlayerStop } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { useVoiceDictation } from '@/core/voice/useVoiceDictation';
import { cn } from '@/lib/utils';

export interface MinimalTargetedEditPopoverProps {
  readonly value: string;
  readonly placeholder: string;
  readonly onChange: (next: string) => void;
  readonly onSubmit: () => void;
  readonly onDismiss: () => void;
  readonly onVoiceError?: (message: string) => void;
  readonly testId?: string;
}

/**
 * Ultra-minimalist floating command pill for targeted edits & element comments.
 * Contains strictly: input + native Gateway STT microphone button + send button.
 */
export const MinimalTargetedEditPopover: React.FC<MinimalTargetedEditPopoverProps> = ({
  value,
  placeholder,
  onChange,
  onSubmit,
  onDismiss,
  onVoiceError,
  testId = 'studio-targeted-edit-popover',
}) => {
  const t = useTranslator();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const voice = useVoiceDictation({
    onTranscript: (spoken) => {
      const current = valueRef.current.trim();
      onChange(current ? `${current} ${spoken}` : spoken);
      inputRef.current?.focus();
    },
    onError: onVoiceError,
  });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="pointer-events-none absolute inset-x-4 bottom-4 z-30 flex justify-center">
      <form
        data-testid={testId}
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) onSubmit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            voice.stop();
            onDismiss();
          }
        }}
        className="pointer-events-auto flex h-10 w-full max-w-[360px] items-center gap-1.5 rounded-full border border-white/[0.11] bg-zv-raised/94 pl-4 pr-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl"
      >
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={voice.isRecording ? t('composer.voice.recording') : voice.isTranscribing ? 'Transcribing...' : placeholder}
          className="h-full min-w-0 flex-1 bg-transparent text-[12px] text-zv-primary placeholder:text-zv-muted/75 focus:outline-none"
        />

        <button
          type="button"
          data-testid={`${testId}-mic`}
          aria-label={voice.isRecording ? 'Stop dictation' : t('composer.voice')}
          aria-pressed={voice.isRecording}
          disabled={voice.isTranscribing}
          onClick={() => {
            void voice.toggle();
          }}
          className={cn(
            'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer disabled:opacity-50',
            voice.isRecording
              ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/45 animate-pulse'
              : 'text-zv-muted hover:bg-white/[0.07] hover:text-zv-primary',
          )}
        >
          {voice.isTranscribing ? (
            <IconLoader2 size={14} className="animate-spin" />
          ) : voice.isRecording ? (
            <IconPlayerStop size={13} />
          ) : (
            <IconMicrophone size={14} stroke={1.75} />
          )}
        </button>

        <button
          type="submit"
          data-testid={`${testId}-send`}
          disabled={!value.trim() || voice.isTranscribing}
          aria-label={t('conversations.send')}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zv-primary text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-25 cursor-pointer"
        >
          <IconArrowUp size={14} stroke={2.2} />
        </button>
      </form>
    </div>
  );
};
