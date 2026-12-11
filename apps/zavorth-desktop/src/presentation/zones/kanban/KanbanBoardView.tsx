import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconMaximize,
  IconMessageCircle,
  IconMinimize,
  IconPencil,
  IconPlus,
  IconRobot,
  IconSearch,
  IconSparkles,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useToast, useTranslator } from '@zavorth/ui';
import {
  $kanbanCards,
  createKanbanCard,
  cycleKanbanCardPriority,
  deleteKanbanCard,
  moveKanbanCard,
  syncKanbanFromBackend,
  updateKanbanCard,
  type KanbanCard,
  type KanbanColumnId,
  type KanbanPriority,
} from '@/core/kanban/KanbanStore';
import {
  activeSessionIdStore,
  createNewSession,
  dispatchPromptToAgent,
  setActiveSession,
} from '@/core/session/SessionBus';
import { botsStore } from '@/core/gateway/GatewayStores';
import { openSurface } from '@/core/shell/SurfaceBus';
import './kanban.css';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

const COLUMNS: readonly {
  readonly id: KanbanColumnId;
  readonly labelKey: 'kanban.col.todo' | 'kanban.col.inProgress' | 'kanban.col.done';
}[] = [
  { id: 'todo', labelKey: 'kanban.col.todo' },
  { id: 'in_progress', labelKey: 'kanban.col.inProgress' },
  { id: 'done', labelKey: 'kanban.col.done' },
];

const PRIORITY_META: Readonly<
  Record<
    KanbanPriority,
    {
      readonly labelKey:
        | 'kanban.priority.low'
        | 'kanban.priority.medium'
        | 'kanban.priority.high'
        | 'kanban.priority.urgent';
      readonly textClass: string;
    }
  >
> = {
  low: { labelKey: 'kanban.priority.low', textClass: 'text-zv-muted' },
  medium: { labelKey: 'kanban.priority.medium', textClass: 'text-zv-accent' },
  high: { labelKey: 'kanban.priority.high', textClass: 'text-zv-warning' },
  urgent: { labelKey: 'kanban.priority.urgent', textClass: 'text-zv-danger' },
};

interface CardDialogState {
  readonly mode: 'create' | 'edit';
  readonly tab: 'manual' | 'prompt';
  readonly cardId: string | null;
  readonly title: string;
  readonly description: string;
  readonly priority: KanbanPriority;
  readonly column: KanbanColumnId;
  readonly aiPrompt: string;
}

export interface KanbanBoardViewProps {
  readonly onNavigateBack?: () => void;
}

export const KanbanBoardView: React.FC<KanbanBoardViewProps> = ({ onNavigateBack }) => {
  const t = useTranslator();
  const toast = useToast();
  const cards = useStore($kanbanCards);
  const activeSessionId = useStore(activeSessionIdStore);
  const bots = useStore(botsStore);

  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<KanbanPriority | 'all'>('all');
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanColumnId | null>(null);
  const [lastMovedCardId, setLastMovedCardId] = useState<string | null>(null);
  const [focusedColumn, setFocusedColumn] = useState<KanbanColumnId | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [drawerTitle, setDrawerTitle] = useState('');
  const [drawerDesc, setDrawerDesc] = useState('');
  const [dialog, setDialog] = useState<CardDialogState | null>(null);
  const [isSendingPrompt, setIsSendingPrompt] = useState(false);
  const landTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void syncKanbanFromBackend();
    const timer = window.setInterval(() => {
      void syncKanbanFromBackend();
    }, 4000);
    return () => {
      window.clearInterval(timer);
      if (landTimerRef.current !== null) {
        window.clearTimeout(landTimerRef.current);
      }
    };
  }, []);

  const triggerLandHighlight = (cardId: string) => {
    setLastMovedCardId(cardId);
    if (landTimerRef.current !== null) {
      window.clearTimeout(landTimerRef.current);
    }
    landTimerRef.current = window.setTimeout(() => {
      setLastMovedCardId(null);
    }, 560);
  };

  const selectedCard = useMemo(
    () => (selectedCardId ? cards.find((c) => c.id === selectedCardId) ?? null : null),
    [cards, selectedCardId],
  );

  useEffect(() => {
    if (selectedCard) {
      setDrawerTitle(selectedCard.title);
      setDrawerDesc(selectedCard.description ?? '');
    }
  }, [selectedCard?.id, selectedCard?.title, selectedCard?.description]);

  useEffect(() => {
    if (!dialog && !selectedCardId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (dialog) setDialog(null);
        else setSelectedCardId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, selectedCardId]);

  const visibleCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      const matchesPriority =
        priorityFilter === 'all' || (c.priority ?? 'medium') === priorityFilter;
      const matchesQuery =
        !q ||
        c.title.toLowerCase().includes(q) ||
        (c.description?.toLowerCase().includes(q) ?? false);
      return matchesPriority && matchesQuery;
    });
  }, [cards, priorityFilter, searchQuery]);

  const completedCount = useMemo(
    () => cards.filter((c) => c.column === 'done').length,
    [cards],
  );
  const completionPct = cards.length > 0 ? Math.round((completedCount / cards.length) * 100) : 0;

  const openCreateDialog = (
    column: KanbanColumnId = 'todo',
    tab: 'manual' | 'prompt' = 'manual',
  ) => {
    setDialog({
      mode: 'create',
      tab,
      cardId: null,
      title: '',
      description: '',
      priority: priorityFilter === 'all' ? 'medium' : priorityFilter,
      column,
      aiPrompt: '',
    });
  };

  const openEditDialog = (card: KanbanCard) => {
    setDialog({
      mode: 'edit',
      tab: 'manual',
      cardId: card.id,
      title: card.title,
      description: card.description ?? '',
      priority: card.priority ?? 'medium',
      column: card.column,
      aiPrompt: '',
    });
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialog || !dialog.title.trim()) return;
    if (dialog.mode === 'create') {
      const created = createKanbanCard({
        title: dialog.title.trim(),
        description: dialog.description.trim() || undefined,
        priority: dialog.priority,
        column: dialog.column,
        sessionId: activeSessionId,
      });
      triggerLandHighlight(created.id);
    } else if (dialog.cardId) {
      updateKanbanCard(dialog.cardId, {
        title: dialog.title.trim(),
        description: dialog.description.trim(),
        priority: dialog.priority,
        column: dialog.column,
      });
      triggerLandHighlight(dialog.cardId);
    }
    setDialog(null);
  };

  const handleSubmitPromptToAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialog || !dialog.aiPrompt.trim() || isSendingPrompt) return;
    setIsSendingPrompt(true);
    try {
      let targetSessionId = activeSessionIdStore.get();
      if (!targetSessionId) {
        targetSessionId = await createNewSession('Kanban');
      }
      const promptPayload =
        `Use the kanban.manage tool to create or update the appropriate project board card(s) for this request:\n\n${dialog.aiPrompt.trim()}`;
      await dispatchPromptToAgent(promptPayload);
      toast.success(t('kanban.promptSent'));
      setDialog(null);
      window.setTimeout(() => {
        void syncKanbanFromBackend();
      }, 1500);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      toast.error(msg);
    } finally {
      setIsSendingPrompt(false);
    }
  };

  const handleMoveCard = (cardId: string, nextColumn: KanbanColumnId) => {
    moveKanbanCard(cardId, nextColumn);
    triggerLandHighlight(cardId);
  };

  const handleOpenCardChat = (sessionId: string | null) => {
    if (sessionId) {
      setActiveSession(sessionId);
    } else {
      void createNewSession().catch((err: unknown) => {
        rendererLogger.warn('[KanbanBoardView] Failed to create linked session:', err);
      });
    }
    openSurface('workspace');
  };

  const handleDropOnColumn = (colId: KanbanColumnId) => {
    if (draggedCardId) {
      handleMoveCard(draggedCardId, colId);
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
      className="relative flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden"
    >
      {/* Clean Single-Row Header */}
      <header className="px-6 py-4 border-b border-zv-line/80 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className="p-1.5 -ml-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              aria-label={t('action.back')}
            >
              <IconArrowLeft size={16} />
            </button>
          )}
          <div className="flex items-baseline gap-3">
            <h1 className="text-base font-semibold tracking-[-0.015em] text-zv-primary">
              {t('kanban.title')}
            </h1>
            {cards.length > 0 && (
              <div className="flex items-center gap-2.5 text-[13px] text-zv-muted zv-tabular">
                <progress
                  value={completedCount}
                  max={cards.length}
                  className="zv-kanban-progress w-20"
                  aria-label={t('kanban.progressLabel')}
                />
                <span>
                  {completedCount}/{cards.length} ({completionPct}%)
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label={t('kanban.field.priority')}
            className="inline-flex items-center rounded-lg border border-zv-line bg-zv-surface/70 p-0.5 text-[13px]"
          >
            {(['all', 'high', 'urgent'] as const).map((level) => {
              const active = priorityFilter === level;
              return (
                <button
                  key={level}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`kanban-filter-${level}`}
                  onClick={() => setPriorityFilter(level)}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    active
                      ? 'bg-zv-raised text-zv-primary font-medium'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {level === 'all' ? t('common.all') : t(PRIORITY_META[level].labelKey)}
                </button>
              );
            })}
          </div>

          <div className="relative flex items-center">
            <IconSearch size={14} className="absolute left-3 text-zv-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('common.search')}
              data-testid="kanban-search-input"
              className="w-44 sm:w-52 rounded-lg border border-zv-line bg-zv-surface/70 pl-8 pr-3 py-1.5 text-[13px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent focus:bg-zv-canvas transition-colors"
            />
          </div>

          <button
            type="button"
            data-testid="kanban-ai-prompt-btn"
            onClick={() => openCreateDialog(focusedColumn ?? 'todo', 'prompt')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line bg-zv-raised px-3 py-1.5 text-[13px] font-medium text-zv-primary hover:bg-zv-hover active:scale-[0.98] transition-colors cursor-pointer"
          >
            <IconSparkles size={14} className="text-zv-accent" />
            <span>{t('kanban.createWithPrompt')}</span>
          </button>

          <button
            type="button"
            data-testid="kanban-add-card-btn"
            onClick={() => openCreateDialog(focusedColumn ?? 'todo', 'manual')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zv-accent-solid px-3.5 py-1.5 text-[13px] font-medium text-zv-accent-contrast hover:opacity-90 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <IconPlus size={15} />
            <span>{t('kanban.newCard')}</span>
          </button>
        </div>
      </header>

      {/* Open Architectural Column Lanes (Zero Dots, Zero Nested Boxes) */}
      <div
        className={`flex-1 min-h-0 grid divide-y md:divide-y-0 md:divide-x divide-zv-line/60 overflow-auto ${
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
              className={`flex flex-col min-w-0 px-6 py-5 gap-4 min-h-[280px] md:overflow-y-auto transition-colors ${
                isDropTarget ? 'bg-zv-accent-soft/10' : 'bg-transparent'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-2.5">
                  <h2 className="text-sm font-semibold text-zv-primary">
                    {t(col.labelKey)}
                  </h2>
                  <span
                    key={`${col.id}-${colCards.length}`}
                    className="zv-kanban-badge-pop text-[13px] text-zv-muted zv-tabular"
                  >
                    {colCards.length}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid={`kanban-quick-add-btn-${col.id}`}
                    onClick={() => openCreateDialog(col.id, 'manual')}
                    className="p-1.5 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    title={t('kanban.quickAdd')}
                    aria-label={t('kanban.quickAdd')}
                  >
                    <IconPlus size={15} />
                  </button>
                  <button
                    type="button"
                    data-testid={`kanban-focus-col-${col.id}`}
                    onClick={() => setFocusedColumn(isFocused ? null : col.id)}
                    className="p-1.5 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    aria-label={isFocused ? t('action.close') : t(col.labelKey)}
                  >
                    {isFocused ? <IconMinimize size={14} /> : <IconMaximize size={14} />}
                  </button>
                </div>
              </div>

              {isDropTarget && (
                <div className="rounded-xl border border-zv-accent/60 bg-zv-accent-soft/15 px-4 py-2.5 text-center text-[13px] font-medium text-zv-accent">
                  {t('kanban.dropHere')}
                </div>
              )}

              <div className="flex flex-col gap-3 flex-1">
                {colCards.length === 0 && !isDropTarget ? (
                  <div className="py-10 px-4 rounded-xl border border-dashed border-zv-line/60 flex flex-col items-center justify-center gap-2.5 text-center">
                    <p className="text-[12.5px] text-zv-muted">{t('kanban.emptyColumn')}</p>
                    <button
                      type="button"
                      onClick={() => openCreateDialog(col.id, 'manual')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-raised/70 hover:bg-zv-hover px-3 py-1 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                    >
                      <IconPlus size={12} />
                      <span>{t('kanban.quickAdd')}</span>
                    </button>
                  </div>
                ) : (
                  colCards.map((card) => {
                    const isDragging = draggedCardId === card.id;
                    const isLanded = lastMovedCardId === card.id;
                    const priority = card.priority ?? 'medium';
                    const pMeta = PRIORITY_META[priority];

                    return (
                      <article
                        key={card.id}
                        draggable
                        onDragStart={() => setDraggedCardId(card.id)}
                        onDragEnd={() => {
                          setDraggedCardId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => setSelectedCardId(card.id)}
                        onDoubleClick={() => openEditDialog(card)}
                        data-testid={`kanban-card-${card.id}`}
                        className={`zv-kanban-card group rounded-xl border bg-zv-raised/90 hover:border-zv-line-strong hover:bg-zv-raised p-4 space-y-2.5 cursor-pointer ${
                          selectedCardId === card.id ? 'border-zv-accent ring-1 ring-zv-accent/30' : 'border-zv-line/85'
                        } ${
                          isDragging ? 'zv-kanban-card-dragging border-zv-accent' : ''
                        } ${isLanded ? 'zv-kanban-card-landed' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3
                            className={`text-sm font-medium leading-snug line-clamp-2 flex-1 ${
                              col.id === 'done'
                                ? 'text-zv-secondary line-through decoration-zv-muted/60'
                                : 'text-zv-primary'
                            }`}
                          >
                            {card.title}
                          </h3>

                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
                          >
                            <button
                              type="button"
                              data-testid={`kanban-edit-btn-${card.id}`}
                              onClick={() => openEditDialog(card)}
                              className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                              title={t('kanban.editCard')}
                              aria-label={t('kanban.editCard')}
                            >
                              <IconPencil size={14} />
                            </button>
                            <button
                              type="button"
                              data-testid={`kanban-delete-btn-${card.id}`}
                              onClick={() => deleteKanbanCard(card.id)}
                              className="p-1 rounded-md text-zv-muted hover:text-zv-danger hover:bg-zv-danger-soft/50 transition-colors cursor-pointer"
                              title={t('kanban.deleteCard')}
                              aria-label={t('kanban.deleteCard')}
                            >
                              <IconTrash size={14} />
                            </button>
                          </div>
                        </div>

                        {card.description && (
                          <p className="text-sm text-zv-secondary leading-relaxed line-clamp-2">
                            {card.description}
                          </p>
                        )}

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center justify-between gap-3 pt-1"
                        >
                          <div className="flex items-center gap-2 text-[13px] min-w-0">
                            <button
                              type="button"
                              data-testid={`kanban-priority-${card.id}`}
                              onClick={() => {
                                cycleKanbanCardPriority(card.id);
                                triggerLandHighlight(card.id);
                              }}
                              className={`font-medium hover:opacity-80 transition-opacity cursor-pointer ${pMeta.textClass}`}
                            >
                              {t(pMeta.labelKey)}
                            </button>
                            {card.botName && (
                              <>
                                <span className="text-zv-muted/50">·</span>
                                <span className="truncate text-zv-muted">{card.botName}</span>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              data-testid={`kanban-open-chat-${card.id}`}
                              onClick={() => handleOpenCardChat(card.sessionId)}
                              className="p-1 rounded-md text-zv-muted hover:text-zv-accent hover:bg-zv-accent-soft/40 transition-colors cursor-pointer"
                              title={t('kanban.openChat')}
                              aria-label={t('kanban.openChat')}
                            >
                              <IconMessageCircle size={14} />
                            </button>
                            {colIdx > 0 && (
                              <button
                                type="button"
                                data-testid={`kanban-move-prev-${card.id}`}
                                onClick={() => handleMoveCard(card.id, COLUMNS[colIdx - 1]!.id)}
                                className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                                title={t(COLUMNS[colIdx - 1]!.labelKey)}
                                aria-label={t(COLUMNS[colIdx - 1]!.labelKey)}
                              >
                                <IconArrowLeft size={14} />
                              </button>
                            )}
                            {colIdx < COLUMNS.length - 1 && (
                              <button
                                type="button"
                                data-testid={`kanban-move-next-${card.id}`}
                                onClick={() => handleMoveCard(card.id, COLUMNS[colIdx + 1]!.id)}
                                className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                                title={t(COLUMNS[colIdx + 1]!.labelKey)}
                                aria-label={t(COLUMNS[colIdx + 1]!.labelKey)}
                              >
                                <IconArrowRight size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Slide-Over Card Details Drawer */}
      {selectedCard && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/30 backdrop-blur-[1px]"
          onClick={() => setSelectedCardId(null)}
          data-testid="kanban-details-backdrop"
        >
          <aside
            role="dialog"
            aria-label={t('kanban.details.title')}
            data-testid="kanban-details-drawer"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col border-l border-zv-line bg-zv-canvas shadow-zv-xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 border-b border-zv-line px-5 py-3.5 bg-zv-surface/50 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                  {t('kanban.details.title')}
                </span>
              </div>
              <button
                type="button"
                data-testid="kanban-drawer-close"
                onClick={() => setSelectedCardId(null)}
                className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                aria-label={t('action.close')}
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Editable Title */}
              <div className="space-y-1.5">
                <label
                  htmlFor="kanban-drawer-title-input"
                  className="block text-[11.5px] font-medium text-zv-muted"
                >
                  {t('kanban.field.title')}
                </label>
                <input
                  id="kanban-drawer-title-input"
                  data-testid="kanban-drawer-title"
                  type="text"
                  value={drawerTitle}
                  onChange={(e) => setDrawerTitle(e.target.value)}
                  onBlur={() => {
                    const clean = drawerTitle.trim();
                    if (clean && clean !== selectedCard.title) {
                      updateKanbanCard(selectedCard.id, { title: clean });
                    } else if (!clean) {
                      setDrawerTitle(selectedCard.title);
                    }
                  }}
                  className="w-full rounded-lg border border-zv-line bg-zv-surface/50 px-3 py-2 text-[15px] font-semibold text-zv-primary focus:border-zv-accent focus:bg-zv-canvas focus:outline-none transition-colors"
                />
              </div>

              {/* Column & Priority Controls */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="kanban-drawer-column"
                    className="block text-[11.5px] font-medium text-zv-muted"
                  >
                    {t('kanban.field.column')}
                  </label>
                  <select
                    id="kanban-drawer-column"
                    data-testid="kanban-drawer-column"
                    value={selectedCard.column}
                    onChange={(e) => handleMoveCard(selectedCard.id, e.target.value as KanbanColumnId)}
                    className="w-full h-9 rounded-lg border border-zv-line bg-zv-surface/50 px-2.5 text-[13px] text-zv-primary focus:border-zv-accent focus:outline-none cursor-pointer"
                  >
                    {COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {t(c.labelKey)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="kanban-drawer-priority"
                    className="block text-[11.5px] font-medium text-zv-muted"
                  >
                    {t('kanban.field.priority')}
                  </label>
                  <select
                    id="kanban-drawer-priority"
                    data-testid="kanban-drawer-priority"
                    value={selectedCard.priority ?? 'medium'}
                    onChange={(e) => {
                      updateKanbanCard(selectedCard.id, {
                        priority: e.target.value as KanbanPriority,
                      });
                      triggerLandHighlight(selectedCard.id);
                    }}
                    className="w-full h-9 rounded-lg border border-zv-line bg-zv-surface/50 px-2.5 text-[13px] text-zv-primary focus:border-zv-accent focus:outline-none cursor-pointer"
                  >
                    {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                      <option key={p} value={p}>
                        {t(PRIORITY_META[p].labelKey)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Assigned Agent Selector */}
              <div className="space-y-1.5">
                <label
                  htmlFor="kanban-drawer-assignee"
                  className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-muted"
                >
                  <IconRobot size={13} />
                  <span>{t('kanban.details.assignee')}</span>
                </label>
                <select
                  id="kanban-drawer-assignee"
                  data-testid="kanban-drawer-assignee"
                  value={selectedCard.botName ?? ''}
                  onChange={(e) => {
                    const nextBot = e.target.value.trim();
                    updateKanbanCard(selectedCard.id, {
                      botName: nextBot.length > 0 ? nextBot : null,
                    });
                  }}
                  className="w-full h-9 rounded-lg border border-zv-line bg-zv-surface/50 px-2.5 text-[13px] text-zv-primary focus:border-zv-accent focus:outline-none cursor-pointer"
                >
                  <option value="">{t('kanban.details.unassigned')}</option>
                  {bots.map((bot) => (
                    <option key={bot.id} value={bot.name}>
                      {bot.name}
                    </option>
                  ))}
                  {selectedCard.botName && !bots.some((b) => b.name === selectedCard.botName) && (
                    <option value={selectedCard.botName}>{selectedCard.botName}</option>
                  )}
                </select>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <label
                  htmlFor="kanban-drawer-desc"
                  className="block text-[11.5px] font-medium text-zv-muted"
                >
                  {t('kanban.field.description')}
                </label>
                <textarea
                  id="kanban-drawer-desc"
                  data-testid="kanban-drawer-description"
                  rows={5}
                  value={drawerDesc}
                  onChange={(e) => setDrawerDesc(e.target.value)}
                  onBlur={() => {
                    if (drawerDesc.trim() !== (selectedCard.description ?? '').trim()) {
                      updateKanbanCard(selectedCard.id, { description: drawerDesc });
                    }
                  }}
                  placeholder={t('kanban.details.noDescription')}
                  className="w-full resize-y rounded-lg border border-zv-line bg-zv-surface/50 px-3 py-2.5 text-[13px] leading-relaxed text-zv-primary placeholder:text-zv-muted focus:border-zv-accent focus:bg-zv-canvas focus:outline-none transition-colors"
                />
              </div>

              {/* Timestamps */}
              <div className="rounded-xl border border-zv-line/60 bg-zv-surface/35 px-3.5 py-2.5 text-[11.5px] text-zv-muted space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span>{t('kanban.details.created')}</span>
                  <span className="font-mono text-zv-secondary">
                    {new Date(selectedCard.createdAtIso).toLocaleString()}
                  </span>
                </div>
                {selectedCard.updatedAtIso && (
                  <div className="flex items-center justify-between gap-2">
                    <span>{t('kanban.details.updated')}</span>
                    <span className="font-mono text-zv-secondary">
                      {new Date(selectedCard.updatedAtIso).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-zv-line bg-zv-surface/40 px-5 py-3.5 shrink-0">
              <button
                type="button"
                data-testid="kanban-drawer-delete"
                onClick={() => {
                  deleteKanbanCard(selectedCard.id);
                  setSelectedCardId(null);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-zv-danger hover:bg-zv-danger-soft/50 transition-colors cursor-pointer"
              >
                <IconTrash size={14} />
                <span>{t('kanban.deleteCard')}</span>
              </button>

              <button
                type="button"
                data-testid="kanban-drawer-open-chat"
                onClick={() => {
                  setSelectedCardId(null);
                  handleOpenCardChat(selectedCard.sessionId);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zv-primary px-3.5 text-[12.5px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
              >
                <IconMessageCircle size={14} />
                <span>{t('kanban.details.openAgentChat')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Clear Native Form Modal: Manual Fields OR Create with Prompt */}
      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setDialog(null)}
          data-testid="kanban-card-modal-backdrop"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="kanban-card-modal"
            className="zv-kanban-modal w-full max-w-lg rounded-2xl border border-zv-line-strong bg-zv-raised shadow-zv-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-zv-line/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 className="text-base font-semibold text-zv-primary">
                  {dialog.mode === 'create' ? t('kanban.newCard') : t('kanban.editCard')}
                </h2>

                {dialog.mode === 'create' && (
                  <div
                    role="tablist"
                    className="inline-flex items-center rounded-lg border border-zv-line bg-zv-canvas p-0.5 text-[13px]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={dialog.tab === 'manual'}
                      data-testid="kanban-modal-tab-manual"
                      onClick={() => setDialog({ ...dialog, tab: 'manual' })}
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        dialog.tab === 'manual'
                          ? 'bg-zv-raised text-zv-primary font-medium'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {t('kanban.mode.manual')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={dialog.tab === 'prompt'}
                      data-testid="kanban-modal-tab-prompt"
                      onClick={() => setDialog({ ...dialog, tab: 'prompt' })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        dialog.tab === 'prompt'
                          ? 'bg-zv-raised text-zv-accent font-medium'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      <IconSparkles size={13} />
                      <span>{t('kanban.mode.prompt')}</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setDialog(null)}
                className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                aria-label={t('action.close')}
              >
                <IconX size={16} />
              </button>
            </div>

            {dialog.tab === 'prompt' && dialog.mode === 'create' ? (
              <form onSubmit={(e) => void handleSubmitPromptToAgent(e)}>
                <div className="p-6 space-y-3">
                  <label
                    htmlFor="kanban-ai-prompt"
                    className="block text-[13px] font-medium text-zv-secondary"
                  >
                    {t('kanban.promptLabel')}
                  </label>
                  <textarea
                    id="kanban-ai-prompt"
                    rows={4}
                    autoFocus
                    value={dialog.aiPrompt}
                    onChange={(e) => setDialog({ ...dialog, aiPrompt: e.target.value })}
                    placeholder={t('kanban.promptPlaceholder')}
                    data-testid="kanban-modal-prompt-input"
                    className="w-full resize-none rounded-lg border border-zv-line bg-zv-canvas px-3.5 py-2.5 text-sm leading-relaxed text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent transition-colors"
                  />
                </div>

                <div className="px-6 py-4 border-t border-zv-line/80 bg-zv-surface/35 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    className="rounded-lg px-3.5 py-1.5 text-[13px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    {t('action.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={!dialog.aiPrompt.trim() || isSendingPrompt}
                    data-testid="kanban-prompt-submit-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zv-accent-solid px-4 py-1.5 text-[13px] font-medium text-zv-accent-contrast hover:opacity-90 disabled:opacity-45 active:scale-[0.98] transition-transform cursor-pointer"
                  >
                    <IconSparkles size={14} />
                    <span>{t('kanban.promptSubmit')}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveManual}>
                <div className="p-6 space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="kanban-card-title"
                      className="block text-[13px] font-medium text-zv-secondary"
                    >
                      {t('kanban.field.title')}
                    </label>
                    <input
                      id="kanban-card-title"
                      type="text"
                      autoFocus
                      value={dialog.title}
                      onChange={(e) => setDialog({ ...dialog, title: e.target.value })}
                      placeholder={t('kanban.field.title')}
                      data-testid="kanban-modal-title-input"
                      className="w-full rounded-lg border border-zv-line bg-zv-canvas px-3.5 py-2.5 text-sm text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="kanban-card-desc"
                      className="block text-[13px] font-medium text-zv-secondary"
                    >
                      {t('kanban.field.description')}
                    </label>
                    <textarea
                      id="kanban-card-desc"
                      rows={3}
                      value={dialog.description}
                      onChange={(e) => setDialog({ ...dialog, description: e.target.value })}
                      placeholder={t('kanban.descriptionPlaceholder')}
                      data-testid="kanban-modal-desc-input"
                      className="w-full resize-none rounded-lg border border-zv-line bg-zv-canvas px-3.5 py-2.5 text-sm leading-relaxed text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent transition-colors"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="kanban-card-priority"
                        className="block text-[13px] font-medium text-zv-secondary"
                      >
                        {t('kanban.field.priority')}
                      </label>
                      <select
                        id="kanban-card-priority"
                        value={dialog.priority}
                        onChange={(e) =>
                          setDialog({ ...dialog, priority: e.target.value as KanbanPriority })
                        }
                        data-testid="kanban-modal-priority-select"
                        className="w-full rounded-lg border border-zv-line bg-zv-canvas px-3 py-2 text-sm text-zv-primary focus:outline-none focus:border-zv-accent transition-colors cursor-pointer"
                      >
                        {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                          <option key={p} value={p}>
                            {t(PRIORITY_META[p].labelKey)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="kanban-card-column"
                        className="block text-[13px] font-medium text-zv-secondary"
                      >
                        {t('kanban.field.column')}
                      </label>
                      <select
                        id="kanban-card-column"
                        value={dialog.column}
                        onChange={(e) =>
                          setDialog({ ...dialog, column: e.target.value as KanbanColumnId })
                        }
                        data-testid="kanban-modal-col-select"
                        className="w-full rounded-lg border border-zv-line bg-zv-canvas px-3 py-2 text-sm text-zv-primary focus:outline-none focus:border-zv-accent transition-colors cursor-pointer"
                      >
                        {COLUMNS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {t(c.labelKey)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-zv-line/80 bg-zv-surface/35 flex items-center justify-between gap-3">
                  {dialog.mode === 'edit' && dialog.cardId ? (
                    <button
                      type="button"
                      data-testid="kanban-modal-delete-btn"
                      onClick={() => {
                        deleteKanbanCard(dialog.cardId!);
                        setDialog(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-zv-danger hover:bg-zv-danger-soft/50 transition-colors cursor-pointer"
                    >
                      <IconTrash size={14} />
                      <span>{t('kanban.deleteCard')}</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDialog(null)}
                      className="rounded-lg px-3.5 py-1.5 text-[13px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      {t('action.cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={!dialog.title.trim()}
                      data-testid="kanban-modal-save-btn"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zv-accent-solid px-4 py-1.5 text-[13px] font-medium text-zv-accent-contrast hover:opacity-90 disabled:opacity-45 active:scale-[0.98] transition-transform cursor-pointer"
                    >
                      <IconCheck size={14} />
                      <span>{t('action.save')}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
