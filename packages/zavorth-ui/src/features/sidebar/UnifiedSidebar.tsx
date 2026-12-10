import React, { useState } from 'react';
import {
  IconPlus,
  IconSearch,
  IconAdjustmentsHorizontal,
  IconLayoutSidebar,
  IconChevronDown,
  IconChevronRight,
  IconChevronLeft,
  IconSettings,
  IconMessageCircle,
  IconRobot,
  IconFolders,
  IconArrowLeft,
  IconClock,
  IconBook,
  IconUsersGroup,
  IconPuzzle,
} from '@tabler/icons-react';
import {
  DISPLAY_OPTIONS_POPOVER_ID,
  type SidebarTab,
  type SessionSummary,
  type BotSummary,
  type BotGroupSummary,
  type ProjectSummary,
  type SidebarGroupingMode,
  type SidebarSortOrder,
  type ProjectSortOrder,
  type SessionTriageFilter,
  type TriagePillItem,
  type SidebarDisplayFlags,
  type SidebarActiveFilterChip,
} from './types';
import { SessionsSidebar } from './SessionsSidebar';
import { BotsSidebar } from './BotsSidebar';
import { useTranslator } from '../../i18n';
import { ProjectsSidebar } from './ProjectsSidebar';
import { AssistantAvatar } from '../avatar/AssistantAvatar';

export { DISPLAY_OPTIONS_POPOVER_ID };

export interface SidebarPluginNavItem {
  readonly id: string;
  readonly title: string;
  readonly isActive: boolean;
  readonly onSelect: () => void;
}

export interface UnifiedSidebarProps {
  readonly activeTab?: SidebarTab | undefined;
  readonly onTabChange?: ((tab: SidebarTab) => void) | undefined;
  readonly onToggleCollapse?: (() => void) | undefined;
  readonly layoutVariant?: ('legacy-tree' | 'segmented') | undefined;
  // Sessions props
  readonly sessions: readonly SessionSummary[];
  readonly activeSessionId?: string | undefined;
  readonly onSelectSession: (id: string, isSplit?: boolean) => void;
  readonly onTogglePin: (id: string) => void;
  readonly onToggleUnreadSession?: ((id: string, nextUnread: boolean) => void) | undefined;
  readonly onRenameSession?: ((id: string, newTitle: string) => void) | undefined;
  readonly onDeleteSession?: ((id: string) => void) | undefined;
  readonly onArchiveSession?: ((id: string) => void) | undefined;
  readonly onUnarchiveSession?: ((id: string) => void) | undefined;
  readonly onNewSession?: (() => void) | undefined;
  readonly sessionGroupingMode?: SidebarGroupingMode | undefined;
  readonly sessionSortOrder?: SidebarSortOrder | undefined;
  readonly projectSortOrder?: ProjectSortOrder | undefined;
  readonly customSessionOrder?: readonly string[] | undefined;
  readonly customProjectOrder?: readonly string[] | undefined;
  readonly onMoveSession?: ((id: string, direction: 'up' | 'down', visibleIds: readonly string[]) => void) | undefined;
  readonly onMoveProject?: ((id: string, direction: 'up' | 'down', visibleIds: readonly string[]) => void) | undefined;
  readonly onReorderSession?: ((draggedId: string, targetId: string, visibleIds: readonly string[]) => void) | undefined;
  readonly onReorderProject?: ((draggedId: string, targetId: string, visibleIds: readonly string[]) => void) | undefined;
  readonly archivedOnly?: boolean | undefined;
  readonly displayFlags?: SidebarDisplayFlags | undefined;
  readonly activeFilterChips?: readonly SidebarActiveFilterChip[] | undefined;
  readonly hasActiveFilters?: boolean | undefined;
  readonly sessionReferenceNowMs?: number | undefined;
  readonly triagePills?: readonly TriagePillItem[] | undefined;
  readonly activeTriageFilter?: SessionTriageFilter | undefined;
  readonly onSelectTriageFilter?: ((filter: SessionTriageFilter) => void) | undefined;
  // Bots props
  readonly bots: readonly BotSummary[];
  readonly groups?: readonly BotGroupSummary[] | undefined;
  readonly selectedBotId?: string | undefined;
  readonly selectedGroupId?: string | undefined;
  readonly pinnedBotIds?: readonly string[] | undefined;
  readonly workingBotIds?: readonly string[] | undefined;
  readonly waitingBotIds?: readonly string[] | undefined;
  readonly onSelectBot?: ((id: string) => void) | undefined;
  readonly onSelectGroup?: ((groupId: string) => void) | undefined;
  readonly onSpawnBotSession: (id: string) => void;
  readonly onTogglePinBot?: ((id: string) => void) | undefined;
  readonly onAddToSwarm?: ((id: string) => void) | undefined;
  readonly onCreateBot?: (() => void) | undefined;
  readonly onCreateGroup?: (() => void) | undefined;
  readonly onOpenBotsStudio?: (() => void) | undefined;
  readonly onEditBot?: ((bot: BotSummary) => void) | undefined;
  readonly isBotsActive?: boolean | undefined;
  // Projects props
  readonly projects: readonly ProjectSummary[];
  readonly activeProjectId?: string | undefined;
  readonly onSelectProject?: ((id: string) => void) | undefined;
  readonly onOpenFolderDialog: () => void;
  readonly onOpenTerminal?: ((path: string) => void) | undefined;
  readonly onOpenExplorer?: ((path: string) => void) | undefined;
  readonly onNewSessionInProject?: ((projectId: string) => void) | undefined;
  readonly onAddWorktree?: ((projectId: string) => void) | undefined;
  readonly onOpenProjectContextMenu?: ((projectId: string, e: React.MouseEvent) => void) | undefined;
  // Navigation & Host
  readonly canGoBack?: boolean | undefined;
  readonly canGoForward?: boolean | undefined;
  readonly onGoBack?: (() => void) | undefined;
  readonly onGoForward?: (() => void) | undefined;
  readonly onOpenMarketplace?: (() => void) | undefined;
  readonly isMarketplaceActive?: boolean | undefined;
  readonly onOpenScheduled?: (() => void) | undefined;
  readonly isScheduledActive?: boolean | undefined;
  readonly onOpenCodex?: (() => void) | undefined;
  readonly isCodexActive?: boolean | undefined;
  readonly onOpenRooms?: (() => void) | undefined;
  readonly isRoomsActive?: boolean | undefined;
  readonly onOpenSearch?: (() => void) | undefined;
  readonly onOpenSettings?: (() => void) | undefined;
  readonly pluginNavItems?: readonly SidebarPluginNavItem[] | undefined;
  /**
   * Opens the options of the conversation list.
   *
   * The trigger is the button that opened them, so the host can place the menu
   * next to it and hand the focus back to it when the menu closes. The host
   * owns the open state, and the button reads it from `displayOptionsOpen`.
   */
  readonly onOpenDisplayOptions?: ((trigger: HTMLButtonElement) => void) | undefined;
  /** Whether the options of the conversation list are on screen. */
  readonly displayOptionsOpen?: boolean | undefined;
  /**
   * The name of the operator.
   *
   * The row is left out when the product does not know who is operating it:
   * a name that is not the operator's would be a lie, and a role that belongs
   * to nobody is noise.
   */
  readonly userName?: string | undefined;
  readonly userRole?: string | undefined;
  /** The assistant's own face, shown above the conversation list. */
  readonly assistantAvatar?: string | null | undefined;
  readonly assistantName?: string | undefined;
}

export const UnifiedSidebar: React.FC<UnifiedSidebarProps> = ({
  activeTab: controlledTab,
  onTabChange,
  onToggleCollapse,
  layoutVariant = 'legacy-tree',
  sessions,
  activeSessionId,
  onSelectSession,
  onTogglePin,
  onToggleUnreadSession,
  onRenameSession,
  onDeleteSession,
  onArchiveSession,
  onUnarchiveSession,
  onNewSession,
  sessionGroupingMode = 'project',
  sessionSortOrder,
  projectSortOrder,
  customSessionOrder,
  customProjectOrder,
  onMoveSession,
  onMoveProject,
  onReorderSession,
  onReorderProject,
  archivedOnly,
  displayFlags,
  activeFilterChips,
  hasActiveFilters,
  sessionReferenceNowMs,
  triagePills,
  activeTriageFilter,
  onSelectTriageFilter,
  bots = [],
  groups = [],
  selectedBotId,
  selectedGroupId,
  pinnedBotIds = [],
  workingBotIds = [],
  waitingBotIds = [],
  onSelectBot,
  onSelectGroup,
  onSpawnBotSession,
  onTogglePinBot,
  onAddToSwarm,
  onCreateBot,
  onCreateGroup,
  onOpenBotsStudio,
  onEditBot,
  isBotsActive = false,
  projects,
  activeProjectId,
  onSelectProject,
  onOpenFolderDialog,
  onOpenTerminal,
  onOpenExplorer,
  onNewSessionInProject,
  onAddWorktree,
  onOpenProjectContextMenu,
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  onOpenMarketplace,
  isMarketplaceActive = false,
  onOpenScheduled,
  isScheduledActive = false,
  onOpenCodex,
  isCodexActive = false,
  onOpenRooms,
  isRoomsActive = false,
  onOpenSearch,
  onOpenSettings,
  pluginNavItems,
  onOpenDisplayOptions,
  displayOptionsOpen = false,
  userName,
  userRole,
  assistantAvatar,
  assistantName,
}) => {
  const t = useTranslator();
  const [internalTab, setInternalTab] = useState<SidebarTab>('sessions');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const activeTab = controlledTab ?? internalTab;

  const handleTabSwitch = (tab: SidebarTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const handleNewAction = () => {
    if (activeTab === 'bots') {
      onCreateBot?.();
    } else {
      onNewSession?.();
    }
  };

  return (
    <aside
      className="w-[260px] h-full bg-zv-raised/30 border-r border-zv-line flex flex-col justify-between select-none text-[13px] shrink-0"
      data-testid="unified-sidebar-rail"
    >
      {/* Top Header: Traffic Lights + Window Navigation */}
      <div className="p-3 pb-1 flex flex-col gap-2.5">
        <div className="flex items-center justify-between pt-0.5 px-0.5">
          {/* Navigation & Controls */}
          <div className="flex items-center gap-1 text-zv-secondary">
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded transition-colors cursor-pointer"
                title={t('sidebar.toggle')}
                aria-label={t('sidebar.toggle')}
                data-testid="toggle-sidebar-button"
              >
                <IconLayoutSidebar size={13} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onGoBack}
              disabled={!canGoBack || !onGoBack}
              className={`p-1 rounded transition-colors ${
                canGoBack && onGoBack
                  ? 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover cursor-pointer'
                  : 'text-zv-disabled/50 opacity-45 cursor-not-allowed'
              }`}
              title={t('action.back')}
              aria-label={t('action.back')}
              data-testid="sidebar-nav-back"
            >
              <IconChevronLeft size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onGoForward}
              disabled={!canGoForward || !onGoForward}
              className={`p-1 rounded transition-colors ${
                canGoForward && onGoForward
                  ? 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover cursor-pointer'
                  : 'text-zv-disabled/50 opacity-45 cursor-not-allowed'
              }`}
              title={t('action.forward')}
              aria-label={t('action.forward')}
              data-testid="sidebar-nav-forward"
            >
              <IconChevronRight size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-1 text-zv-secondary">
            <button
              type="button"
              onClick={() => setIsSearchOpen((prev) => !prev)}
              className={`p-1 hover:text-zv-primary hover:bg-zv-hover rounded transition-colors cursor-pointer ${
                isSearchOpen ? 'text-zv-primary bg-zv-hover' : ''
              }`}
              title={t('sidebar.searchConversations')}
              aria-label={t('sidebar.searchConversations')}
              aria-expanded={isSearchOpen}
              data-testid="sidebar-search-toggle"
            >
              <IconSearch size={13} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Studio Quick Command / Search Trigger Pill */}
        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            data-testid="sidebar-command-search-pill"
            className="w-full h-7 px-2.5 rounded-lg bg-zv-canvas/45 border border-zv-line/60 hover:border-zv-line-strong text-zv-muted hover:text-zv-secondary flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 text-[12px]">
              <IconSearch size={12} stroke={1.5} aria-hidden="true" />
              <span>{t('common.search')}</span>
            </span>
            <kbd className="text-[10px] font-mono text-zv-muted/65">
              Ctrl+K
            </kbd>
          </button>
        )}

        {/* 3-Tab Segment Switcher (ONLY when layoutVariant === 'segmented' for tests) */}
        {layoutVariant === 'segmented' && (
          <div
            className="grid grid-cols-3 gap-0.5 p-0.5 bg-zv-raised border border-zv-line rounded-lg text-[11.5px] font-medium text-zv-secondary"
            data-testid="sidebar-tabs-segment"
          >
            <button
              type="button"
              onClick={() => handleTabSwitch('sessions')}
              className={`h-6 rounded-md flex items-center justify-center gap-1 transition-all cursor-pointer ${
                activeTab === 'sessions'
                  ? 'bg-zv-overlay text-zv-primary shadow-zv-sm font-semibold'
                  : 'hover:text-zv-primary hover:bg-zv-hover'
              }`}
              data-testid="tab-sessions"
            >
              <IconMessageCircle size={12} aria-hidden="true" />
              <span>{t('common.chats')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('bots')}
              className={`h-6 rounded-md flex items-center justify-center gap-1 transition-all cursor-pointer ${
                activeTab === 'bots'
                  ? 'bg-zv-overlay text-zv-primary shadow-zv-sm font-semibold'
                  : 'hover:text-zv-primary hover:bg-zv-hover'
              }`}
              data-testid="tab-bots"
            >
              <IconRobot size={12} aria-hidden="true" />
              <span>{t('sidebar.tabs.bots')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('projects')}
              className={`h-6 rounded-md flex items-center justify-center gap-1 transition-all cursor-pointer ${
                activeTab === 'projects'
                  ? 'bg-zv-overlay text-zv-primary shadow-zv-sm font-semibold'
                  : 'hover:text-zv-primary hover:bg-zv-hover'
              }`}
              data-testid="tab-projects"
            >
              <IconFolders size={12} aria-hidden="true" />
              <span>{t('sidebar.tabs.projects')}</span>
            </button>
          </div>
        )}

        {/* Primary Action Button (+ New Chat or Return to Sessions in Bots Mode) */}
        {activeTab === 'bots' ? (
          <button
            type="button"
            onClick={() => handleTabSwitch('sessions')}
            className="w-full h-8 px-2.5 rounded-lg hover:bg-zv-hover text-zv-primary font-medium flex items-center justify-between transition-colors cursor-pointer group"
            data-testid="nav-sessions"
            title={t('sidebar.returnToSessions')}
          >
            <div className="flex items-center gap-2">
              <IconArrowLeft size={14} className="text-zv-secondary group-hover:text-zv-primary transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
              <span className="text-[12.5px] font-medium">{t('sidebar.sessions')}</span>
            </div>
            <span className="text-[10px] px-1.5 py-0.5 rounded text-zv-muted font-mono">
              {t('action.back')}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleNewAction}
            className="w-full h-7 px-2 rounded-md hover:bg-zv-hover text-zv-primary font-medium flex items-center justify-between transition-colors cursor-pointer group"
            data-testid="sidebar-new-action-button"
          >
            <div className="flex items-center gap-2">
              <IconPlus size={14} stroke={1.5} className="text-zv-secondary group-hover:text-zv-primary" aria-hidden="true" />
              <span className="text-[12.5px]">{t('sidebar.newChat')}</span>
            </div>
            <span className="text-[10.5px] text-zv-muted/75 font-mono">{t('sidebar.newChatShortcut')}</span>
          </button>
        )}

        {/* Legacy-Style Top Navigation Links */}
        {layoutVariant === 'legacy-tree' && (
          <div className="flex flex-col gap-0.5 text-zv-secondary/90">
            {activeTab !== 'bots' && (
              <button
                type="button"
                onClick={() => handleTabSwitch('bots')}
                className="h-7 px-2 rounded-md flex items-center justify-between transition-colors text-[12.5px] cursor-pointer hover:bg-zv-hover hover:text-zv-primary text-zv-secondary/90"
                title={t('sidebar.studioHint')}
                data-testid="nav-bots-studio"
              >
                <div className="flex items-center gap-2">
                  <IconRobot size={14} className="text-zv-muted" aria-hidden="true" />
                  <span>{t('sidebar.tabs.bots')}</span>
                </div>
              </button>
            )}

            {/* Swarm Rooms Link */}
            {onOpenRooms && (
              <button
                type="button"
                onClick={onOpenRooms}
                className={`h-7 px-2 rounded-md flex items-center justify-between transition-colors text-[12.5px] cursor-pointer ${
                  isRoomsActive
                    ? 'bg-zv-overlay text-zv-primary font-medium'
                    : 'hover:bg-zv-hover hover:text-zv-primary text-zv-secondary'
                }`}
                title={t('sidebar.roomsHint')}
                data-testid="nav-rooms"
              >
                <div className="flex items-center gap-2">
                  <IconUsersGroup
                    size={14}
                    className={isRoomsActive ? 'text-zv-primary' : 'text-zv-muted'}
                    aria-hidden="true"
                  />
                  <span>{t('sidebar.rooms')}</span>
                </div>
              </button>
            )}

            {/* Schedule / Cron Automations Link */}
            {onOpenScheduled && (
              <button
                type="button"
                onClick={onOpenScheduled}
                className={`h-7 px-2 rounded-md flex items-center justify-between transition-colors text-[12.5px] cursor-pointer ${
                  isScheduledActive
                    ? 'bg-zv-overlay text-zv-primary font-medium'
                    : 'hover:bg-zv-hover hover:text-zv-primary text-zv-secondary'
                }`}
                title={t('sidebar.scheduledHint')}
                data-testid="nav-scheduled"
              >
                <div className="flex items-center gap-2">
                  <IconClock
                    size={14}
                    className={isScheduledActive ? 'text-zv-primary' : 'text-zv-muted'}
                    aria-hidden="true"
                  />
                  <span>{t('sidebar.scheduled')}</span>
                </div>
              </button>
            )}

            {/* Codex — grounded knowledge base */}
            {onOpenCodex && (
              <button
                type="button"
                onClick={onOpenCodex}
                className={`h-7 px-2 rounded-md flex items-center justify-between transition-colors text-[12.5px] cursor-pointer ${
                  isCodexActive
                    ? 'bg-zv-overlay text-zv-primary font-medium'
                    : 'hover:bg-zv-hover hover:text-zv-primary text-zv-secondary'
                }`}
                title={t('sidebar.codexHint')}
                data-testid="nav-codex"
              >
                <div className="flex items-center gap-2">
                  <IconBook
                    size={14}
                    className={isCodexActive ? 'text-zv-primary' : 'text-zv-muted'}
                    aria-hidden="true"
                  />
                  <span>{t('sidebar.codex')}</span>
                </div>
              </button>
            )}

            {/* Customize / Marketplace Link */}
            {onOpenMarketplace && (
              <button
                type="button"
                onClick={onOpenMarketplace}
                className={`h-7 px-2 rounded-md flex items-center justify-between transition-colors text-[12.5px] cursor-pointer ${
                  isMarketplaceActive
                    ? 'bg-zv-overlay text-zv-primary font-medium'
                    : 'hover:bg-zv-hover hover:text-zv-primary text-zv-secondary'
                }`}
                title={t('sidebar.customizeHint')}
                data-testid="nav-marketplace"
              >
                <div className="flex items-center gap-2">
                  <IconAdjustmentsHorizontal
                    size={14}
                    className={isMarketplaceActive ? 'text-zv-primary' : 'text-zv-muted'}
                    aria-hidden="true"
                  />
                  <span>{t('sidebar.customize')}</span>
                </div>
              </button>
            )}

            {/* Dynamic Plugin Surface Entries */}
            {pluginNavItems &&
              pluginNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onSelect}
                  className={`h-7 px-2 rounded-md flex items-center justify-between transition-colors text-[12.5px] cursor-pointer ${
                    item.isActive
                      ? 'bg-zv-overlay text-zv-primary font-medium'
                      : 'hover:bg-zv-hover hover:text-zv-primary text-zv-secondary'
                  }`}
                  title={item.title}
                  data-testid={`nav-plugin-surface-${item.id}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <IconPuzzle
                      size={14}
                      className={item.isActive ? 'text-zv-primary shrink-0' : 'text-zv-muted shrink-0'}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.title}</span>
                  </div>
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Main Sidebar Content Area: Cleanly routes according to activeTab */}
      <div className="flex-1 overflow-hidden min-h-0">
        {activeTab === 'bots' ? (
          <BotsSidebar
            bots={bots}
            groups={groups}
            selectedBotId={selectedBotId}
            selectedGroupId={selectedGroupId}
            pinnedIds={pinnedBotIds}
            workingBotIds={workingBotIds}
            waitingBotIds={waitingBotIds}
            onSelectBot={onSelectBot}
            onSelectGroup={onSelectGroup}
            onSpawnBotSession={onSpawnBotSession}
            onTogglePin={onTogglePinBot}
            onAddToSwarm={onAddToSwarm}
            onCreateBot={onCreateBot}
            onCreateGroup={onCreateGroup}
            onEditBot={onEditBot}
            onOpenStudio={onOpenBotsStudio}
          />
        ) : activeTab === 'projects' ? (
          <ProjectsSidebar
            projects={projects}
            activeProjectId={activeProjectId}
            onSelectProject={onSelectProject}
            onOpenFolderDialog={onOpenFolderDialog}
            onOpenTerminal={onOpenTerminal}
            onOpenExplorer={onOpenExplorer}
            onNewSessionInProject={onNewSessionInProject}
            onAddWorktree={onAddWorktree}
          />
        ) : (
          <SessionsSidebar
            sessions={sessions}
            activeSessionId={activeSessionId}
            onSelectSession={onSelectSession}
            onTogglePin={onTogglePin}
            onToggleUnreadSession={onToggleUnreadSession}
            onRenameSession={onRenameSession}
            onDeleteSession={onDeleteSession}
            onArchiveSession={onArchiveSession}
            onUnarchiveSession={onUnarchiveSession}
            onNewSession={onNewSession}
            groupingMode={sessionGroupingMode}
            sortOrder={sessionSortOrder}
            projectSortOrder={projectSortOrder}
            customSessionOrder={customSessionOrder}
            customProjectOrder={customProjectOrder}
            onMoveSession={onMoveSession}
            onMoveProject={onMoveProject}
            onReorderSession={onReorderSession}
            onReorderProject={onReorderProject}
            archivedOnly={archivedOnly}
            displayFlags={displayFlags}
            activeFilterChips={activeFilterChips}
            hasActiveFilters={hasActiveFilters}
            onOpenDisplayOptions={onOpenDisplayOptions}
            displayOptionsOpen={displayOptionsOpen}
            initialGroupingMode={sessionGroupingMode}
            initialSortOrder={sessionSortOrder}
            referenceNowMs={sessionReferenceNowMs}
            triagePills={triagePills}
            activeTriageFilter={activeTriageFilter}
            onSelectTriageFilter={onSelectTriageFilter}
            projects={projects}
            activeProjectId={activeProjectId}
            onSelectProject={onSelectProject}
            onOpenFolderDialog={onOpenFolderDialog}
            onNewSessionInProject={onNewSessionInProject}
            onOpenProjectContextMenu={onOpenProjectContextMenu}
            isSearchOpen={isSearchOpen}
            onToggleSearch={() => setIsSearchOpen((p) => !p)}
          />
        )}
      </div>

      {/* Bottom Settings & Profile Row */}
      <div className="px-2.5 py-2 border-t border-zv-line/60 flex items-center justify-between gap-2 bg-transparent">
        {userName ? (
          <div className="flex items-center gap-2 cursor-pointer hover:opacity-90 transition-opacity">
            <div className="w-6 h-6 rounded-full bg-zv-raised border border-zv-line flex items-center justify-center text-zv-primary text-[11px] font-semibold">
              {userName.charAt(0).toUpperCase()}
            </div>
            <div className="flex items-center gap-1 text-[12.5px] font-medium text-zv-primary">
              <span>{userName}</span>
              {userRole ? (
                <span className="text-zv-disabled text-[11px] font-normal">• {userRole}</span>
              ) : null}
              <IconChevronDown size={11} className="text-zv-secondary" aria-hidden="true" />
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12.5px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            title={t('sidebar.settings')}
            aria-label={t('sidebar.settings')}
            data-testid="sidebar-settings-button"
          >
            <IconSettings size={14} stroke={1.5} className="text-zv-muted" aria-hidden="true" />
            <span>{t('sidebar.settings')}</span>
          </button>
        )}

        {userName ? (
          <div className="flex items-center gap-1 ml-auto">
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-1.5 text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded-md transition-colors cursor-pointer"
              title={t('sidebar.settings')}
              aria-label={t('sidebar.settings')}
              data-testid="sidebar-settings-button"
            >
              <IconSettings size={15} stroke={1.5} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </aside>
  );
};
