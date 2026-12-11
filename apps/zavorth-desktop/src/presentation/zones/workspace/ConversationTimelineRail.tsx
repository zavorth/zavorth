import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface TimelineSourceMessage {
  readonly id: string;
  readonly role: string;
  readonly content: string;
  readonly timestamp?: number;
}

export interface ConversationTimelineTurn {
  readonly id: string;
  readonly turnNumber: number;
  readonly timestamp: number;
  readonly preview: string;
}

export interface ConversationTimelineRailProps {
  readonly sessionTitle: string;
  readonly messages: readonly TimelineSourceMessage[];
  readonly activeMessageId?: string | null;
  readonly locale?: string;
  readonly onJumpToMessage: (messageId: string) => void;
}

const MAX_RAIL_PILLS = 14;
const MAX_RAIL_DOTS = 5;

export function extractTimelineTurns(
  messages: readonly TimelineSourceMessage[],
): readonly ConversationTimelineTurn[] {
  const turns: ConversationTimelineTurn[] = [];
  let turnNumber = 0;

  for (const msg of messages) {
    if (msg.role !== 'user') continue;
    const cleaned = (msg.content || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    turnNumber += 1;
    const preview = cleaned.length > 52 ? `${cleaned.slice(0, 49)}...` : cleaned;
    turns.push({
      id: msg.id,
      turnNumber,
      timestamp: typeof msg.timestamp === 'number' && msg.timestamp > 0 ? msg.timestamp : Date.now(),
      preview,
    });
  }

  return turns;
}

/**
 * Whether the conversation already holds an answer.
 *
 * The rail is a map of a conversation that has been answered. While the
 * assistant is still silent, the rail has nothing to point at, so it stays
 * out of the way instead of floating over an unanswered prompt.
 */
export function hasAssistantResponse(
  messages: readonly TimelineSourceMessage[],
): boolean {
  return messages.some((msg) => msg.role === 'assistant');
}

export function formatTurnTime(timestamp: number, locale?: string): string {
  try {
    const date = new Date(timestamp);
    return new Intl.DateTimeFormat(locale || undefined, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return '';
  }
}

export function formatTimelineSpan(
  turns: readonly ConversationTimelineTurn[],
  locale?: string,
): string {
  if (turns.length === 0) return '';
  const first = turns[0]!;
  const last = turns[turns.length - 1]!;
  try {
    const firstDate = new Date(first.timestamp);
    const dayLabel = new Intl.DateTimeFormat(locale || undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(firstDate);
    const startTime = formatTurnTime(first.timestamp, locale);
    const endTime = formatTurnTime(last.timestamp, locale);
    const range = startTime === endTime ? startTime : `${startTime} – ${endTime}`;
    return `${dayLabel}, ${range}`;
  } catch {
    return '';
  }
}

export const ConversationTimelineRail: React.FC<ConversationTimelineRailProps> = ({
  sessionTitle,
  messages,
  activeMessageId,
  locale,
  onJumpToMessage,
}) => {
  const t = useTranslator();
  const turns = useMemo(() => extractTimelineTurns(messages), [messages]);
  const [isOpen, setIsOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const handleMouseEnter = useCallback(() => {
    clearCloseTimer();
    setIsOpen(true);
  }, [clearCloseTimer]);

  const handleMouseLeave = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
      setHoveredId(null);
    }, 140);
  }, [clearCloseTimer]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  if (turns.length < 2 || !hasAssistantResponse(messages)) {
    return null;
  }

  const effectiveActiveId = hoveredId ?? activeMessageId ?? turns[turns.length - 1]?.id ?? null;
  const activeIndex = Math.max(
    0,
    turns.findIndex((turn) => turn.id === effectiveActiveId),
  );
  const timeSpan = formatTimelineSpan(turns, locale);

  // Compress large sessions onto the rail while keeping every turn in the hover popover
  const totalSlots = MAX_RAIL_PILLS + MAX_RAIL_DOTS;
  const railTurns =
    turns.length <= totalSlots
      ? turns
      : [
          ...turns.slice(0, MAX_RAIL_PILLS),
          ...turns.slice(turns.length - MAX_RAIL_DOTS),
        ];

  const handleStep = (delta: -1 | 1): void => {
    const nextIdx = Math.max(0, Math.min(turns.length - 1, activeIndex + delta));
    const target = turns[nextIdx];
    if (target) {
      onJumpToMessage(target.id);
    }
  };

  return (
    <div
      data-testid="conversation-timeline-rail"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="absolute left-1.5 top-1/2 -translate-y-1/2 z-30 flex items-center select-none"
    >
      {/* Minimalist Vertical Tick Rail */}
      <div className="flex flex-col items-center gap-1 py-1.5 px-1 rounded-full">
        {turns.length > 4 && (
          <button
            type="button"
            data-testid="timeline-step-up"
            onClick={() => handleStep(-1)}
            disabled={activeIndex <= 0}
            className="p-0.5 text-zv-muted/70 hover:text-zv-primary disabled:opacity-25 transition-colors cursor-pointer"
            aria-label={t('timeline.previousTurn')}
            title={t('timeline.previousTurn')}
          >
            <IconChevronUp size={10} stroke={2} />
          </button>
        )}

        <div className="flex flex-col items-center gap-[5px] py-0.5">
          {railTurns.map((turn, idx) => {
            const isHighlighted = turn.id === effectiveActiveId;
            const isDotTail = turns.length > MAX_RAIL_PILLS && idx >= MAX_RAIL_PILLS;
            return (
              <button
                key={turn.id}
                type="button"
                data-testid={`timeline-tick-${turn.id}`}
                onMouseEnter={() => setHoveredId(turn.id)}
                onClick={() => onJumpToMessage(turn.id)}
                aria-label={`${formatTurnTime(turn.timestamp, locale)} ${turn.preview}`}
                className={`transition-all duration-150 cursor-pointer rounded-full ${
                  isDotTail
                    ? isHighlighted
                      ? 'w-[5px] h-[5px] bg-zv-primary shadow-sm'
                      : 'w-[4px] h-[4px] bg-zv-muted/45 hover:bg-zv-secondary'
                    : isHighlighted
                      ? 'w-[3.5px] h-[14px] bg-zv-primary shadow-sm'
                      : 'w-[2.5px] h-[11px] bg-zv-muted/40 hover:bg-zv-secondary'
                }`}
              />
            );
          })}
        </div>

        {turns.length > 4 && (
          <button
            type="button"
            data-testid="timeline-step-down"
            onClick={() => handleStep(1)}
            disabled={activeIndex >= turns.length - 1}
            className="p-0.5 text-zv-muted/70 hover:text-zv-primary disabled:opacity-25 transition-colors cursor-pointer"
            aria-label={t('timeline.nextTurn')}
            title={t('timeline.nextTurn')}
          >
            <IconChevronDown size={10} stroke={2} />
          </button>
        )}
      </div>

      {/* Rich Floating Hover Scrubber Card */}
      {isOpen && (
        <div
          data-testid="conversation-timeline-popover"
          className="ml-2 w-[310px] rounded-2xl border border-zv-line bg-zv-overlay/95 backdrop-blur-xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-left-1 duration-150"
        >
          <div className="px-3.5 pt-3 pb-2 border-b border-zv-line/60">
            <div className="text-[13px] font-semibold text-zv-primary truncate">
              {sessionTitle || t('chat.thread.fallbackTitle')}
            </div>
            <div className="mt-0.5 text-[11px] text-zv-muted font-normal">
              {timeSpan ? `${timeSpan} · ` : ''}
              {t('timeline.turnsCount', { count: turns.length })}
            </div>
          </div>

          <div className="max-h-[280px] overflow-y-auto py-1.5 px-1.5 scrollbar-thin scrollbar-thumb-zv-scrollbar">
            {turns.map((turn) => {
              const isHighlighted = turn.id === effectiveActiveId;
              return (
                <button
                  key={turn.id}
                  type="button"
                  data-testid={`timeline-row-${turn.id}`}
                  onMouseEnter={() => setHoveredId(turn.id)}
                  onClick={() => {
                    onJumpToMessage(turn.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-baseline gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    isHighlighted
                      ? 'bg-zv-raised text-zv-primary'
                      : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  <span className="text-[11px] font-mono tabular-nums text-zv-muted shrink-0 w-9 text-right">
                    {formatTurnTime(turn.timestamp, locale)}
                  </span>
                  <span className="text-[12px] truncate flex-1 min-w-0">
                    {turn.preview}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
