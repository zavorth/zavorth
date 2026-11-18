import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  createFindInPageController,
  findBarKeyAction,
  formatFindMatchLabel,
  type FindInPagePort,
} from '@zavorth/core';
import { Icon, useTranslator } from '@zavorth/ui';
import {
  closeFindBar,
  findBarOpenStore,
  findBarQueryStore,
  setFindBarQuery,
} from '@/core/shell/LayoutBus';
import type { FindInPageResult } from '../../../../electron/bridge/IpcContracts.js';

function createDesktopFindPort(): FindInPagePort {
  return {
    start(query: string) {
      return window.zavorthDesktop?.findInPage?.(query) ?? 0;
    },
    next(query: string) {
      return window.zavorthDesktop?.findNext?.(query) ?? 0;
    },
    previous(query: string) {
      return window.zavorthDesktop?.findPrevious?.(query) ?? 0;
    },
    stop(action) {
      return window.zavorthDesktop?.stopFindInPage?.(action);
    },
  };
}

export interface FindBarProps {
  readonly port?: FindInPagePort;
}

export const FindBar: React.FC<FindBarProps> = ({ port }) => {
  const t = useTranslator();
  const isOpen = useStore(findBarOpenStore);
  const query = useStore(findBarQueryStore);
  const [match, setMatch] = useState<{ readonly ordinal: number; readonly count: number }>({
    ordinal: 0,
    count: 0,
  });
  const inputRef = useRef<HTMLInputElement>(null);

  const controller = useMemo(
    () => createFindInPageController(port ?? createDesktopFindPort()),
    [port],
  );

  useEffect(() => {
    if (!isOpen) return;
    const unsubscribe = window.zavorthDesktop?.onFoundInPage?.((result: FindInPageResult) => {
      setMatch({
        ordinal: result.matches > 0 ? result.activeMatchOrdinal : 0,
        count: result.matches,
      });
    });
    return () => {
      unsubscribe?.();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const rafId = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setMatch({ ordinal: 0, count: 0 });
      void controller.close();
      return;
    }
    if (!query.trim()) {
      setMatch({ ordinal: 0, count: 0 });
    }
    void controller.setQuery(query);
  }, [isOpen, query, controller]);

  const handleClose = (): void => {
    void controller.close();
    setMatch({ ordinal: 0, count: 0 });
    closeFindBar();
  };

  // Capture-phase listener: intercepts Cmd/Ctrl+G, Cmd/Ctrl+Shift+G, Enter, Escape
  // before global keybindings can claim them while FindBar is open.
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
        handleClose();
      } else if (action === 'next') {
        void controller.next();
      } else if (action === 'previous') {
        void controller.previous();
      }
    };

    window.addEventListener('keydown', handleCaptureKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleCaptureKeyDown, { capture: true });
    };
  }, [isOpen, controller]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      data-testid="desktop-find-bar"
      role="search"
      aria-label={t('findBar.ariaLabel')}
      className="fixed top-12 right-6 z-50 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--zv-alias-border-default)] bg-[var(--zv-alias-surface-overlay)] shadow-[var(--zv-alias-shadow-lg)]"
    >
      <Icon name="chrome.search" size={14} className="text-[var(--zv-alias-text-muted)]" />
      <input
        ref={inputRef}
        data-testid="find-bar-input"
        type="text"
        value={query}
        onChange={(e) => setFindBarQuery(e.target.value)}
        placeholder={t('findBar.placeholder')}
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
        onClick={() => {
          void controller.previous();
        }}
        disabled={match.count === 0}
        className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-40"
        aria-label={t('findBar.previousMatch')}
      >
        <Icon name="chrome.chevron-up" size={13} />
      </button>
      <button
        type="button"
        data-testid="find-bar-next"
        onClick={() => {
          void controller.next();
        }}
        disabled={match.count === 0}
        className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-40"
        aria-label={t('findBar.nextMatch')}
      >
        <Icon name="chrome.chevron-down" size={13} />
      </button>
      <button
        type="button"
        data-testid="find-bar-close"
        onClick={handleClose}
        className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]"
        aria-label={t('findBar.close')}
      >
        <Icon name="chrome.x" size={13} />
      </button>
    </div>
  );
};
