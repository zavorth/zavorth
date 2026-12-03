import React, { useState, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowUp,
  IconArrowDown,
  IconGripVertical,
  IconArrowBackUp,
  IconPencil,
  IconBolt,
  IconCornerDownLeft,
  IconX,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
  IconPaperclip,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $composerQueueRoot,
  cancelQueuedPrompt,
  clearSessionQueue,
  getSessionQueueSnapshot,
  isSteerableEntry,
  moveQueuedPromptDown,
  moveQueuedPromptUp,
  parkSessionQueue,
  reorderQueuedPrompts,
  resumeSessionQueue,
  undoLastQueueMutation,
  type QueueScopeInput,
  type QueuedPromptEntry,
} from '../../../core/composer/composerQueueStore';

export interface ComposerQueueTrayProps {
  readonly scope: QueueScopeInput;
  readonly isBusy?: boolean;
  readonly onSteerEntry?: (entry: QueuedPromptEntry) => void;
  readonly onSendEntryNow?: (entry: QueuedPromptEntry) => void;
  readonly onBeginEdit?: (entry: QueuedPromptEntry) => void;
}

function calculateNextOrder(
  entries: readonly QueuedPromptEntry[],
  draggedId: string,
  targetId: string,
): readonly string[] {
  const ids = entries.map((entry) => entry.id);
  const sourceIndex = ids.indexOf(draggedId);
  const targetIndex = ids.indexOf(targetId);
  if (sourceIndex === -1 || targetIndex === -1 || sourceIndex === targetIndex) {
    return ids;
  }
  const next = [...ids];
  const [removed] = next.splice(sourceIndex, 1);
  if (!removed) return ids;
  next.splice(targetIndex, 0, removed);
  return next;
}

export const ComposerQueueTray: React.FC<ComposerQueueTrayProps> = ({
  scope,
  isBusy = false,
  onSteerEntry,
  onSendEntryNow,
  onBeginEdit,
}) => {
  const t = useTranslator();
  useStore($composerQueueRoot);
  const queueState = getSessionQueueSnapshot(scope);
  const entries = queueState.entries;
  const drainingEntryId = queueState.drainingEntryId;
  const undoCount = queueState.undoStack.length;
  const isParked = queueState.parkReason !== null;
  const isOffline = queueState.parkReason === 'gateway-offline';

  const [draggedEntryId, setDraggedEntryId] = useState<string | null>(null);

  const handleDropOnItem = useCallback(
    (targetId: string) => {
      if (!draggedEntryId || draggedEntryId === targetId) {
        setDraggedEntryId(null);
        return;
      }
      const nextOrderedIds = calculateNextOrder(entries, draggedEntryId, targetId);
      reorderQueuedPrompts(scope, nextOrderedIds);
      setDraggedEntryId(null);
    },
    [draggedEntryId, entries, scope],
  );

  if (entries.length === 0) {
    return null;
  }

  const showMultiControls = entries.length >= 2;

  return (
    <div
      role="region"
      aria-label={t('composer.queue.title')}
      data-testid="composer-queue-tray"
      className="modal-surface border border-zv-line rounded-xl p-2 select-none shadow-zv-sm animate-in fade-in duration-150 flex flex-col gap-1.5"
    >
      <div className="flex items-center justify-between px-1 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="font-medium text-zv-primary">
            {t('composer.queue.title')} ({entries.length})
          </span>
          {isOffline && (
            <span
              role="status"
              className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zv-overlay text-zv-muted border border-zv-line"
            >
              {t('composer.queue.parkedOffline')}
            </span>
          )}
          {!isOffline && isParked && (
            <span
              role="status"
              className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zv-overlay text-zv-muted border border-zv-line"
            >
              {t('composer.queue.parkedHalted')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="queue-undo-btn"
            disabled={undoCount === 0 || drainingEntryId !== null}
            onClick={() => undoLastQueueMutation(scope)}
            aria-label={t('composer.queue.undo')}
            className="w-6 h-6 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <IconArrowBackUp size={13} />
          </button>

          <button
            type="button"
            data-testid={isParked ? 'queue-resume-btn' : 'queue-pause-btn'}
            onClick={() => (isParked ? resumeSessionQueue(scope) : parkSessionQueue(scope))}
            aria-label={isParked ? t('composer.queue.resume') : t('composer.queue.pause')}
            className="w-6 h-6 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors"
          >
            {isParked ? <IconPlayerPlay size={12} /> : <IconPlayerPause size={12} />}
          </button>

          <button
            type="button"
            data-testid="queue-clear-btn"
            disabled={drainingEntryId !== null}
            onClick={() => clearSessionQueue(scope)}
            aria-label={t('composer.queue.clearAll')}
            className="w-6 h-6 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <IconTrash size={12} />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1 max-h-[180px] overflow-y-auto custom-scrollbar">
        {entries.map((entry, index) => {
          const isDraining = entry.id === drainingEntryId;
          const isEditing = queueState.editingEntry?.entryId === entry.id;
          const steerable = isSteerableEntry(entry);

          return (
            <div
              key={entry.id}
              data-testid="composer-queue-item"
              data-entry-id={entry.id}
              draggable={showMultiControls && !isDraining}
              onDragStart={() => setDraggedEntryId(entry.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDropOnItem(entry.id)}
              className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border transition-colors ${
                isDraining
                  ? 'border-zv-line-strong bg-zv-overlay opacity-60'
                  : isEditing
                    ? 'border-zv-accent-solid bg-zv-raised'
                    : 'border-zv-line bg-zv-canvas hover:bg-zv-hover'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {showMultiControls && (
                  <button
                    type="button"
                    data-testid="queue-drag-handle"
                    disabled={isDraining}
                    aria-label={t('composer.queue.drag')}
                    className="cursor-grab active:cursor-grabbing text-zv-muted hover:text-zv-primary shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <IconGripVertical size={13} />
                  </button>
                )}

                <span className="text-[10px] font-mono text-zv-muted shrink-0">
                  #{index + 1}
                </span>

                <span className="text-[12px] text-zv-primary truncate font-normal">
                  {entry.text}
                </span>

                {entry.attachments.length > 0 && (
                  <span
                    className="flex items-center gap-0.5 px-1 py-0.2 rounded text-[10px] bg-zv-raised text-zv-muted shrink-0"
                    title={entry.attachments.map((a) => a.label).join(', ')}
                  >
                    <IconPaperclip size={10} />
                    <span>{entry.attachments.length}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {isBusy && steerable && (
                  <button
                    type="button"
                    data-testid="queue-steer-btn"
                    disabled={isDraining}
                    onClick={() => onSteerEntry?.(entry)}
                    aria-label={t('composer.queue.steer')}
                    className="w-5 h-5 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <IconBolt size={12} />
                  </button>
                )}

                <button
                  type="button"
                  data-testid="queue-send-btn"
                  disabled={isDraining}
                  onClick={() => onSendEntryNow?.(entry)}
                  aria-label={t('composer.queue.sendNow')}
                  className="w-5 h-5 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <IconCornerDownLeft size={12} />
                </button>

                <button
                  type="button"
                  data-testid="queue-edit-btn"
                  disabled={isDraining}
                  onClick={() => onBeginEdit?.(entry)}
                  aria-label={t('composer.queue.edit')}
                  className="w-5 h-5 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <IconPencil size={12} />
                </button>

                {showMultiControls && (
                  <>
                    <button
                      type="button"
                      data-testid="queue-move-up-btn"
                      disabled={index === 0 || isDraining}
                      onClick={() => moveQueuedPromptUp(scope, entry.id)}
                      aria-label={t('composer.queue.moveUp')}
                      className="w-5 h-5 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      <IconArrowUp size={12} />
                    </button>

                    <button
                      type="button"
                      data-testid="queue-move-down-btn"
                      disabled={index === entries.length - 1 || isDraining}
                      onClick={() => moveQueuedPromptDown(scope, entry.id)}
                      aria-label={t('composer.queue.moveDown')}
                      className="w-5 h-5 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      <IconArrowDown size={12} />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  data-testid="queue-cancel-btn"
                  disabled={isDraining}
                  onClick={() => cancelQueuedPrompt(scope, entry.id)}
                  aria-label={t('composer.queue.cancel')}
                  className="w-5 h-5 rounded flex items-center justify-center text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <IconX size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
