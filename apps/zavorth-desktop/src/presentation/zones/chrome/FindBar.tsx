import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  createFindInPageController,
  findBarKeyAction,
  formatFindMatchLabel,
  type FindInPageController,
  type FindInPagePort,
  type FindInPageResult,
} from '@zavorth/core';
import { Icon, useTranslator } from '@zavorth/ui';
import {
  closeFindBar,
  findBarOpenStore,
  findBarQueryStore,
  setFindBarQuery,
} from '@/core/shell/LayoutBus';
import { createScopedFindPort } from '@/core/shell/scopedFindPort';
import { activeSurfaceStore } from '@/core/shell/SurfaceBus';

export interface FindBarProps {
  readonly port?: FindInPagePort;
}

interface InertSnapshot {
  readonly active: boolean;
  readonly hadFocus: boolean;
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
}

const INACTIVE_INERT: InertSnapshot = {
  active: false,
  hadFocus: false,
  selectionStart: null,
  selectionEnd: null,
};

export const FindBar: React.FC<FindBarProps> = ({ port }) => {
  const t = useTranslator();
  const isOpen = useStore(findBarOpenStore);
  const query = useStore(findBarQueryStore);
  const [match, setMatch] = useState<{ readonly ordinal: number; readonly count: number }>({
    ordinal: 0,
    count: 0,
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  type FindInPageState = ReturnType<FindInPageController['getState']>;
  const pendingOpenFocusRef = useRef(false);
  const inertSnapshotRef = useRef<InertSnapshot>(INACTIVE_INERT);
  const onStateChangeRef = useRef<(state: FindInPageState) => void>(() => {});
  const scopedResultRef = useRef<(result: FindInPageResult) => void>(() => {});
  const canNavigate = Boolean(query.trim()) && match.count > 0;

  const resolvedPort = useMemo(
    () =>
      port ??
      createScopedFindPort({
        onResult: (result) => scopedResultRef.current(result),
      }),
    [port],
  );

  const controller = useMemo(
    () =>
      createFindInPageController(resolvedPort, {
        onStateChange: (state) => onStateChangeRef.current(state),
        scheduleTimeout: (callback, ms) => {
          const timerId = window.setTimeout(callback, ms);
          return () => window.clearTimeout(timerId);
        },
      }),
    [resolvedPort],
  );

  scopedResultRef.current = (result: FindInPageResult) => {
    controller.applyResult(result);
  };

  onStateChangeRef.current = (state: FindInPageState) => {
    setMatch({ ordinal: state.ordinal, count: state.count });

    const input = inputRef.current;
    if (state.searching) {
      if (!input) return;
      const hadFocusNow = document.activeElement === input;
      if (!inertSnapshotRef.current.active) {
        inertSnapshotRef.current = {
          active: true,
          hadFocus: hadFocusNow,
          selectionStart: input.selectionStart,
          selectionEnd: input.selectionEnd,
        };
        input.inert = true;
      } else if (hadFocusNow) {
        inertSnapshotRef.current = {
          active: true,
          hadFocus: true,
          selectionStart: input.selectionStart,
          selectionEnd: input.selectionEnd,
        };
      }
      return;
    }

    if (inertSnapshotRef.current.active) {
      const snapshot = inertSnapshotRef.current;
      inertSnapshotRef.current = INACTIVE_INERT;
      if (input) {
        input.inert = false;
        if (
          (snapshot.hadFocus || pendingOpenFocusRef.current) &&
          input.isConnected &&
          isOpenRef.current
        ) {
          input.focus({ preventScroll: true });
          if (pendingOpenFocusRef.current) {
            pendingOpenFocusRef.current = false;
            input.select();
          } else if (snapshot.selectionStart !== null && snapshot.selectionEnd !== null) {
            input.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd);
          }
        }
      }
    }
  };

  useEffect(() => {
    if (!isOpen) {
      pendingOpenFocusRef.current = false;
      return;
    }
    pendingOpenFocusRef.current = true;
    const rafId = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input || input.inert) return;
      pendingOpenFocusRef.current = false;
      input.focus();
      input.select();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      inertSnapshotRef.current = INACTIVE_INERT;
      if (inputRef.current?.inert) inputRef.current.inert = false;
      setMatch({ ordinal: 0, count: 0 });
      void controller.close().catch(() => {});
      return;
    }
    setMatch({ ordinal: 0, count: 0 });
    void controller.setQuery(query).catch(() => {});
  }, [isOpen, query, controller]);

  // Scope: native find searches the whole document. When the active
  // renderer surface changes, restart the query so matches cannot stay
  // anchored to the previous surface's DOM.
  const activeSurface = useStore(activeSurfaceStore);
  const previousSurfaceRef = useRef(activeSurface);
  const queryRef = useRef(query);
  queryRef.current = query;
  useEffect(() => {
    if (previousSurfaceRef.current === activeSurface) {
      return;
    }
    previousSurfaceRef.current = activeSurface;
    if (!isOpenRef.current || !queryRef.current.trim()) {
      return;
    }
    void controller
      .close()
      .then(() => controller.setQuery(queryRef.current))
      .catch(() => undefined);
  }, [activeSurface, controller]);

  const handleClose = (): void => {
    pendingOpenFocusRef.current = false;
    inertSnapshotRef.current = INACTIVE_INERT;
    if (inputRef.current?.inert) inputRef.current.inert = false;
    void controller.close().catch(() => {});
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
      } else if (action === 'next' && canNavigate) {
        void controller.next().catch(() => {});
      } else if (action === 'previous' && canNavigate) {
        void controller.previous().catch(() => {});
      }
    };

    window.addEventListener('keydown', handleCaptureKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleCaptureKeyDown, { capture: true });
    };
  }, [isOpen, controller, canNavigate]);

  // Global Ctrl/Cmd+G reaches the shell keybind layer as a custom event; the
  // bar only steps while open and a query has matches.
  useEffect(() => {
    if (!isOpen) return;
    const handleStep = (event: Event): void => {
      if (!canNavigate) return;
      const direction = (event as CustomEvent<'next' | 'previous'>).detail;
      if (direction === 'next') {
        void controller.next().catch(() => {});
      } else if (direction === 'previous') {
        void controller.previous().catch(() => {});
      }
    };
    window.addEventListener('zavorth:find-step', handleStep);
    return () => window.removeEventListener('zavorth:find-step', handleStep);
  }, [isOpen, controller, canNavigate]);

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
        {query.trim() ? formatFindMatchLabel(match.ordinal, match.count) : ''}
      </span>
      <button
        type="button"
        data-testid="find-bar-prev"
        onClick={() => {
          if (canNavigate) {
            void controller.previous().catch(() => {});
          }
        }}
        disabled={!canNavigate}
        className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-40"
        aria-label={t('findBar.previousMatch')}
      >
        <Icon name="chrome.chevron-up" size={13} />
      </button>
      <button
        type="button"
        data-testid="find-bar-next"
        onClick={() => {
          if (canNavigate) {
            void controller.next().catch(() => {});
          }
        }}
        disabled={!canNavigate}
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
