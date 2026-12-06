import React, { useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconGripVertical,
  IconLayoutColumns,
  IconLayoutKanban,
  IconMaximize,
  IconMessageCircle,
  IconMinimize,
  IconPencil,
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $kanbanCards,
  createKanbanCard,
  deleteKanbanCard,
  moveKanbanCard,
  updateKanbanCardTitle,
  type KanbanColumnId,
} from '@/core/kanban/KanbanStore';
import {
  activeSessionIdStore,
  createNewSession,
  setActiveSession,
} from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';

const COLUMNS: readonly {
  readonly id: KanbanColumnId;
  readonly labelKey: 'kanban.col.todo' | 'kanban.col.inProgress' | 'kanban.col.done';
}[] = [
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
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanColumnId | null>(null);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [focusedColumn, setFocusedColumn] = useState<KanbanColumnId | null>(null);
  const [compactDensity, setCompactDensity] = useState(false);

  const visibleCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((c) => c.title.toLowerCase().includes(q));
  }, [cards, searchQuery]);

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    createKanbanCard({
      title: newTitle.trim(),
      column: focusedColumn ?? 'todo',
      sessionId: activeSessionId,
    });
    setNewTitle('');
  };

  const handleOpenCardChat = (sessionId: string | null) => {
    if (sessionId) {
      setActiveSession(sessionId);
    } else {
      void createNewSession().catch((err: unknown) => {
        console.warn('[KanbanBoardView] Failed to create linked session:', err);
      });
    }
    openSurface('workspace');
  };

  const handleStartEdit = (cardId: string, currentTitle: string) => {
    setEditingCardId(cardId);
    setEditingTitle(currentTitle);
  };

  const handleCommitEdit = (cardId: string) => {
    if (editingTitle.trim()) {
      updateKanbanCardTitle(cardId, editingTitle);
    }
    setEditingCardId(null);
    setEditingTitle('');
  };

  const handleDropOnColumn = (colId: KanbanColumnId) => {
    if (draggedCardId) {
      moveKanbanCard(draggedCardId, colId);
    }
    setDraggedCardId(null);
    setDragOverCol(null);
  };

  const columnsToRender = focusedColumn
    ? COLUMNS.filter((c) => c.id === focusedColumn)
    : COLUMNS;

  return (
    <div
      data-testid="kanban-board-view"
      className="flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden"
    >
      <header className="min-h-12 px-5 py-2 border-b border-zv-line flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              aria-label={t('action.back')}
            >
              <IconArrowLeft size={16} />
            </button>
          )}
          <IconLayoutKanban size={16} className="text-zv-accent" />
          <h1 className="text-sm font-semibold text-zv-primary">{t('kanban.title')}</h1>
          <span className="rounded-full bg-zv-sunken px-2 py-0.5 text-[10.5px] font-mono text-zv-muted">
            {cards.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <IconSearch size={13} className="absolute left-2.5 text-zv-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('common.search')}
              data-testid="kanban-search-input"
              className="w-40 sm:w-44 rounded-lg border border-zv-line bg-zv-raised pl-7 pr-2.5 py-1 text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent transition-colors"
            />
          </div>

          <button
            type="button"
            data-testid="kanban-density-toggle"
            onClick={() => setCompactDensity((prev) => !prev)}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              compactDensity
                ? 'border-zv-line-accent bg-zv-accent-soft text-zv-accent'
                : 'border-zv-line bg-zv-raised text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={t('kanban.title')}
            aria-label={t('kanban.title')}
          >
            <IconLayoutColumns size={14} />
          </button>

          <form onSubmit={handleAddCard} className="flex items-center gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t('kanban.newCard')}
              data-testid="kanban-new-card-input"
              className="w-44 sm:w-56 rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1 text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent transition-colors"
            />
            <button
              type="submit"
              data-testid="kanban-add-card-btn"
              className="inline-flex items-center gap-1 rounded-lg bg-zv-accent-solid px-2.5 py-1 text-xs font-medium text-zv-accent-contrast hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
            >
              <IconPlus size={13} />
              <span>{t('kanban.newCard')}</span>
            </button>
          </form>
        </div>
      </header>

      <div
        className={`flex-1 min-h-0 grid gap-4 p-5 overflow-auto transition-all duration-200 ${
          focusedColumn ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'
        }`}
      >
        {columnsToRender.map((col) => {
          const colIdx = COLUMNS.findIndex((c) => c.id === col.id);
          const colCards = visibleCards.filter((c) => c.column === col.id);
          const isDropTarget = dragOverCol === col.id;
          const isFocused = focusedColumn === col.id;

          return (
            <section
              key={col.id}
              data-testid={`kanban-col-${col.id}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverCol !== col.id) setDragOverCol(col.id);
              }}
              onDragLeave={() => {
                if (dragOverCol === col.id) setDragOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnColumn(col.id);
              }}
              className={`flex flex-col rounded-2xl border p-3 gap-2.5 min-h-[240px] transition-all duration-200 ${
                isDropTarget
                  ? 'border-zv-accent bg-zv-accent-soft/20 shadow-zv-md'
                  : 'border-zv-line bg-zv-surface/65'
              }`}
            >
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zv-muted">
                    {t(col.labelKey)}
                  </h2>
                  <span className="rounded-full bg-zv-sunken px-2 py-0.5 text-[10.5px] font-mono text-zv-muted">
                    {colCards.length}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid={`kanban-focus-col-${col.id}`}
                  onClick={() => setFocusedColumn(isFocused ? null : col.id)}
                  className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  aria-label={isFocused ? t('action.close') : t(col.labelKey)}
                >
                  {isFocused ? <IconMinimize size={13} /> : <IconMaximize size={13} />}
                </button>
              </div>

              <div className={`flex flex-col ${compactDensity ? 'gap-1.5' : 'gap-2.5'}`}>
                {colCards.map((card) => {
                  const isDragging = draggedCardId === card.id;
                  const isEditing = editingCardId === card.id;

                  return (
                    <div
                      key={card.id}
                      draggable={!isEditing}
                      onDragStart={() => setDraggedCardId(card.id)}
                      onDragEnd={() => {
                        setDraggedCardId(null);
                        setDragOverCol(null);
                      }}
                      data-testid={`kanban-card-${card.id}`}
                      className={`group rounded-xl border border-zv-line bg-zv-raised shadow-zv-sm transition-all duration-200 hover:border-zv-line-strong hover:-translate-y-0.5 hover:shadow-zv-md ${
                        compactDensity ? 'p-2 space-y-1.5' : 'p-3 space-y-2'
                      } ${isDragging ? 'opacity-50 scale-[0.98] border-zv-accent' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0 flex-1">
                          <IconGripVertical
                            size={13}
                            className="mt-0.5 shrink-0 text-zv-muted/60 group-hover:text-zv-muted cursor-grab"
                          />
                          {isEditing ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                handleCommitEdit(card.id);
                              }}
                              className="flex items-center gap-1 flex-1 min-w-0"
                            >
                              <input
                                type="text"
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                autoFocus
                                data-testid={`kanban-edit-input-${card.id}`}
                                className="flex-1 min-w-0 rounded border border-zv-accent bg-zv-sunken px-1.5 py-0.5 text-xs text-zv-primary focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="p-0.5 rounded text-zv-accent hover:bg-zv-hover cursor-pointer"
                                aria-label={t('action.save')}
                              >
                                <IconCheck size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCardId(null)}
                                className="p-0.5 rounded text-zv-muted hover:text-zv-primary cursor-pointer"
                                aria-label={t('action.cancel')}
                              >
                                <IconX size={12} />
                              </button>
                            </form>
                          ) : (
                            <span
                              onDoubleClick={() => handleStartEdit(card.id, card.title)}
                              className="text-xs font-medium text-zv-primary leading-snug break-words"
                            >
                              {card.title}
                            </span>
                          )}
                        </div>

                        {!isEditing && (
                          <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              data-testid={`kanban-edit-btn-${card.id}`}
                              onClick={() => handleStartEdit(card.id, card.title)}
                              className="p-0.5 rounded text-zv-muted hover:text-zv-primary cursor-pointer"
                              aria-label={t('kanban.editCard')}
                            >
                              <IconPencil size={12} />
                            </button>
                            <button
                              type="button"
                              data-testid={`kanban-delete-btn-${card.id}`}
                              onClick={() => deleteKanbanCard(card.id)}
                              className="p-0.5 rounded text-zv-muted hover:text-zv-danger cursor-pointer"
                              aria-label={t('kanban.deleteCard')}
                            >
                              <IconTrash size={12} />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-zv-line-subtle">
                        <button
                          type="button"
                          data-testid={`kanban-open-chat-${card.id}`}
                          onClick={() => handleOpenCardChat(card.sessionId)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-zv-accent hover:underline cursor-pointer"
                        >
                          <IconMessageCircle size={12} />
                          <span>{t('kanban.openChat')}</span>
                        </button>

                        <div className="flex items-center gap-1">
                          {colIdx > 0 && (
                            <button
                              type="button"
                              data-testid={`kanban-move-prev-${card.id}`}
                              onClick={() => moveKanbanCard(card.id, COLUMNS[colIdx - 1]!.id)}
                              className="inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                              aria-label={t(COLUMNS[colIdx - 1]!.labelKey)}
                            >
                              <IconArrowLeft size={11} />
                            </button>
                          )}
                          {colIdx < COLUMNS.length - 1 && (
                            <button
                              type="button"
                              data-testid={`kanban-move-next-${card.id}`}
                              onClick={() => moveKanbanCard(card.id, COLUMNS[colIdx + 1]!.id)}
                              className="inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                              aria-label={t(COLUMNS[colIdx + 1]!.labelKey)}
                            >
                              <IconArrowRight size={11} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
