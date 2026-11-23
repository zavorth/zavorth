import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { DISPLAY_OPTIONS_POPOVER_ID, Icon, useTranslator } from '@zavorth/ui';
import {
  sessionsStore,
  streamingSessionIdsStore,
  groupByStore,
  sortOrderStore,
  autoPinStore,
  showArchivedOnlyStore,
  toggleGroupBy,
  toggleSortOrder,
  toggleAutoPin,
  toggleArchivedOnly,
  markAllSessionsAsRead,
} from '@/core/session/SessionBus';
import {
  triageFilterStore,
  setTriageFilter,
  getTriagePillCounts,
  unreadSessionIdsStore,
  type SessionTriageFilter,
} from '@/core/session/sessionUnreadStore';
import { approvalsStore } from '@/core/gateway/GatewayStores';
import { serverRequestsStore } from '@/core/gateway/serverRequestsStore';

export interface DisplayOptionsPopoverProps {
  /** The button that opened the options. */
  readonly trigger: HTMLButtonElement;
  readonly onClose: () => void;
}

/** The gap between the button and the menu it opens. */
const ANCHOR_GAP = 8;

/**
 * The options of the conversation list.
 *
 * These are the choices about how the conversations of the chosen project are
 * laid out. They are not preferences of the application — the preferences live
 * in the settings surface, where the operator expects to find them.
 *
 * The menu is a labelled group of buttons, not a menu: the browser has no
 * menu to own here, so the contract announced is the one the component keeps.
 * The focus goes in when the menu opens and comes back to the button when the
 * operator leaves it with the keyboard.
 */
export const DisplayOptionsPopover: React.FC<DisplayOptionsPopoverProps> = ({ trigger, onClose }) => {
  const t = useTranslator();
  const menuRef = useRef<HTMLDivElement>(null);
  const restoresFocusRef = useRef(false);
  const [position, setPosition] = useState<{ readonly top: number; readonly left: number }>({
    top: 0,
    left: 0,
  });
  const groupBy = useStore(groupByStore);
  const sortOrder = useStore(sortOrderStore);
  const autoPin = useStore(autoPinStore);
  const archivedOnly = useStore(showArchivedOnlyStore);
  const triageFilter = useStore(triageFilterStore);
  const sessions = useStore(sessionsStore);
  const unreadIds = useStore(unreadSessionIdsStore);
  const streamingIds = useStore(streamingSessionIdsStore);
  const serverRequests = useStore(serverRequestsStore);
  const approvals = useStore(approvalsStore);

  const triageCounts = useMemo(
    () => getTriagePillCounts(sessions.map((s) => s.id)),
    [sessions, unreadIds, streamingIds, serverRequests, approvals],
  );

  const triageOptions: readonly {
    readonly id: SessionTriageFilter;
    readonly label: string;
    readonly count: number;
  }[] = [
    { id: 'all', label: t('sidebar.triage.all'), count: triageCounts.all },
    { id: 'needs-attention', label: t('sidebar.triage.needsAttention'), count: triageCounts.needsAttention },
    { id: 'working', label: t('sidebar.triage.working'), count: triageCounts.working },
    { id: 'unread', label: t('sidebar.triage.unread'), count: triageCounts.unread },
  ];

  const triageTitle = t('display.triageFilter');

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;

    const place = () => {
      const anchor = trigger.getBoundingClientRect();
      const height = menu.offsetHeight;
      const width = menu.offsetWidth;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      const left = Math.min(
        Math.max(anchor.left, ANCHOR_GAP),
        Math.max(ANCHOR_GAP, viewportWidth - width - ANCHOR_GAP),
      );
      const top = Math.min(
        Math.max(anchor.top - height - ANCHOR_GAP, ANCHOR_GAP),
        Math.max(ANCHOR_GAP, viewportHeight - height - ANCHOR_GAP),
      );

      setPosition({ top, left });
    };

    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [trigger]);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideMenu = menuRef.current?.contains(target) ?? false;

      // The button that opened the menu decides on its own: it closes the menu
      // when it is pressed again, and a second dismissal must not reopen it.
      if (insideMenu || trigger.contains(target)) return;

      onClose();
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      restoresFocusRef.current = true;
      onClose();
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose, trigger]);

  useEffect(() => {
    return () => {
      if (restoresFocusRef.current) trigger.focus();
    };
  }, [trigger]);

  return (
    <div
      ref={menuRef}
      id={DISPLAY_OPTIONS_POPOVER_ID}
      role="group"
      aria-label={t('display.options')}
      style={{ top: `${position.top}px`, left: `${position.left}px` }}
      className="fixed w-[252px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <button
        type="button"
        aria-pressed={groupBy === 'project'}
        onClick={() => toggleGroupBy()}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.groupBy')}</span>
        <span className="text-zv-secondary text-[11px]" aria-live="polite">
          {groupBy === 'project' ? t('display.groupByProject') : t('display.groupByNone')}
        </span>
      </button>

      <button
        type="button"
        onClick={() => toggleSortOrder()}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.sortConversations')}</span>
        <span className="text-zv-secondary text-[11px]" aria-live="polite">
          {sortOrder === 'updated' ? t('display.sortUpdated') : t('display.sortTitle')}
        </span>
      </button>

      <div className="border-t border-zv-line my-0.5" />

      <div
        className="px-2 py-1.5 flex flex-col gap-1.5"
        role="group"
        aria-label={triageTitle}
        data-testid="display-options-triage-group"
      >
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-medium text-zv-muted">{triageTitle}</span>
          {triageFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setTriageFilter('all')}
              className="text-[10.5px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
              data-testid="display-options-triage-reset"
            >
              {t('sidebar.triage.all')}
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1">
          {triageOptions.map((option) => {
            const isSelected = triageFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setTriageFilter(option.id)}
                data-testid={`display-triage-${option.id}`}
                className={`h-6 px-2 rounded-md border text-[11px] flex items-center justify-between gap-1 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-zv-overlay text-zv-primary border-zv-line-strong font-medium'
                    : 'bg-transparent text-zv-muted border-zv-line/60 hover:text-zv-primary hover:bg-zv-hover'
                }`}
              >
                <span className="truncate">{option.label}</span>
                <span className="text-[10px] font-mono text-zv-muted">{option.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-zv-line my-0.5" />

      <button
        type="button"
        aria-pressed={autoPin}
        onClick={() => toggleAutoPin()}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.autoPin')}</span>
        {autoPin ? <Icon name="chrome.check" size={12} className="text-zv-primary" /> : null}
      </button>

      <button
        type="button"
        aria-pressed={archivedOnly}
        onClick={() => toggleArchivedOnly()}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.archivedOnly')}</span>
        {archivedOnly ? <Icon name="chrome.check" size={12} className="text-zv-primary" /> : null}
      </button>

      <div className="border-t border-zv-line my-0.5" />

      <button
        type="button"
        onClick={() => {
          markAllSessionsAsRead();
          restoresFocusRef.current = true;
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.markAllRead')}</span>
      </button>
    </div>
  );
};
