import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconArrowRight,
  IconLayoutKanban,
  IconMessageCircle,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $kanbanCards,
  createKanbanCard,
  deleteKanbanCard,
  moveKanbanCard,
  type KanbanColumnId,
} from '@/core/kanban/KanbanStore';
import {
  activeSessionIdStore,
  createNewSession,
  setActiveSession,
} from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';

const COLUMNS: readonly { readonly id: KanbanColumnId; readonly labelKey: 'kanban.col.todo' | 'kanban.col.inProgress' | 'kanban.col.done' }[] = [
  { id: 'todo', labelKey: 'kanban.col.todo' },
  { id: 'in_progress', labelKey: 'kanban.col.inProgress' },
  { id: 'done', labelKey: 'kanban.col.done' },
];

export interface KanbanBoardViewProps {
  readonly onNavigateBack?: () => void;
}

export const KanbanBoardView: React.FC<KanbanBoardViewProps> = ({ onNavigateBack }) => {
  const t = useTranslator();
  const cards = useStore($kanbanCards);
  const activeSessionId = useStore(activeSessionIdStore);
  const [newTitle, setNewTitle] = useState('');

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    createKanbanCard({
      title: newTitle.trim(),
      column: 'todo',
      sessionId: activeSessionId,
    });
    setNewTitle('');
  };

  const handleOpenCardChat = (sessionId: string | null) => {
    if (sessionId) {
      setActiveSession(sessionId);
    } else {
      void createNewSession();
    }
    openSurface('workspace');
  };

  return (
    <div
      data-testid="kanban-board-view"
      className="flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden"
    >
      <header className="h-12 px-5 border-b border-zv-line flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
              aria-label={t('action.back')}
            >
              <IconArrowLeft size={16} />
            </button>
          )}
          <IconLayoutKanban size={16} className="text-zv-accent" />
          <h1 className="text-sm font-semibold text-zv-primary">{t('kanban.title')}</h1>
        </div>

        <form onSubmit={handleAddCard} className="flex items-center gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={t('kanban.newCard')}
            data-testid="kanban-new-card-input"
            className="w-56 rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1 text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
          />
          <button
            type="submit"
            data-testid="kanban-add-card-btn"
            className="inline-flex items-center gap-1 rounded-lg bg-zv-accent-solid px-2.5 py-1 text-xs font-medium text-zv-accent-contrast hover:opacity-90 cursor-pointer"
          >
            <IconPlus size={13} />
            <span>{t('kanban.newCard')}</span>
          </button>
        </form>
      </header>

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-3 gap-4 p-5 overflow-auto">
        {COLUMNS.map((col, colIdx) => {
          const colCards = cards.filter((c) => c.column === col.id);
          return (
            <section
              key={col.id}
              data-testid={`kanban-col-${col.id}`}
              className="flex flex-col rounded-2xl border border-zv-line bg-zv-surface/65 p-3 gap-2.5 min-h-[240px]"
            >
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zv-muted">
                  {t(col.labelKey)}
                </h2>
                <span className="rounded-full bg-zv-sunken px-2 py-0.5 text-[10.5px] font-mono text-zv-muted">
                  {colCards.length}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {colCards.map((card) => (
                  <div
                    key={card.id}
                    data-testid={`kanban-card-${card.id}`}
                    className="rounded-xl border border-zv-line bg-zv-raised p-3 shadow-zv-sm space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-zv-primary leading-snug">
                        {card.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteKanbanCard(card.id)}
                        className="p-0.5 rounded text-zv-muted hover:text-zv-danger cursor-pointer"
                        aria-label="Delete card"
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-zv-line-subtle">
                      <button
                        type="button"
                        onClick={() => handleOpenCardChat(card.sessionId)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-zv-accent hover:underline cursor-pointer"
                      >
                        <IconMessageCircle size={12} />
                        <span>{t('kanban.openChat')}</span>
                      </button>

                      {colIdx < COLUMNS.length - 1 && (
                        <button
                          type="button"
                          onClick={() => moveKanbanCard(card.id, COLUMNS[colIdx + 1]!.id)}
                          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
                        >
                          <IconArrowRight size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
