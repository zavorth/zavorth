import React, { useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { findBarKeyAction, formatFindMatchLabel } from '@zavorth/core';
import { Icon } from '@zavorth/ui';
import {
  closeFindBar,
  findBarMatchStore,
  findBarOpenStore,
  findBarQueryStore,
  setFindBarQuery,
  stepFindMatch,
} from '@/core/shell/LayoutBus';

function countMatchesInContainer(query: string): number {
  if (!query.trim() || typeof document === 'undefined') {
    return 0;
  }
  const container = document.getElementById('workspace-main-content') ?? document.body;
  const text = container?.textContent ?? '';
  const needle = query.toLowerCase();
  const haystack = text.toLowerCase();
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

export const FindBar: React.FC = () => {
  const isOpen = useStore(findBarOpenStore);
  const query = useStore(findBarQueryStore);
  const match = useStore(findBarMatchStore);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const rafId = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const count = countMatchesInContainer(query);
    findBarMatchStore.set({
      ordinal: count > 0 ? 1 : 0,
      count,
    });
  }, [isOpen, query]);

  // Capture-phase listener: intercepts Cmd/Ctrl+G, Cmd/Ctrl+Shift+G, Enter, Escape
  // before global keybindings (like Cmd+G for Review) can claim them while FindBar is open.
  useEffect(() => {
    if (!isOpen) return;

    const handleCaptureKeyDown = (e: KeyboardEvent): void => {
      const action = findBarKeyAction(e, {
        isInputFocused: document.activeElement === inputRef.current,
      });

      if (!action) return;

      e.preventDefault();
      e.stopPropagation();

      if (action === 'close') {
        closeFindBar();
      } else if (action === 'next') {
        stepFindMatch('next');
      } else if (action === 'previous') {
        stepFindMatch('previous');
      }
    };

    window.addEventListener('keydown', handleCaptureKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleCaptureKeyDown, { capture: true });
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      data-testid="desktop-find-bar"
      role="search"
      aria-label="Find in page"
      className="fixed top-12 right-6 z-50 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--zv-alias-border-default)] bg-[var(--zv-alias-surface-overlay)] shadow-[var(--zv-alias-shadow-lg)]"
    >
      <Icon name="chrome.search" size={14} className="text-[var(--zv-alias-text-muted)]" />
      <input
        ref={inputRef}
        data-testid="find-bar-input"
        type="text"
        value={query}
        onChange={(e) => setFindBarQuery(e.target.value)}
        placeholder="Find in page..."
        className="w-48 bg-transparent text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] focus:outline-none"
      />
      <span
        data-testid="find-bar-count"
        className="text-[11px] font-mono text-[var(--zv-alias-text-muted)] min-w-[34px] text-center"
      >
        {formatFindMatchLabel(match.ordinal, match.count)}
      </span>
      <button
        type="button"
        data-testid="find-bar-prev"
        onClick={() => stepFindMatch('previous')}
        disabled={match.count === 0}
        className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-40"
        aria-label="Previous match"
      >
        <Icon name="chrome.chevron-up" size={13} />
      </button>
      <button
        type="button"
        data-testid="find-bar-next"
        onClick={() => stepFindMatch('next')}
        disabled={match.count === 0}
        className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-40"
        aria-label="Next match"
      >
        <Icon name="chrome.chevron-down" size={13} />
      </button>
      <button
        type="button"
        data-testid="find-bar-close"
        onClick={closeFindBar}
        className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]"
        aria-label="Close find bar"
      >
        <Icon name="chrome.x" size={13} />
      </button>
    </div>
  );
};
