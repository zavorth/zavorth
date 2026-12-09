import React, { useMemo, useState } from 'react';
import { IconMoodSmile, IconSearch, IconThumbDown, IconX } from '@tabler/icons-react';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

export const REACTION_PALETTE = [
  String.fromCodePoint(0x1f44d),
  String.fromCodePoint(0x1f680),
  String.fromCodePoint(0x2705),
  String.fromCodePoint(0x2764, 0xfe0f),
  String.fromCodePoint(0x1f440),
  String.fromCodePoint(0x1f525),
] as const;

const EMOJI_CATALOG: readonly { readonly emoji: string; readonly tags: string }[] = [
  { emoji: String.fromCodePoint(0x1f44d), tags: 'thumbs up like approve yes' },
  { emoji: String.fromCodePoint(0x1f44e), tags: 'thumbs down dislike feedback fix' },
  { emoji: String.fromCodePoint(0x1f680), tags: 'rocket launch ship fast' },
  { emoji: String.fromCodePoint(0x2705), tags: 'check done verified pass' },
  { emoji: String.fromCodePoint(0x2764, 0xfe0f), tags: 'heart love' },
  { emoji: String.fromCodePoint(0x1f440), tags: 'eyes look review' },
  { emoji: String.fromCodePoint(0x1f525), tags: 'fire hot lit' },
  { emoji: String.fromCodePoint(0x1f389), tags: 'party celebrate tada' },
  { emoji: String.fromCodePoint(0x1f914), tags: 'thinking hmm question' },
  { emoji: String.fromCodePoint(0x1f4a1), tags: 'idea bulb insight' },
  { emoji: String.fromCodePoint(0x26a1), tags: 'zap lightning fast' },
  { emoji: String.fromCodePoint(0x1f6e1, 0xfe0f), tags: 'shield security guard' },
  { emoji: String.fromCodePoint(0x1f41b), tags: 'bug issue' },
  { emoji: String.fromCodePoint(0x1f4cc), tags: 'pin bookmark' },
  { emoji: String.fromCodePoint(0x23f3), tags: 'wait hourglass pending' },
  { emoji: String.fromCodePoint(0x1f9e0), tags: 'brain smart ai' },
];

export interface ReactionEntry {
  readonly emoji: string;
  readonly count: number;
  readonly reacted: boolean;
  readonly agentNames?: readonly string[];
}

export const ReactionPickerButton: React.FC<{
  readonly onPick: (emoji: string) => void;
  readonly roomId?: string;
  readonly messageId?: string;
}> = ({ onPick, roomId, messageId }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correction, setCorrection] = useState('');
  const [savedCorrection, setSavedCorrection] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return EMOJI_CATALOG;
    return EMOJI_CATALOG.filter((item) => item.tags.includes(q) || item.emoji === q);
  }, [search]);

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correction.trim()) return;
    await fetchGatewayHttpJson('/api/rooms/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: roomId || 'default-room',
        messageId: messageId || `msg-${Date.now()}`,
        kind: 'down',
        correction: correction.trim(),
      }),
    });
    setSavedCorrection(true);
    setCorrection('');
    setTimeout(() => {
      setSavedCorrection(false);
      setCorrectionOpen(false);
    }, 900);
  };

  return (
    <div className="relative flex items-center gap-0.5">
      <button
        type="button"
        onClick={() => {
          setCorrectionOpen(false);
          setOpen((v) => !v);
        }}
        aria-label="Add reaction"
        aria-expanded={open}
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
      >
        <IconMoodSmile size={14} stroke={1.65} />
      </button>

      <button
        type="button"
        data-testid="message-dislike-correction-btn"
        onClick={() => {
          setOpen(false);
          setCorrectionOpen((v) => !v);
        }}
        aria-label="Teach correction"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
      >
        <IconThumbDown size={13} stroke={1.65} />
      </button>

      {open ? (
        <div
          data-testid="searchable-emoji-picker"
          className="absolute bottom-full right-0 z-30 mb-1.5 w-56 rounded-xl border border-zv-line bg-zv-canvas/95 p-2 shadow-lg backdrop-blur-sm"
        >
          <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-zv-line-subtle bg-zv-sunken px-2 py-1">
            <IconSearch size={12} className="text-zv-muted shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter emoji..."
              className="w-full bg-transparent text-[11px] text-zv-primary outline-none"
            />
          </div>
          <div className="grid grid-cols-8 gap-0.5">
            {filtered.map((item) => (
              <button
                key={item.emoji}
                type="button"
                onClick={() => {
                  onPick(item.emoji);
                  setOpen(false);
                  setSearch('');
                }}
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[13.5px] leading-none transition-transform hover:scale-115 hover:bg-zv-hover cursor-pointer"
              >
                {item.emoji}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {correctionOpen ? (
        <form
          data-testid="private-correction-ask-card"
          onSubmit={(e) => void handleSaveCorrection(e)}
          className="absolute bottom-full right-0 z-30 mb-1.5 w-64 rounded-xl border border-zv-line bg-zv-raised p-2.5 shadow-lg flex flex-col gap-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-zv-primary">Teach agent</span>
            <button
              type="button"
              onClick={() => setCorrectionOpen(false)}
              className="rounded p-0.5 text-zv-muted hover:text-zv-primary cursor-pointer"
            >
              <IconX size={11} />
            </button>
          </div>
          <textarea
            rows={2}
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
            placeholder="What should the agent do differently?"
            className="rounded-lg border border-zv-line bg-zv-sunken px-2 py-1.5 text-[11px] text-zv-primary outline-none resize-none"
          />
          <button
            type="submit"
            disabled={!correction.trim() || savedCorrection}
            className="rounded-lg bg-zv-primary px-2.5 py-1 text-[11px] font-medium text-zv-canvas disabled:opacity-50 cursor-pointer"
          >
            {savedCorrection ? 'Saved' : 'Send feedback'}
          </button>
        </form>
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
          title={entry.agentNames?.length ? `Bots: ${entry.agentNames.join(', ')}` : undefined}
          className={`inline-flex h-[22px] items-center gap-1 rounded-md border px-1.5 text-[11px] leading-none transition-all active:scale-95 ${
            entry.reacted
              ? 'border-zv-accent/35 bg-zv-accent/10 font-medium text-zv-primary'
              : 'border-zv-line/70 bg-zv-surface/60 text-zv-secondary hover:border-zv-line-strong hover:bg-zv-hover'
          }`}
        >
          <span className="text-[12.5px] leading-none">{entry.emoji}</span>
          {entry.agentNames && entry.agentNames.length > 0 ? (
            <span className="rounded bg-zv-sunken px-1 text-[9.5px] font-medium text-zv-muted">
              {entry.agentNames[0]}
            </span>
          ) : null}
          <span className="tabular-nums text-[10.5px] leading-none">{entry.count}</span>
        </button>
      ))}
    </div>
  );
};
