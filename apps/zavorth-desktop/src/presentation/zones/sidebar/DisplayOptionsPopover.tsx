import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@nanostores/react';
import { DISPLAY_OPTIONS_POPOVER_ID, Icon, useTranslator } from '@zavorth/ui';
import {
  sessionsStore,
  streamingSessionIdsStore,
  groupByStore,
  sortOrderStore,
  projectSortOrderStore,
  sidebarFiltersStore,
  displayFlagsStore,
  autoPinStore,
  showArchivedOnlyStore,
  archivedSessionIdsStore,
  setGroupBy,
  setSortOrder,
  setProjectSortOrder,
  toggleSidebarFilter,
  setEnvironmentFilter,
  resetAllSidebarFilters,
  toggleDisplayFlag,
  toggleAutoPin,
  toggleArchivedOnly,
  markAllSessionsAsRead,
  promptImportConversationFile,
  type ProjectSortOrder,
  type SessionGroupByMode,
  type SessionSortOrder,
} from '@/core/session/SessionBus';
import {
  triageFilterStore,
  setTriageFilter,
  getTriagePillCounts,
  unreadSessionIdsStore,
  type SessionTriageFilter,
} from '@/core/session/sessionUnreadStore';
import { openSurface } from '@/core/shell/SurfaceBus';
import { approvalsStore } from '@/core/gateway/GatewayStores';
import { serverRequestsStore } from '@/core/gateway/serverRequestsStore';

export interface DisplayOptionsPopoverProps {
  /** The button that opened the options. */
  readonly trigger: HTMLButtonElement;
  readonly onClose: () => void;
}

type SubmenuId = 'groupBy' | 'sortConversations' | 'sortProjects' | 'filter' | 'display';

interface SubmenuPlacement {
  readonly top: number;
  readonly left: number;
  readonly bridgeTop: number;
  readonly bridgeLeft: number;
  readonly bridgeWidth: number;
  readonly bridgeHeight: number;
}

const ANCHOR_GAP = 6;
const SUBMENU_GAP = 4;
const SUBMENU_MIN_WIDTH = 208;

export const DisplayOptionsPopover: React.FC<DisplayOptionsPopoverProps> = ({ trigger, onClose }) => {
  const t = useTranslator();
  const menuRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Partial<Record<SubmenuId, HTMLButtonElement | null>>>({});
  const hoverCloseTimerRef = useRef<number | null>(null);
  const restoresFocusRef = useRef(false);

  const [position, setPosition] = useState<{ readonly top: number; readonly left: number }>({
    top: 0,
    left: 0,
  });
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuId | null>(null);
  const [submenuPlacement, setSubmenuPlacement] = useState<SubmenuPlacement>({
    top: 0,
    left: 0,
    bridgeTop: 0,
    bridgeLeft: 0,
    bridgeWidth: 0,
    bridgeHeight: 0,
  });

  const groupBy = useStore(groupByStore);
  const sortOrder = useStore(sortOrderStore);
  const projectSortOrder = useStore(projectSortOrderStore);
  const sidebarFilters = useStore(sidebarFiltersStore);
  const displayFlags = useStore(displayFlagsStore);
  const autoPin = useStore(autoPinStore);
  const archivedOnly = useStore(showArchivedOnlyStore);
  const archivedIds = useStore(archivedSessionIdsStore);
  const triageFilter = useStore(triageFilterStore);
  const sessions = useStore(sessionsStore);
  const unreadIds = useStore(unreadSessionIdsStore);
  const streamingIds = useStore(streamingSessionIdsStore);
  const serverRequests = useStore(serverRequestsStore);
  const approvals = useStore(approvalsStore);

  const scopedSessionIds = useMemo(
    () =>
      sessions
        .filter((s) => {
          const isArchived = Boolean(s.isArchived || archivedIds.includes(s.id));
          return archivedOnly ? isArchived : !isArchived;
        })
        .map((s) => s.id),
    [sessions, archivedIds, archivedOnly],
  );

  const triageCounts = useMemo(
    () => getTriagePillCounts(scopedSessionIds),
    [scopedSessionIds, unreadIds, streamingIds, serverRequests, approvals],
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (triageFilter !== 'all') count += 1;
    if (sidebarFilters.last7Days) count += 1;
    if (sidebarFilters.automationsOnly) count += 1;
    if (sidebarFilters.pluginsOnly) count += 1;
    if (sidebarFilters.environment !== 'all') count += 1;
    return count;
  }, [triageFilter, sidebarFilters]);

  const clearHoverTimer = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  const scheduleCloseSubmenu = useCallback(() => {
    clearHoverTimer();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setActiveSubmenu(null);
      hoverCloseTimerRef.current = null;
    }, 130);
  }, [clearHoverTimer]);

  const openSubmenu = useCallback(
    (id: SubmenuId) => {
      clearHoverTimer();
      setActiveSubmenu(id);
    },
    [clearHoverTimer],
  );

  useEffect(() => {
    return () => {
      clearHoverTimer();
    };
  }, [clearHoverTimer]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;

    const place = () => {
      const anchor = trigger.getBoundingClientRect();
      const height = menu.offsetHeight;
      const width = menu.offsetWidth;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      const spaceBelow = viewportHeight - anchor.bottom - ANCHOR_GAP;
      const spaceAbove = anchor.top - ANCHOR_GAP;
      const preferBelow = spaceBelow >= height || spaceBelow >= spaceAbove;

      const rawTop = preferBelow
        ? anchor.bottom + ANCHOR_GAP
        : anchor.top - height - ANCHOR_GAP;

      const top = Math.min(
        Math.max(rawTop, ANCHOR_GAP),
        Math.max(ANCHOR_GAP, viewportHeight - height - ANCHOR_GAP),
      );
      const left = Math.min(
        Math.max(anchor.left, ANCHOR_GAP),
        Math.max(ANCHOR_GAP, viewportWidth - width - ANCHOR_GAP),
      );

      setPosition({ top, left });
    };

    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [trigger]);

  useLayoutEffect(() => {
    if (!activeSubmenu) return;
    const menu = menuRef.current;
    const submenu = submenuRef.current;
    const row = rowRefs.current[activeSubmenu];
    if (!menu || !submenu || !row) return;

    const placeSubmenu = () => {
      const menuRect = menu.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      const subWidth = submenu.offsetWidth || SUBMENU_MIN_WIDTH;
      const subHeight = submenu.offsetHeight;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      const fitsRight = menuRect.right + SUBMENU_GAP + subWidth <= viewportWidth - ANCHOR_GAP;
      const left = fitsRight
        ? menuRect.right + SUBMENU_GAP
        : Math.max(ANCHOR_GAP, menuRect.left - subWidth - SUBMENU_GAP);

      const top = Math.min(
        Math.max(rowRect.top, ANCHOR_GAP),
        Math.max(ANCHOR_GAP, viewportHeight - subHeight - ANCHOR_GAP),
      );

      const bridgeLeft = fitsRight ? menuRect.right - 2 : left + subWidth - 2;
      const bridgeWidth = fitsRight
        ? Math.max(SUBMENU_GAP + 4, left - menuRect.right + 4)
        : Math.max(SUBMENU_GAP + 4, menuRect.left - (left + subWidth) + 4);
      const bridgeTop = Math.min(rowRect.top, top);
      const bridgeBottom = Math.max(rowRect.bottom, top + subHeight);

      setSubmenuPlacement({
        top,
        left,
        bridgeTop,
        bridgeLeft,
        bridgeWidth,
        bridgeHeight: Math.max(0, bridgeBottom - bridgeTop),
      });
    };

    placeSubmenu();
    window.addEventListener('resize', placeSubmenu);
    return () => window.removeEventListener('resize', placeSubmenu);
  }, [activeSubmenu, position]);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideMenu = menuRef.current?.contains(target) ?? false;
      const insideSubmenu = submenuRef.current?.contains(target) ?? false;
      if (insideMenu || insideSubmenu || trigger.contains(target)) return;
      onClose();
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (activeSubmenu) {
        const triggerRow = rowRefs.current[activeSubmenu];
        setActiveSubmenu(null);
        triggerRow?.focus();
        return;
      }
      restoresFocusRef.current = true;
      onClose();
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [activeSubmenu, onClose, trigger]);

  useEffect(() => {
    return () => {
      if (restoresFocusRef.current) trigger.focus();
    };
  }, [trigger]);

  const groupByOptions: readonly { readonly id: SessionGroupByMode; readonly label: string }[] = [
    { id: 'project', label: t('display.groupByProject') },
    { id: 'repo', label: t('display.groupByRepo') },
    { id: 'environment', label: t('display.groupByEnvironment') },
    { id: 'status', label: t('display.groupByStatus') },
    { id: 'none', label: t('display.groupByNone') },
  ];

  const sortConversationOptions: readonly { readonly id: SessionSortOrder; readonly label: string }[] = [
    { id: 'updated', label: t('display.sortUpdated') },
    { id: 'last-prompt', label: t('display.sortLastPrompt') },
    { id: 'custom', label: t('display.sortCustom') },
  ];

  const sortProjectOptions: readonly { readonly id: ProjectSortOrder; readonly label: string }[] = [
    { id: 'updated', label: t('display.sortUpdated') },
    { id: 'last-prompt', label: t('display.sortLastPrompt') },
    { id: 'custom', label: t('display.sortCustom') },
  ];

  const triageOptions: readonly {
    readonly id: Exclude<SessionTriageFilter, 'all'>;
    readonly label: string;
    readonly count: number;
  }[] = [
    { id: 'needs-attention', label: t('sidebar.triage.needsAttention'), count: triageCounts.needsAttention },
    { id: 'working', label: t('sidebar.triage.working'), count: triageCounts.working },
    { id: 'unread', label: t('sidebar.triage.unread'), count: triageCounts.unread },
  ];

  const groupByValueLabel =
    groupByOptions.find((option) => option.id === groupBy)?.label ?? t('display.groupByProject');
  const sortConversationsValueLabel =
    sortConversationOptions.find((option) => option.id === sortOrder)?.label ?? t('display.sortUpdated');
  const sortProjectsValueLabel =
    sortProjectOptions.find((option) => option.id === projectSortOrder)?.label ?? t('display.sortUpdated');

  const handleTriggerKeyDown = (id: SubmenuId, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      openSubmenu(id);
      window.requestAnimationFrame(() => {
        submenuRef.current?.querySelector<HTMLElement>('button')?.focus();
      });
    } else if (e.key === 'ArrowLeft' && activeSubmenu === id) {
      e.preventDefault();
      setActiveSubmenu(null);
    }
  };

  const handleSubmenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' && activeSubmenu) {
      e.preventDefault();
      const triggerRow = rowRefs.current[activeSubmenu];
      setActiveSubmenu(null);
      triggerRow?.focus();
    }
  };

  const renderCheckRow = (
    label: string,
    checked: boolean,
    onClick: () => void,
    testId: string,
    trailing?: React.ReactNode,
  ) => (
    <button
      key={testId}
      type="button"
      aria-pressed={checked}
      onClick={onClick}
      data-testid={testId}
      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
        checked
          ? 'bg-zv-overlay text-zv-primary font-medium'
          : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
      }`}
    >
      <span className="truncate">{label}</span>
      <span className="flex items-center gap-1.5 shrink-0">
        {trailing}
        {checked ? <Icon name="chrome.check" size={12} className="text-zv-primary" /> : null}
      </span>
    </button>
  );

  const popoverContent = (
    <>
      <div
        ref={menuRef}
        id={DISPLAY_OPTIONS_POPOVER_ID}
        role="group"
        aria-label={t('display.options')}
        style={{ top: `${position.top}px`, left: `${position.left}px` }}
        className="fixed min-w-[280px] w-max max-w-[340px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none"
        data-testid="display-options-popover"
      >
        {/* Group by > */}
        <button
          ref={(el) => {
            rowRefs.current.groupBy = el;
          }}
          type="button"
          aria-haspopup="true"
          aria-expanded={activeSubmenu === 'groupBy'}
          onMouseEnter={() => openSubmenu('groupBy')}
          onMouseLeave={scheduleCloseSubmenu}
          onClick={() => setActiveSubmenu((prev) => (prev === 'groupBy' ? null : 'groupBy'))}
          onKeyDown={(e) => handleTriggerKeyDown('groupBy', e)}
          data-testid="display-menu-group-by"
          className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
            activeSubmenu === 'groupBy'
              ? 'bg-zv-hover text-zv-primary'
              : 'text-zv-primary hover:bg-zv-hover'
          }`}
        >
          <span className="whitespace-nowrap">{t('display.groupBy')}</span>
          <span className="flex items-center gap-1 text-zv-muted text-[11px] shrink-0">
            <span className="whitespace-nowrap">{groupByValueLabel}</span>
            <Icon name="chrome.chevron-right" size={12} />
          </span>
        </button>

        {/* Sort conversations > */}
        <button
          ref={(el) => {
            rowRefs.current.sortConversations = el;
          }}
          type="button"
          aria-haspopup="true"
          aria-expanded={activeSubmenu === 'sortConversations'}
          onMouseEnter={() => openSubmenu('sortConversations')}
          onMouseLeave={scheduleCloseSubmenu}
          onClick={() =>
            setActiveSubmenu((prev) => (prev === 'sortConversations' ? null : 'sortConversations'))
          }
          onKeyDown={(e) => handleTriggerKeyDown('sortConversations', e)}
          data-testid="display-menu-sort-conversations"
          className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
            activeSubmenu === 'sortConversations'
              ? 'bg-zv-hover text-zv-primary'
              : 'text-zv-primary hover:bg-zv-hover'
          }`}
        >
          <span className="whitespace-nowrap">{t('display.sortConversations')}</span>
          <span className="flex items-center gap-1 text-zv-muted text-[11px] shrink-0">
            <span className="whitespace-nowrap">{sortConversationsValueLabel}</span>
            <Icon name="chrome.chevron-right" size={12} />
          </span>
        </button>

        {/* Sort projects > */}
        <button
          ref={(el) => {
            rowRefs.current.sortProjects = el;
          }}
          type="button"
          aria-haspopup="true"
          aria-expanded={activeSubmenu === 'sortProjects'}
          onMouseEnter={() => openSubmenu('sortProjects')}
          onMouseLeave={scheduleCloseSubmenu}
          onClick={() =>
            setActiveSubmenu((prev) => (prev === 'sortProjects' ? null : 'sortProjects'))
          }
          onKeyDown={(e) => handleTriggerKeyDown('sortProjects', e)}
          data-testid="display-menu-sort-projects"
          className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
            activeSubmenu === 'sortProjects'
              ? 'bg-zv-hover text-zv-primary'
              : 'text-zv-primary hover:bg-zv-hover'
          }`}
        >
          <span className="whitespace-nowrap">{t('display.sortProjects')}</span>
          <span className="flex items-center gap-1 text-zv-muted text-[11px] shrink-0">
            <span className="whitespace-nowrap">{sortProjectsValueLabel}</span>
            <Icon name="chrome.chevron-right" size={12} />
          </span>
        </button>

        <div className="border-t border-zv-line my-0.5" />

        {/* Filter > */}
        <button
          ref={(el) => {
            rowRefs.current.filter = el;
          }}
          type="button"
          aria-haspopup="true"
          aria-expanded={activeSubmenu === 'filter'}
          onMouseEnter={() => openSubmenu('filter')}
          onMouseLeave={scheduleCloseSubmenu}
          onClick={() => setActiveSubmenu((prev) => (prev === 'filter' ? null : 'filter'))}
          onKeyDown={(e) => handleTriggerKeyDown('filter', e)}
          data-testid="display-menu-filter"
          className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
            activeSubmenu === 'filter'
              ? 'bg-zv-hover text-zv-primary'
              : 'text-zv-primary hover:bg-zv-hover'
          }`}
        >
          <span className="whitespace-nowrap">{t('display.triageFilter')}</span>
          <span className="flex items-center gap-1 text-zv-muted text-[11px] shrink-0">
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-px rounded-full bg-zv-overlay border border-zv-line text-[10px] font-mono text-zv-primary">
                {activeFilterCount}
              </span>
            )}
            <Icon name="chrome.chevron-right" size={12} />
          </span>
        </button>

        {/* Display > */}
        <button
          ref={(el) => {
            rowRefs.current.display = el;
          }}
          type="button"
          aria-haspopup="true"
          aria-expanded={activeSubmenu === 'display'}
          onMouseEnter={() => openSubmenu('display')}
          onMouseLeave={scheduleCloseSubmenu}
          onClick={() => setActiveSubmenu((prev) => (prev === 'display' ? null : 'display'))}
          onKeyDown={(e) => handleTriggerKeyDown('display', e)}
          data-testid="display-menu-display"
          className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
            activeSubmenu === 'display'
              ? 'bg-zv-hover text-zv-primary'
              : 'text-zv-primary hover:bg-zv-hover'
          }`}
        >
          <span className="whitespace-nowrap">{t('display.section')}</span>
          <Icon name="chrome.chevron-right" size={12} className="text-zv-muted shrink-0" />
        </button>

        <div className="border-t border-zv-line my-0.5" />

        {/* Auto pin */}
        <button
          type="button"
          aria-pressed={autoPin}
          onMouseEnter={scheduleCloseSubmenu}
          onClick={() => toggleAutoPin()}
          data-testid="display-toggle-auto-pin"
          className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span className="whitespace-nowrap">{t('display.autoPin')}</span>
          {autoPin ? <Icon name="chrome.check" size={12} className="text-zv-primary shrink-0" /> : null}
        </button>

        {/* Archived only */}
        <button
          type="button"
          aria-pressed={archivedOnly}
          onMouseEnter={scheduleCloseSubmenu}
          onClick={() => toggleArchivedOnly()}
          data-testid="display-toggle-archived-only"
          className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span className="whitespace-nowrap">{t('display.archivedOnly')}</span>
          {archivedOnly ? <Icon name="chrome.check" size={12} className="text-zv-primary shrink-0" /> : null}
        </button>

        <div className="border-t border-zv-line my-0.5" />

        {/* Mark all as read */}
        <button
          type="button"
          onMouseEnter={scheduleCloseSubmenu}
          onClick={() => {
            markAllSessionsAsRead();
            restoresFocusRef.current = true;
            onClose();
          }}
          data-testid="display-action-mark-all-read"
          className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span className="whitespace-nowrap">{t('display.markAllRead')}</span>
        </button>

        {/* Import conversation */}
        <button
          type="button"
          onMouseEnter={scheduleCloseSubmenu}
          onClick={() => {
            promptImportConversationFile(() => openSurface('workspace'));
            restoresFocusRef.current = true;
            onClose();
          }}
          data-testid="display-action-import-conversation"
          className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span className="whitespace-nowrap">{t('sidebar.importConversation')}</span>
        </button>
      </div>

      {/* Invisible hover safe-zone corridor between main menu and flyout */}
      {activeSubmenu && submenuPlacement.bridgeWidth > 0 && (
        <div
          aria-hidden="true"
          onMouseEnter={clearHoverTimer}
          onMouseLeave={scheduleCloseSubmenu}
          style={{
            top: `${submenuPlacement.bridgeTop}px`,
            left: `${submenuPlacement.bridgeLeft}px`,
            width: `${submenuPlacement.bridgeWidth}px`,
            height: `${submenuPlacement.bridgeHeight}px`,
          }}
          className="fixed z-[49] bg-transparent"
        />
      )}

      {/* Flyout Submenu rendered as a sibling outside menuRef so fixed positioning stays viewport-relative */}
      {activeSubmenu && (
        <div
          ref={submenuRef}
          role="group"
          onMouseEnter={clearHoverTimer}
          onMouseLeave={scheduleCloseSubmenu}
          onKeyDown={handleSubmenuKeyDown}
          style={{ top: `${submenuPlacement.top}px`, left: `${submenuPlacement.left}px` }}
          data-testid={`display-submenu-${activeSubmenu}`}
          className="fixed min-w-[208px] w-max max-w-[260px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none"
        >
          {activeSubmenu === 'groupBy' &&
            groupByOptions.map((option) =>
              renderCheckRow(
                option.label,
                groupBy === option.id,
                () => setGroupBy(option.id),
                `display-group-by-${option.id}`,
              ),
            )}

          {activeSubmenu === 'sortConversations' &&
            sortConversationOptions.map((option) =>
              renderCheckRow(
                option.label,
                sortOrder === option.id,
                () => setSortOrder(option.id),
                `display-sort-conversations-${option.id}`,
              ),
            )}

          {activeSubmenu === 'sortProjects' &&
            sortProjectOptions.map((option) =>
              renderCheckRow(
                option.label,
                projectSortOrder === option.id,
                () => setProjectSortOrder(option.id),
                `display-sort-projects-${option.id}`,
              ),
            )}

          {activeSubmenu === 'filter' && (
            <>
              <div className="px-2.5 pt-1 pb-0.5 text-[10.5px] font-medium text-zv-muted">
                {t('display.filterStatus')}
              </div>
              {triageOptions.map((option) =>
                renderCheckRow(
                  option.label,
                  triageFilter === option.id,
                  () => setTriageFilter(triageFilter === option.id ? 'all' : option.id),
                  `display-triage-${option.id}`,
                  <span className="text-[10.5px] font-mono text-zv-muted">{option.count}</span>,
                ),
              )}

              <div className="border-t border-zv-line my-0.5" />

              {renderCheckRow(
                t('display.filterLast7Days'),
                sidebarFilters.last7Days,
                () => toggleSidebarFilter('last7Days'),
                'display-filter-last-7-days',
              )}
              {renderCheckRow(
                t('display.filterAutomations'),
                sidebarFilters.automationsOnly,
                () => toggleSidebarFilter('automationsOnly'),
                'display-filter-automations',
              )}
              {renderCheckRow(
                t('display.filterPlugins'),
                sidebarFilters.pluginsOnly,
                () => toggleSidebarFilter('pluginsOnly'),
                'display-filter-plugins',
              )}

              <div className="border-t border-zv-line my-0.5" />

              <div className="px-2.5 pt-1 pb-0.5 text-[10.5px] font-medium text-zv-muted">
                {t('display.filterEnvironment')}
              </div>
              {renderCheckRow(
                t('display.filterThisComputer'),
                sidebarFilters.environment === 'local',
                () =>
                  setEnvironmentFilter(sidebarFilters.environment === 'local' ? 'all' : 'local'),
                'display-filter-env-local',
              )}
              {renderCheckRow(
                t('display.filterRemote'),
                sidebarFilters.environment === 'remote',
                () =>
                  setEnvironmentFilter(sidebarFilters.environment === 'remote' ? 'all' : 'remote'),
                'display-filter-env-remote',
              )}

              {activeFilterCount > 0 && (
                <>
                  <div className="border-t border-zv-line my-0.5" />
                  <button
                    type="button"
                    onClick={() => resetAllSidebarFilters()}
                    data-testid="display-options-triage-reset"
                    className="px-2.5 py-1.5 rounded-lg text-left text-[11.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    {t('display.clearAllFilters')}
                  </button>
                </>
              )}
            </>
          )}

          {activeSubmenu === 'display' && (
            <>
              {renderCheckRow(
                t('display.showWorktree'),
                displayFlags.showWorktree,
                () => toggleDisplayFlag('showWorktree'),
                'display-flag-worktree',
              )}
              {renderCheckRow(
                t('display.showDecorations'),
                displayFlags.showDecorations,
                () => toggleDisplayFlag('showDecorations'),
                'display-flag-decorations',
              )}
            </>
          )}
        </div>
      )}
    </>
  );

  return typeof document !== 'undefined'
    ? createPortal(popoverContent, document.body)
    : popoverContent;
};
