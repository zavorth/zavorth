import React, { useState } from 'react';
import { IconMoodSmile } from '@tabler/icons-react';

export const REACTION_PALETTE = [
  String.fromCodePoint(0x1f44d),
  String.fromCodePoint(0x1f680),
  String.fromCodePoint(0x2705),
  String.fromCodePoint(0x2764, 0xfe0f),
  String.fromCodePoint(0x1f440),
  String.fromCodePoint(0x1f525),
] as const;

export interface ReactionEntry {
  readonly emoji: string;
  readonly count: number;
  readonly reacted: boolean;
}

export const ReactionPickerButton: React.FC<{
  readonly onPick: (emoji: string) => void;
}> = ({ onPick }) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Add reaction"
        aria-expanded={open}
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
      >
        <IconMoodSmile size={14} stroke={1.65} />
      </button>

      {open ? (
        <div className="absolute bottom-full right-0 z-30 mb-1.5 flex items-center gap-0.5 rounded-xl border border-zv-line bg-zv-canvas/95 p-1 shadow-lg backdrop-blur-sm motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100">
          {REACTION_PALETTE.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onPick(emoji);
                setOpen(false);
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[13.5px] leading-none transition-transform hover:scale-115 hover:bg-zv-hover"
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export const ReactionBar: React.FC<{
  readonly reactions: readonly ReactionEntry[];
  readonly onToggle: (emoji: string) => void;
}> = ({ reactions, onToggle }) => {
  if (reactions.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      {reactions.map((entry) => (
        <button
          key={entry.emoji}
          type="button"
          onClick={() => onToggle(entry.emoji)}
          aria-pressed={entry.reacted}
          className={`inline-flex h-[22px] items-center gap-1 rounded-md border px-1.5 text-[11px] leading-none transition-all active:scale-95 ${
            entry.reacted
              ? 'border-zv-accent/35 bg-zv-accent/10 font-medium text-zv-primary'
              : 'border-zv-line/70 bg-zv-surface/60 text-zv-secondary hover:border-zv-line-strong hover:bg-zv-hover'
          }`}
        >
          <span className="text-[12.5px] leading-none">{entry.emoji}</span>
          <span className="tabular-nums text-[10.5px] leading-none">{entry.count}</span>
        </button>
      ))}
    </div>
  );
};
