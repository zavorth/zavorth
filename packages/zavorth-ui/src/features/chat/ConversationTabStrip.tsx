import React from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

export interface ConversationTabItem {
  readonly id: string;
  readonly title: string;
  readonly isStreaming?: boolean | undefined;
  readonly isPinned?: boolean | undefined;
}

export interface ConversationTabStripProps {
  readonly tabs: readonly ConversationTabItem[];
  readonly activeTabId: string | null;
  readonly onSelectTab: (tabId: string) => void;
  readonly onCloseTab: (tabId: string) => void;
  readonly onNewTab?: (() => void) | undefined;
}

export function ensureTabOpen(
  tabs: readonly ConversationTabItem[],
  candidate: ConversationTabItem,
): readonly ConversationTabItem[] {
  const existingIndex = tabs.findIndex((item) => item.id === candidate.id);
  if (existingIndex === -1) {
    return [...tabs, candidate];
  }
  const existing = tabs[existingIndex];
  if (
    existing &&
    existing.title === candidate.title &&
    existing.isStreaming === candidate.isStreaming &&
    existing.isPinned === candidate.isPinned
  ) {
    return tabs;
  }
  return tabs.map((item, idx) => (idx === existingIndex ? candidate : item));
}

export function closeConversationTab(
  tabs: readonly ConversationTabItem[],
  activeTabId: string | null,
  targetId: string,
): { readonly tabs: readonly ConversationTabItem[]; readonly nextActiveId: string | null } {
  const index = tabs.findIndex((item) => item.id === targetId);
  if (index === -1) {
    return { tabs, nextActiveId: activeTabId };
  }
  const nextTabs = tabs.filter((item) => item.id !== targetId);
  if (activeTabId !== targetId) {
    return { tabs: nextTabs, nextActiveId: activeTabId };
  }
  const fallback = nextTabs[index] ?? nextTabs[index - 1] ?? null;
  return { tabs: nextTabs, nextActiveId: fallback ? fallback.id : null };
}

export function reorderConversationTab(
  tabs: readonly ConversationTabItem[],
  fromIndex: number,
  toIndex: number,
): readonly ConversationTabItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= tabs.length ||
    toIndex >= tabs.length ||
    fromIndex === toIndex
  ) {
    return tabs;
  }
  const next = [...tabs];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return tabs;
  next.splice(toIndex, 0, moved);
  return next;
}

export const ConversationTabStrip: React.FC<ConversationTabStripProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
}) => {
  const t = useTranslator();

  if (tabs.length === 0) {
    return null;
  }

  return (
    <div
      role="tablist"
      aria-label={t('sidebar.sessions')}
      data-testid="conversation-tab-strip"
      className="flex items-end gap-1 px-2 pt-1.5 bg-zv-canvas border-b border-zv-line overflow-x-auto scrollbar-none shrink-0 select-none"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            data-testid={`conversation-tab-${tab.id}`}
            onMouseDown={(event) => {
              if (event.button === 1) {
                event.preventDefault();
                onCloseTab(tab.id);
              }
            }}
            className={`group zv-animate-enter flex items-center gap-1.5 max-w-[190px] min-w-[96px] px-2.5 py-1.5 rounded-t-lg text-[11.5px] font-medium cursor-pointer transition-colors ${
              isActive
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line shadow-zv-sm'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
            onClick={() => onSelectTab(tab.id)}
          >
            {tab.isStreaming ? (
              <span
                className="w-1.5 h-1.5 rounded-full bg-zv-accent-solid animate-pulse shrink-0"
                aria-hidden="true"
              />
            ) : (
              <Icon name="chrome.message" size={12} className="text-zv-muted shrink-0" />
            )}
            <span className="truncate flex-1">{tab.title}</span>
            {tabs.length > 1 && (
              <button
                type="button"
                aria-label={t('action.close')}
                data-testid={`conversation-tab-close-${tab.id}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onCloseTab(tab.id);
                }}
                className={`p-0.5 rounded hover:bg-zv-active text-zv-muted hover:text-zv-primary transition-opacity ${
                  isActive ? 'opacity-70 hover:opacity-100' : 'opacity-0 group-hover:opacity-70 hover:opacity-100'
                }`}
              >
                <Icon name="chrome.x" size={11} />
              </button>
            )}
          </div>
        );
      })}
      {onNewTab && (
        <button
          type="button"
          onClick={onNewTab}
          title={t('sidebar.newChat')}
          aria-label={t('sidebar.newChat')}
          data-testid="conversation-tab-new"
          className="mb-1 p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
        >
          <Icon name="chrome.plus" size={13} />
        </button>
      )}
    </div>
  );
};
