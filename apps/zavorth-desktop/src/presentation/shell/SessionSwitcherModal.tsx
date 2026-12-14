import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconMessage, IconCheck, IconRobot } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  activeSessionIdStore,
  botSessionsStore,
  sessionsStore,
  setActiveSession,
} from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';

/**
 * Keyboard-first Ctrl+Tab / Ctrl+Shift+Tab session switcher modal.
 * Releases modifier (Ctrl) or presses Enter to jump directly to the highlighted conversation.
 */
export const SessionSwitcherModal: React.FC = () => {
  const t = useTranslator();
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);

  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const recentSessions = useMemo(() => {
    const combined = [...sessions, ...botSessions].filter((s) => !s.isArchived);
    combined.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return combined.slice(0, 8);
  }, [botSessions, sessions]);

  // External open seam (e.g. the composer's /resume slash command).
  useEffect(() => {
    const handleOpenRequest = (): void => {
      const currentIdx = recentSessions.findIndex((s) => s.id === activeSessionId);
      setSelectedIndex(currentIdx >= 0 ? currentIdx : 0);
      setIsOpen(true);
    };
    window.addEventListener('zavorth:open-session-switcher', handleOpenRequest);
    return () => window.removeEventListener('zavorth:open-session-switcher', handleOpenRequest);
  }, [recentSessions, activeSessionId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === 'Tab') {
        event.preventDefault();
        if (recentSessions.length === 0) return;

        if (!isOpen) {
          const currentIdx = recentSessions.findIndex((s) => s.id === activeSessionId);
          const step = event.shiftKey ? -1 : 1;
          const initialIdx =
            currentIdx >= 0
              ? (currentIdx + step + recentSessions.length) % recentSessions.length
              : 0;
          setSelectedIndex(initialIdx);
          setIsOpen(true);
        } else {
          const step = event.shiftKey ? -1 : 1;
          setSelectedIndex((prev) => (prev + step + recentSessions.length) % recentSessions.length);
        }
        return;
      }

      if (!isOpen) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % Math.max(1, recentSessions.length));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex(
          (prev) =>
            (prev - 1 + Math.max(1, recentSessions.length)) % Math.max(1, recentSessions.length),
        );
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const chosen = recentSessions[selectedIndex];
        if (chosen) {
          setActiveSession(chosen.id);
          openSurface('workspace');
        }
        setIsOpen(false);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (!isOpen) return;
      if (event.key === 'Control') {
        const chosen = recentSessions[selectedIndex];
        if (chosen) {
          setActiveSession(chosen.id);
          openSurface('workspace');
        }
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [activeSessionId, isOpen, recentSessions, selectedIndex]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('switcher.title')}
      data-testid="session-switcher-modal"
      onClick={() => setIsOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="zv-popover-enter w-full max-w-[440px] rounded-2xl border border-zv-line bg-zv-surface/95 backdrop-blur-xl shadow-zv-xl overflow-hidden flex flex-col"
      >
        <div className="px-4 py-3 border-b border-zv-line flex items-center justify-between gap-2 bg-zv-raised/70">
          <span className="text-xs font-semibold text-zv-primary">{t('switcher.title')}</span>
          <span className="text-[10.5px] text-zv-muted">{t('switcher.hint')}</span>
        </div>

        <div className="p-2 flex flex-col gap-1 max-h-[340px] overflow-y-auto">
          {recentSessions.length === 0 ? (
            <div className="py-6 text-center text-xs text-zv-muted">{t('switcher.empty')}</div>
          ) : (
            recentSessions.map((session, idx) => {
              const selected = idx === selectedIndex;
              const isCurrent = session.id === activeSessionId;
              const isBot = Boolean(session.botId || session.workspaceId === 'bots');
              return (
                <button
                  key={session.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    setActiveSession(session.id);
                    openSurface('workspace');
                    setIsOpen(false);
                  }}
                  className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-zv-accent-soft/80 text-zv-primary ring-1 ring-zv-accent-solid/35'
                      : 'text-zv-secondary hover:bg-zv-hover'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isBot ? (
                      <IconRobot size={15} className="text-zv-muted shrink-0" />
                    ) : (
                      <IconMessage size={15} className="text-zv-muted shrink-0" />
                    )}
                    <span className="text-[13px] font-medium truncate">
                      {session.title || t('chat.thread.fallbackTitle')}
                    </span>
                  </div>
                  {isCurrent && (
                    <IconCheck size={14} className="text-zv-accent shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
