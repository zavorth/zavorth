/**
 * Dynamic Source Tray Component
 *
 * Horizontal source pill strip for quick inspection, toggle, removal, and adding sources.
 */

import React, { memo } from 'react';
import { useTranslator } from '@zavorth/ui';
import { Codicon } from '@/components/ui/codicon';
import {
  deleteSource,
  toggleSourceActive,
  type CodexSourceItem,
} from '@/store/codex';
import { cn } from '@/lib/utils';

export interface CodexSourceTrayProps {
  readonly codexId: string;
  readonly sources: readonly CodexSourceItem[];
  readonly onOpenAddSource: () => void;
}

function resolveSourceIcon(mimeType: string, filename: string): string {
  if (mimeType.includes('audio')) return 'mic';
  if (mimeType.includes('html') || filename.startsWith('http')) return 'globe';
  if (filename.endsWith('.md') || filename.endsWith('.txt')) return 'file-text';
  if (filename.endsWith('.ts') || filename.endsWith('.js') || filename.endsWith('.json')) return 'file-code';
  return 'file';
}

export const CodexSourceTray = memo(function CodexSourceTray({
  codexId,
  sources,
  onOpenAddSource,
}: CodexSourceTrayProps) {
  const t = useTranslator();
  const activeCount = sources.filter((s) => s.isActive).length;

  return (
    <div className="flex w-full items-center justify-between border-b border-(--ui-stroke-tertiary)/60 bg-(--ui-background)/90 px-6 py-2 backdrop-blur-xs select-none">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-foreground">{t('codex.tray.title')}</span>
          <span className="rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2 py-0.2 text-[10px] text-(--ui-text-tertiary)">
            {t('codex.tray.activeSummary', { active: activeCount, total: sources.length })}
          </span>
        </div>

        {sources.length === 0 ? (
          <span className="text-xs text-(--ui-text-tertiary) italic">
            {t('codex.tray.empty')}
          </span>
        ) : (
          sources.map((source) => {
            const icon = resolveSourceIcon(source.mimeType, source.title);
            return (
              <div
                key={source.id}
                className={cn(
                  'group flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-all duration-150',
                  source.isActive
                    ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs'
                    : 'border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/40 text-(--ui-text-tertiary) opacity-70 hover:opacity-100',
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    void toggleSourceActive(codexId, source.id).catch(() => {});
                  }}
                  title={t('codex.tray.toggleTooltip')}
                  className={cn(
                    'flex size-3.5 shrink-0 items-center justify-center rounded-full border transition-all',
                    source.isActive
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-(--ui-stroke-secondary) bg-transparent hover:border-foreground',
                  )}
                >
                  {source.isActive && <Codicon name="check" className="size-2 stroke-[3]" />}
                </button>

                <Codicon
                  name={icon}
                  className={cn(
                    'size-3.5 shrink-0',
                    source.isActive ? 'text-foreground' : 'text-(--ui-text-tertiary)',
                  )}
                />

                <span className="max-w-[180px] truncate text-xs font-medium text-foreground" title={source.title}>
                  {source.title}
                </span>

                <span className="text-[10px] text-(--ui-text-tertiary)">
                  {t('codex.sources.chunksShort', { count: source.chunkCount })}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteSource(codexId, source.id).catch(() => {});
                  }}
                  title={t('codex.tray.deleteTooltip')}
                  className="ml-0.5 rounded-full p-0.5 text-(--ui-text-tertiary) opacity-60 hover:text-foreground hover:opacity-100"
                >
                  <Codicon name="close" className="size-2.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      <button
        onClick={onOpenAddSource}
        className="flex items-center gap-1.5 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 px-3 py-1 text-xs font-medium text-foreground shadow-2xs transition-all hover:bg-(--ui-control-hover-background)"
        type="button"
      >
        <Codicon name="add" className="size-3 text-(--ui-text-tertiary)" />
        <span>{t('codex.tray.add')}</span>
      </button>
    </div>
  );
});
