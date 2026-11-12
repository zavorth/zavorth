import React from 'react';
import { ProceduralAvatar, useTranslator } from '@zavorth/ui';
import type { MentionCandidate } from '@/core/session/mentions';

export interface MentionPopoverProps {
  readonly candidates: readonly MentionCandidate[];
  readonly activeIndex: number;
  readonly onSelect: (candidate: MentionCandidate) => void;
  readonly onHover: (index: number) => void;
}

/**
 * The agents offered while a mention is being typed.
 *
 * One row per agent: the face, the name, the handle and the role. The list
 * is what the keyboard navigates, so it stays a list — never a grid of
 * buttons competing with the conversation.
 */
export const MentionPopover: React.FC<MentionPopoverProps> = ({
  candidates,
  activeIndex,
  onSelect,
  onHover,
}) => {
  const t = useTranslator();

  return (
    <div
      className="absolute bottom-full left-0 mb-2 w-[320px] rounded-xl border border-zv-line bg-zv-overlay shadow-zv-xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-100"
      role="listbox"
      aria-label={t('composer.mention.listLabel')}
      data-testid="mention-popover"
    >
      {candidates.map((candidate, index) => (
        <button
          key={candidate.id}
          type="button"
          role="option"
          aria-selected={index === activeIndex}
          onMouseEnter={() => onHover(index)}
          onMouseDown={(event) => {
            // Keep the composer focused: the caret must survive the insertion.
            event.preventDefault();
            onSelect(candidate);
          }}
          className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
            index === activeIndex ? 'bg-zv-hover' : 'hover:bg-zv-hover/60'
          }`}
        >
          <ProceduralAvatar size={22} name={candidate.name} />
          <span className="text-[12.5px] font-medium text-zv-primary truncate max-w-[110px]">
            {candidate.name}
          </span>
          <span className="text-[10px] font-mono text-zv-muted truncate max-w-[90px]">
            @{candidate.handle}
          </span>
          <span className="text-[11px] text-zv-secondary truncate flex-1 min-w-0 text-right">
            {candidate.role}
          </span>
        </button>
      ))}
    </div>
  );
};
