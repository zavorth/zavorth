import React, { useEffect, useRef, useState } from 'react';
import { IconBrain, IconTrash, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { RecalledMemoryRef } from '../../../core/session/types';

export interface MemoryUsagePillProps {
  readonly memories: readonly RecalledMemoryRef[];
  readonly onForgetMemory?: ((memory: RecalledMemoryRef) => void) | undefined;
}

/**
 * Quiet, clickable indicator showing how many persistent memories informed
 * an assistant turn, with an inline inspector and 1-click forget action.
 */
export const MemoryUsagePill: React.FC<MemoryUsagePillProps> = ({
  memories,
  onForgetMemory,
}) => {
  const t = useTranslator();
  const [isOpen, setIsOpen] = useState(false);
  const [forgottenIds, setForgottenIds] = useState<ReadonlySet<string>>(() => new Set());
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activeMemories = memories.filter((m) => !forgottenIds.has(m.id));
  if (activeMemories.length === 0) return null;

  const handleForget = (memory: RecalledMemoryRef) => {
    setForgottenIds((prev) => new Set([...prev, memory.id]));
    onForgetMemory?.(memory);
  };

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        type="button"
        data-testid="chat-memory-usage-pill"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
          isOpen
            ? 'border-zv-line bg-zv-hover text-zv-primary'
            : 'border-zv-line-subtle/80 bg-zv-raised/55 text-zv-muted hover:border-zv-line hover:text-zv-primary'
        }`}
      >
        <IconBrain size={11} className="text-zv-accent shrink-0" />
        <span className="tabular-nums">{activeMemories.length}</span>
        <span>{t('bots.inspector.memories')}</span>
      </button>

      {isOpen && (
        <div
          data-testid="chat-memory-usage-popover"
          className="absolute left-0 bottom-full mb-1.5 z-40 w-72 max-w-[85vw] rounded-xl border border-zv-line bg-zv-surface/95 backdrop-blur-md p-2 shadow-zv-xl flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between px-1 pb-1 border-b border-zv-line-subtle/70">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zv-primary">
              <IconBrain size={12} className="text-zv-accent" />
              <span>{t('bots.inspector.memories')}</span>
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={t('action.close')}
              className="p-0.5 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
            >
              <IconX size={12} />
            </button>
          </div>
          <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
            {activeMemories.map((memory) => (
              <div
                key={memory.id}
                data-testid="chat-memory-usage-item"
                className="group/mem flex items-start justify-between gap-2 rounded-lg px-2 py-1.5 bg-zv-raised/50 border border-zv-line-subtle/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] text-zv-primary leading-snug line-clamp-2">
                    {memory.summary}
                  </div>
                  {memory.source && (
                    <div className="mt-0.5 text-[10px] font-mono text-zv-muted truncate">
                      {memory.source}
                    </div>
                  )}
                </div>
                {onForgetMemory && (
                  <button
                    type="button"
                    data-testid={`chat-memory-forget-${memory.id}`}
                    onClick={() => handleForget(memory)}
                    title={t('action.delete')}
                    aria-label={t('action.delete')}
                    className="shrink-0 p-1 rounded text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconTrash size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
