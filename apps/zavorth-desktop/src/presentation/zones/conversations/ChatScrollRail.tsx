import React, { useState } from 'react';
import type { MessageId } from '@zavorth/gateway-client-core';

export interface ScrollRailTurn {
  readonly id: MessageId;
  readonly authorName: string;
  readonly isAgent: boolean;
  readonly excerpt: string;
}

export interface ChatScrollRailProps {
  readonly turns: readonly ScrollRailTurn[];
  readonly onJumpToTurn: (messageId: MessageId) => void;
}

export const ChatScrollRail: React.FC<ChatScrollRailProps> = ({ turns, onJumpToTurn }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  if (turns.length < 2) return null;

  const hoveredTurn = hoveredIndex !== null ? turns[hoveredIndex] : null;

  return (
    <div
      data-testid="chat-scroll-rail"
      onMouseLeave={() => setHoveredIndex(null)}
      className="pointer-events-auto absolute right-2 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-end gap-1.5 py-2 pl-3 pr-0.5 opacity-45 transition-opacity duration-150 hover:opacity-100 md:flex"
      aria-label="Conversation timeline"
    >
      {turns.slice(-28).map((turn, idx) => {
        const distance = hoveredIndex === null ? 99 : Math.abs(hoveredIndex - idx);
        const widthClass =
          distance === 0 ? 'w-5 bg-zv-primary' : distance === 1 ? 'w-3.5 bg-zv-secondary' : distance === 2 ? 'w-2.5 bg-zv-muted/80' : 'w-2 bg-zv-muted/50';
        return (
          <button
            key={turn.id}
            type="button"
            onMouseEnter={() => setHoveredIndex(idx)}
            onFocus={() => setHoveredIndex(idx)}
            onClick={() => onJumpToTurn(turn.id)}
            aria-label={`${turn.authorName}: ${turn.excerpt}`}
            className="flex h-2.5 items-center justify-end py-1"
          >
            <span
              className={`block h-[2px] rounded-full transition-all duration-150 ${widthClass} ${
                turn.isAgent ? '' : 'opacity-70'
              }`}
            />
          </button>
        );
      })}

      {hoveredTurn ? (
        <div className="pointer-events-none absolute right-8 top-1/2 w-56 -translate-y-1/2 rounded-xl border border-zv-line bg-zv-canvas/95 px-3 py-2 text-xs shadow-lg backdrop-blur-md motion-safe:animate-in motion-safe:fade-in motion-safe:duration-100">
          <div className="truncate font-semibold text-zv-primary">{hoveredTurn.authorName}</div>
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-zv-secondary">
            {hoveredTurn.excerpt}
          </p>
        </div>
      ) : null}
    </div>
  );
};
