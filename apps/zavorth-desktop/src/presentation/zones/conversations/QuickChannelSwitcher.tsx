import { useTranslator } from '@zavorth/ui';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconFolderPlus,
  IconHash,
  IconLock,
  IconPlus,
  IconSearch,
} from '@tabler/icons-react';
import type { Channel, ConversationCategory } from '@zavorth/gateway-client-core';
import { botsStore } from '@/core/session/SessionBus';
import { renderCustomGlyph } from './CategorySettingsDialog';
import { ConversationAvatar } from './ConversationAvatar';

export interface QuickChannelSwitcherProps {
  readonly open: boolean;
  readonly channels: readonly Channel[];
  readonly categories: readonly ConversationCategory[];
  readonly onSelectChannel: (channel: Channel) => void;
  readonly onCreateChannel?: () => void;
  readonly onCreateCategory?: () => void;
  readonly onClose: () => void;
}

type SwitcherItem =
  | { readonly kind: 'channel'; readonly channel: Channel; readonly categoryName: string | null }
  | { readonly kind: 'action'; readonly id: 'new-channel' | 'new-category'; readonly label: string };

export const QuickChannelSwitcher: React.FC<QuickChannelSwitcherProps> = ({
  open,
  channels,
  categories,
  onSelectChannel,
  onCreateChannel,
  onCreateCategory,
  onClose,
}) => {
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const uiT = useTranslator();
  const bots = useStore(botsStore);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const categoryMap = useMemo(() => {
    const map = new Map<string, ConversationCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const items = useMemo<readonly SwitcherItem[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedChannels: SwitcherItem[] = channels
      .filter((ch) => {
        if (!q) return true;
        const catName = ch.categoryId ? (categoryMap.get(ch.categoryId)?.name ?? '') : '';
        return (
          ch.name.toLowerCase().includes(q) ||
          (ch.topic ?? '').toLowerCase().includes(q) ||
          catName.toLowerCase().includes(q)
        );
      })
      .map((channel) => ({
        kind: 'channel',
        channel,
        categoryName: channel.categoryId ? (categoryMap.get(channel.categoryId)?.name ?? null) : null,
      }));

    const actions: SwitcherItem[] = [];
    if (onCreateChannel) {
      actions.push({
        kind: 'action',
        id: 'new-channel',
        label: uiT('conversations.ui.create_new_channel'),
      });
    }
    if (onCreateCategory) {
      actions.push({
        kind: 'action',
        id: 'new-category',
        label: uiT('conversations.ui.create_new_category'),
      });
    }
    return [...matchedChannels, ...actions];
  }, [channels, categoryMap, query, onCreateChannel, onCreateCategory, isPt]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const executeItem = (item: SwitcherItem | undefined): void => {
    if (!item) return;
    if (item.kind === 'channel') {
      onSelectChannel(item.channel);
      onClose();
    } else if (item.id === 'new-channel') {
      onClose();
      onCreateChannel?.();
    } else if (item.id === 'new-category') {
      onClose();
      onCreateCategory?.();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={uiT('conversations.ui.jump_to_channel_or_conversation')}
      data-testid="quick-channel-switcher"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/25 px-4 pt-[14vh] backdrop-blur-[2px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[500px] overflow-hidden rounded-2xl border border-zv-line bg-zv-canvas shadow-[0_24px_60px_rgba(0,0,0,0.18)] motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-150">
        <div className="flex items-center gap-2.5 border-b border-zv-line/80 px-4 py-3">
          <IconSearch size={16} stroke={1.8} className="shrink-0 text-zv-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (items.length > 0 ? (i + 1) % items.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => (items.length > 0 ? (i - 1 + items.length) % items.length : 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeItem(items[activeIndex]);
              }
            }}
            placeholder={uiT('conversations.ui.jump_to_channel_category_or_dm')}
            data-testid="quick-switcher-input"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-zv-primary placeholder:text-zv-muted focus:outline-none"
          />
          <kbd className="rounded-md border border-zv-line bg-zv-surface px-1.5 py-0.5 font-mono text-[10px] text-zv-muted">
            ESC
          </kbd>
        </div>

        <ul className="max-h-72 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-zv-muted">
              {uiT('conversations.ui.no_matching_channels')}
            </li>
          ) : (
            items.map((item, idx) => {
              const selected = idx === activeIndex;
              if (item.kind === 'action') {
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] transition-colors ${
                        selected ? 'bg-zv-hover text-zv-primary' : 'text-zv-secondary'
                      }`}
                    >
                      {item.id === 'new-channel' ? (
                        <IconPlus size={14} stroke={1.8} className="text-zv-muted" />
                      ) : (
                        <IconFolderPlus size={14} stroke={1.8} className="text-zv-muted" />
                      )}
                      <span className="font-medium">{item.label}</span>
                    </button>
                  </li>
                );
              }

              const ch = item.channel;
              const dmBot =
                ch.kind === 'dm'
                  ? bots.find((b) => (ch.sessionId && b.id === ch.sessionId) || b.name.toLowerCase() === ch.name.toLowerCase())
                  : undefined;

              return (
                <li key={ch.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] transition-colors ${
                      selected ? 'bg-zv-hover text-zv-primary' : 'text-zv-secondary'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {ch.kind === 'dm' ? (
                        <ConversationAvatar
                          kind={ch.sessionId || dmBot ? 'agent' : 'person'}
                          name={dmBot?.name ?? ch.name}
                          size={20}
                          bot={dmBot}
                        />
                      ) : ch.icon ? (
                        renderCustomGlyph(ch.icon, 14, ch.color, 'hash')
                      ) : ch.visibility === 'private' ? (
                        <IconLock size={13.5} stroke={1.7} className="text-zv-muted" />
                      ) : (
                        <IconHash size={14} stroke={1.7} className="text-zv-muted" />
                      )}
                      <span className="truncate font-medium text-zv-primary">
                        {ch.kind === 'dm' ? (dmBot?.name ?? ch.name) : ch.name}
                      </span>
                    </span>
                    {item.categoryName ? (
                      <span className="shrink-0 rounded-md bg-zv-surface px-1.5 py-0.5 text-[10.5px] text-zv-muted">
                        {item.categoryName}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
};
