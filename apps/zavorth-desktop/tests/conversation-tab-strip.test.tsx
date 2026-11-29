// @vitest-environment jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  I18nProvider,
  ConversationTabStrip,
  ensureTabOpen,
  closeConversationTab,
  reorderConversationTab,
  type ConversationTabItem,
} from '@zavorth/ui';

describe('ConversationTabStrip pure helpers', () => {
  const initial: ConversationTabItem[] = [
    { id: 't1', title: 'First chat' },
    { id: 't2', title: 'Second chat', isStreaming: true },
  ];

  it('adds a new tab only when not already open and updates changed metadata', () => {
    const same = ensureTabOpen(initial, { id: 't1', title: 'First chat' });
    expect(same).toBe(initial);

    const added = ensureTabOpen(initial, { id: 't3', title: 'Third chat' });
    expect(added.map((t) => t.id)).toEqual(['t1', 't2', 't3']);

    const updated = ensureTabOpen(initial, { id: 't1', title: 'Renamed' });
    expect(updated[0]?.title).toBe('Renamed');
  });

  it('closes a tab and picks adjacent active tab when closing the active one', () => {
    const res1 = closeConversationTab(initial, 't1', 't1');
    expect(res1.tabs.map((t) => t.id)).toEqual(['t2']);
    expect(res1.nextActiveId).toBe('t2');

    const res2 = closeConversationTab(initial, 't2', 't1');
    expect(res2.tabs.map((t) => t.id)).toEqual(['t2']);
    expect(res2.nextActiveId).toBe('t2');
  });

  it('reorders tabs within bounds', () => {
    const reordered = reorderConversationTab(initial, 0, 1);
    expect(reordered.map((t) => t.id)).toEqual(['t2', 't1']);
    expect(reorderConversationTab(initial, -1, 1)).toBe(initial);
  });
});

describe('ConversationTabStrip component', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    host?.remove();
    host = null;
  });

  it('renders tabs, switches active tab, closes tab, and triggers new tab', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    const onNew = vi.fn();

    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);

    act(() => {
      root?.render(
        <I18nProvider locale="en">
          <ConversationTabStrip
            tabs={[
              { id: 's1', title: 'Alpha' },
              { id: 's2', title: 'Beta', isStreaming: true },
            ]}
            activeTabId="s1"
            onSelectTab={onSelect}
            onCloseTab={onClose}
            onNewTab={onNew}
          />
        </I18nProvider>,
      );
    });

    const tab2 = host.querySelector('[data-testid="conversation-tab-s2"]') as HTMLElement;
    act(() => {
      tab2.click();
    });
    expect(onSelect).toHaveBeenCalledWith('s2');

    const close1 = host.querySelector('[data-testid="conversation-tab-close-s1"]') as HTMLButtonElement;
    act(() => {
      close1.click();
    });
    expect(onClose).toHaveBeenCalledWith('s1');

    const newBtn = host.querySelector('[data-testid="conversation-tab-new"]') as HTMLButtonElement;
    act(() => {
      newBtn.click();
    });
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});
