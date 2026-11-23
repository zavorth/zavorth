import React from 'react';
import { useTranslator } from '@zavorth/ui';

export interface TurnNavigatorItem {
  readonly id: string;
  readonly index: number;
  readonly preview: string;
}

export interface TurnNavigatorProps {
  readonly turns: readonly TurnNavigatorItem[];
  readonly activeTurnId?: string | null;
  readonly onJumpToTurn: (turnId: string) => void;
  readonly className?: string;
}

export const TurnNavigator: React.FC<TurnNavigatorProps> = ({
  turns,
  activeTurnId = null,
  onJumpToTurn,
  className = '',
}) => {
  const t = useTranslator();

  if (turns.length < 3) {
    return null;
  }

  return (
    <nav
      aria-label={t('chat.turnNavigator.label')}
      data-testid="turn-navigator"
      className={`absolute right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1.5 rounded-full border border-zv-line/60 bg-zv-surface/75 backdrop-blur-sm px-1.5 py-2 shadow-zv-sm ${className}`}
    >
      {turns.map((turn) => {
        const isActive = turn.id === activeTurnId;
        const label = t('chat.turnNavigator.jumpTo', { index: turn.index + 1 });

        return (
          <div key={turn.id} className="group/pip relative flex items-center">
            <button
              type="button"
              onClick={() => onJumpToTurn(turn.id)}
              aria-label={label}
              title={turn.preview}
              data-testid="turn-navigator-pip"
              className="flex size-3.5 items-center justify-center rounded-full cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-zv-focus"
            >
              <span
                className={`block rounded-full transition-all ${
                  isActive
                    ? 'size-2 bg-zv-accent-solid'
                    : 'size-1.5 bg-zv-muted/45 group-hover/pip:size-2 group-hover/pip:bg-zv-primary'
                }`}
              />
            </button>

            <div
              role="tooltip"
              className="pointer-events-none absolute right-full mr-2 whitespace-nowrap rounded-md border border-zv-line bg-zv-overlay/95 backdrop-blur-md px-2.5 py-1 text-[11px] text-zv-primary shadow-zv-md opacity-0 translate-x-1 group-hover/pip:opacity-100 group-hover/pip:translate-x-0 group-focus-within/pip:opacity-100 group-focus-within/pip:translate-x-0 transition-all max-w-[220px] truncate"
            >
              <span className="font-mono text-[10px] text-zv-muted mr-1.5">
                #{turn.index + 1}
              </span>
              <span>{turn.preview}</span>
            </div>
          </div>
        );
      })}
    </nav>
  );
};
