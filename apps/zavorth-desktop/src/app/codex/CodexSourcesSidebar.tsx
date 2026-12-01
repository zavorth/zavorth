/**
 * Codex Sources Sidebar Component
 *
 * High-density, scalable checklist sidebar for active grounding sources:
 * - Instant search filter & category chips
 * - Scope toggle (Sources Only vs Sources + Web)
 * - Bulk select/deselect & click-to-inspect modal trigger
 */

import React, { memo, useMemo, useState } from 'react';
import {
  IconBook,
  IconCheck,
  IconLayoutSidebar,
  IconLock,
  IconPlus,
  IconWorld,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { Codicon } from '@/components/ui/codicon';
import {
  deleteSource,
  setCodexScopeMode,
  toggleSourceActive,
  type CodexScopeMode,
  type CodexSourceItem,
} from '@/store/codex';
import { cn } from '@/lib/utils';

export interface CodexSourcesSidebarProps {
  readonly codexId: string;
  readonly sources: readonly CodexSourceItem[];
  readonly scopeMode: CodexScopeMode;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onOpenAddSource: () => void;
  readonly onSelectSource?: (source: CodexSourceItem) => void;
}

type FilterCategory = 'all' | 'docs' | 'audio' | 'web';

function resolveSourceIcon(mimeType: string, filename: string): string {
  if (mimeType.includes('audio')) return 'mic';
  if (mimeType.includes('html') || filename.startsWith('http')) return 'globe';
  if (filename.endsWith('.md') || filename.endsWith('.txt')) return 'file-text';
  if (filename.endsWith('.ts') || filename.endsWith('.js') || filename.endsWith('.json')) return 'file-code';
  return 'file';
}

function resolveSourceCategory(mimeType: string, filename: string): 'docs' | 'audio' | 'web' {
  if (mimeType.includes('audio')) return 'audio';
  if (mimeType.includes('html') || filename.startsWith('http')) return 'web';
  return 'docs';
}

export const CodexSourcesSidebar = memo(function CodexSourcesSidebar({
  codexId,
  sources,
  scopeMode,
  isOpen,
  onClose,
  onOpenAddSource,
  onSelectSource,
}: CodexSourcesSidebarProps) {
  const t = useTranslator();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('all');

  const filteredSources = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return sources.filter((source) => {
      const matchesSearch =
        query === '' ||
        source.title.toLowerCase().includes(query) ||
        source.originalFilename.toLowerCase().includes(query);

      if (!matchesSearch) return false;
      if (selectedCategory === 'all') return true;
      return resolveSourceCategory(source.mimeType, source.title) === selectedCategory;
    });
  }, [sources, searchQuery, selectedCategory]);

  const countsByCategory = useMemo(() => {
    const docs = sources.filter((s) => resolveSourceCategory(s.mimeType, s.title) === 'docs').length;
    const audio = sources.filter((s) => resolveSourceCategory(s.mimeType, s.title) === 'audio').length;
    const web = sources.filter((s) => resolveSourceCategory(s.mimeType, s.title) === 'web').length;
    return { all: sources.length, docs, audio, web };
  }, [sources]);

  if (!isOpen) return null;

  const activeCount = sources.filter((s) => s.isActive).length;
  const allActive = sources.length > 0 && activeCount === sources.length;

  const handleToggleAll = () => {
    const targetState = !allActive;
    for (const source of sources) {
      if (source.isActive !== targetState) {
        void toggleSourceActive(codexId, source.id).catch(() => {});
      }
    }
  };

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-(--ui-stroke-tertiary)/70 bg-(--ui-background) select-none transition-all">
      <div className="flex h-13 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/60 px-4">
        <div className="flex items-center gap-2">
          <IconBook className="size-4.5 text-(--ui-text-secondary)" stroke={2} />
          <span className="text-xs font-semibold text-foreground">{t('codex.sources.headerTitle')}</span>
          <span className="rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2 py-0.2 font-mono text-[10px] text-(--ui-text-secondary)">
            {activeCount}/{sources.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          title={t('codex.sources.hidePanel')}
          aria-label={t('codex.sources.hidePanel')}
          className="rounded-lg p-1 text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
        >
          <IconLayoutSidebar className="size-4" stroke={2} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 overflow-hidden p-3.5">
        <div className="flex flex-col gap-1">
          <span className="px-0.5 text-[10px] font-medium text-(--ui-text-tertiary)">
            {t('codex.sources.scopeLabel')}
          </span>
          <div className="flex items-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => {
                void setCodexScopeMode(codexId, 'strict_sources').catch(() => {});
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1 text-xs font-medium transition-all',
                scopeMode === 'strict_sources'
                  ? 'bg-foreground font-semibold text-background shadow-xs'
                  : 'text-(--ui-text-tertiary) hover:text-foreground',
              )}
            >
              <IconLock className="size-3" stroke={2.5} />
              <span>{t('codex.sources.scopeStrict')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void setCodexScopeMode(codexId, 'sources_and_agent_web').catch(() => {});
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1 text-xs font-medium transition-all',
                scopeMode === 'sources_and_agent_web'
                  ? 'bg-foreground font-semibold text-background shadow-xs'
                  : 'text-(--ui-text-tertiary) hover:text-foreground',
              )}
            >
              <IconWorld className="size-3" stroke={2.5} />
              <span>{t('codex.sources.scopeWeb')}</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAddSource}
          className="flex h-8.5 w-full items-center justify-center gap-2 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-control-background) text-xs font-medium text-foreground shadow-2xs transition-all hover:bg-(--ui-control-hover-background) active:scale-[0.98]"
        >
          <IconPlus className="size-3.5" stroke={2.5} />
          <span>{t('codex.sources.addButton')}</span>
        </button>

        <div className="flex flex-col gap-1.5 pt-1">
          <div className="relative flex items-center">
            <Codicon name="search" className="absolute left-2.5 size-3.5 text-(--ui-text-tertiary)" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('codex.sources.searchPlaceholder')}
              className="h-7.5 w-full rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/70 pr-7 pl-8 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-foreground focus:outline-hidden"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('action.clearSearch')}
                className="absolute right-2 text-(--ui-text-tertiary) hover:text-foreground"
              >
                <Codicon name="close" className="size-3" />
              </button>
            )}
          </div>

          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: t('codex.sources.filterAll', { count: countsByCategory.all }) },
                { id: 'docs', label: t('codex.sources.filterDocs', { count: countsByCategory.docs }) },
                { id: 'audio', label: t('codex.sources.filterAudio', { count: countsByCategory.audio }) },
                { id: 'web', label: t('codex.sources.filterWeb', { count: countsByCategory.web }) },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSelectedCategory(chip.id)}
                className={cn(
                  'whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-medium transition-colors',
                  selectedCategory === chip.id
                    ? 'bg-foreground font-semibold text-background'
                    : 'text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground',
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-(--ui-stroke-tertiary)/40 px-1 pt-1">
          <span className="text-[11px] font-medium text-(--ui-text-tertiary)">
            {t('codex.sources.checklistLabel')}
          </span>
          {sources.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAll}
              className="text-[10px] font-medium text-(--ui-text-secondary) transition-colors hover:text-foreground"
            >
              {allActive ? t('codex.sources.uncheckAll') : t('codex.sources.selectAll')}
            </button>
          )}
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
          {sources.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-(--ui-stroke-tertiary) p-6 text-center text-xs text-(--ui-text-tertiary)">
              <Codicon name="inbox" className="size-6 opacity-60" />
              <span>{t('codex.sources.empty')}</span>
            </div>
          ) : filteredSources.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1 py-8 text-center text-xs text-(--ui-text-tertiary)">
              <Codicon name="search" className="mb-1 size-4 opacity-50" />
              <span>{t('codex.sources.noMatch', { query: searchQuery })}</span>
            </div>
          ) : (
            filteredSources.map((source) => {
              const icon = resolveSourceIcon(source.mimeType, source.title);
              return (
                <div
                  key={source.id}
                  onClick={() => onSelectSource?.(source)}
                  className={cn(
                    'group relative flex h-9.5 cursor-pointer items-center gap-2 rounded-xl border px-2.5 text-xs transition-all duration-100',
                    source.isActive
                      ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs hover:border-foreground/40'
                      : 'border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/40 text-(--ui-text-tertiary) opacity-70 hover:border-(--ui-stroke-secondary) hover:opacity-100',
                  )}
                  title={t('codex.sources.itemTooltip', { title: source.title })}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleSourceActive(codexId, source.id).catch(() => {});
                    }}
                    title={
                      source.isActive
                        ? t('codex.sources.deactivateTooltip')
                        : t('codex.sources.activateTooltip')
                    }
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded-md border transition-all',
                      source.isActive
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-(--ui-stroke-secondary) bg-transparent hover:border-foreground',
                    )}
                  >
                    {source.isActive && <IconCheck className="size-2.5" stroke={3} />}
                  </button>

                  <Codicon
                    name={icon}
                    className={cn(
                      'size-3.5 shrink-0',
                      source.isActive ? 'text-foreground' : 'text-(--ui-text-tertiary)',
                    )}
                  />

                  <div className="flex min-w-0 flex-1 items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-medium text-foreground" title={source.title}>
                      {source.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-(--ui-text-tertiary)">
                      {t('codex.sources.chunksShort', { count: source.chunkCount })}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <span
                      title={t('codex.sources.previewHint')}
                      className="p-1 text-(--ui-text-tertiary) hover:text-foreground"
                    >
                      <Codicon name="eye" className="size-3" />
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteSource(codexId, source.id).catch(() => {});
                      }}
                      title={t('codex.sources.deleteSource')}
                      className="p-1 text-(--ui-text-tertiary) hover:text-destructive"
                    >
                      <Codicon name="trash" className="size-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
});
