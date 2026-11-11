import React, { useState } from 'react';
import {
  IconPlus,
  IconSearch,
  IconClock,
  IconAdjustmentsHorizontal,
  IconLayoutSidebar,
  IconChevronDown,
  IconChevronRight,
  IconChevronLeft,
  IconSettings,
  IconMessageCircle,
  IconRobot,
  IconFolders,
} from '@tabler/icons-react';
import type {
  SidebarTab,
  SessionSummary,
  BotSummary,
  ProjectSummary,
  SidebarGroupingMode,
  SidebarSortOrder,
} from './types';
import { SessionsSidebar } from './SessionsSidebar';
import { BotsSidebar } from './BotsSidebar';
import { ProjectsSidebar } from './ProjectsSidebar';

export interface UnifiedSidebarProps {
  readonly activeTab?: SidebarTab | undefined;
  readonly onTabChange?: (tab: SidebarTab) => void;
  readonly onToggleCollapse?: () => void;
  // Sessions props
  readonly sessions: readonly SessionSummary[];
  readonly activeSessionId?: string | undefined;
  readonly onSelectSession: (id: string, isSplit?: boolean) => void;
  readonly onTogglePin: (id: string) => void;
  readonly onRenameSession?: (id: string, newTitle: string) => void;
  readonly onDeleteSession?: (id: string) => void;
  readonly onNewSession?: () => void;
  readonly sessionGroupingMode?: SidebarGroupingMode | undefined;
  readonly sessionSortOrder?: SidebarSortOrder | undefined;
  readonly sessionReferenceNowMs?: number | undefined;
  // Bots props
  readonly bots: readonly BotSummary[];
  readonly selectedBotId?: string | undefined;
  readonly onSelectBot?: (id: string) => void;
  readonly onSpawnBotSession: (id: string) => void;
  readonly onAddToSwarm?: (id: string) => void;
  readonly onInspectBot?: (id: string) => void;
  readonly onCreateBot?: () => void;
  // Projects props
  readonly projects: readonly ProjectSummary[];
  readonly activeProjectId?: string | undefined;
  readonly onSelectProject?: (id: string) => void;
  readonly onOpenFolderDialog: () => void;
  readonly onOpenTerminal?: (path: string) => void;
  readonly onOpenExplorer?: (path: string) => void;
  readonly onNewSessionInProject?: (projectId: string) => void;
  readonly onAddWorktree?: (projectId: string) => void;
  // Navigation & Host
  readonly onOpenMarketplace?: () => void;
  readonly isMarketplaceActive?: boolean | undefined;
  readonly onOpenScheduled?: () => void;
  readonly onOpenSearch?: () => void;
  readonly onOpenSettings?: () => void;
  readonly userName?: string | undefined;
  readonly userRole?: string | undefined;
}

export const UnifiedSidebar: React.FC<UnifiedSidebarProps> = ({
  activeTab: controlledTab,
  onTabChange,
  onToggleCollapse,
  sessions,
  activeSessionId,
  onSelectSession,
  onTogglePin,
  onRenameSession,
  onDeleteSession,
  onNewSession,
  sessionGroupingMode,
  sessionSortOrder,
  sessionReferenceNowMs,
  bots,
  selectedBotId,
  onSelectBot,
  onSpawnBotSession,
  onAddToSwarm,
  onInspectBot,
  onCreateBot,
  projects,
  activeProjectId,
  onSelectProject,
  onOpenFolderDialog,
  onOpenTerminal,
  onOpenExplorer,
  onNewSessionInProject,
  onAddWorktree,
  onOpenMarketplace,
  isMarketplaceActive,
  onOpenScheduled,
  onOpenSearch,
  onOpenSettings,
  userName = 'Rafael',
  userRole = 'Ultra-Code',
}) => {
  const [internalTab, setInternalTab] = useState<SidebarTab>('sessions');
  const activeTab = controlledTab ?? internalTab;

  const handleTabSwitch = (tab: SidebarTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const handleNewAction = () => {
    if (activeTab === 'sessions') {
      onNewSession?.();
    } else if (activeTab === 'bots') {
      if (onCreateBot) {
        onCreateBot();
      } else {
        const firstBot = bots[0];
        if (firstBot) {
          onSpawnBotSession(firstBot.id);
        }
      }
    } else if (activeTab === 'projects') {
      onOpenFolderDialog();
    }
  };

  const getNewButtonLabel = () => {
    switch (activeTab) {
      case 'bots':
        return 'Forge Bot';
      case 'projects':
        return 'Open Project';
      case 'sessions':
      default:
        return 'New Chat';
    }
  };

  return (
    <aside
      className="w-[260px] h-full bg-zv-canvas border-r border-zv-line flex flex-col justify-between select-none text-[13px] shrink-0"
      data-testid="unified-sidebar-rail"
    >
      {/* Top Header: Traffic Lights + Window Navigation */}
      <div className="p-3 pb-1 flex flex-col gap-2.5">
        <div className="flex items-center justify-between pt-0.5 px-0.5">
          {/* Traffic Lights */}
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-zv-danger-solid border border-zv-line-danger inline-block shadow-sm" />
            <span className="w-3 h-3 rounded-full bg-zv-warning-solid border border-zv-line-warning inline-block shadow-sm" />
            <span className="w-3 h-3 rounded-full bg-zv-success-solid border border-zv-line-success inline-block shadow-sm" />
          </div>

          {/* Navigation < > and Sidebar Collapse */}
          <div className="flex items-center gap-1 text-zv-secondary">
            <button
              type="button"
              className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded transition-colors"
              title="Back"
            >
              <IconChevronLeft size={13} />
            </button>
            <button
              type="button"
              className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded transition-colors"
              title="Forward"
            >
              <IconChevronRight size={13} />
            </button>
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded transition-colors ml-1 cursor-pointer"
                title="Toggle sidebar"
                data-testid="toggle-sidebar-button"
              >
                <IconLayoutSidebar size={13} />
              </button>
            )}
          </div>
        </div>

        {/* 3-Tab Segment Switcher: SESSIONS | BOTS | PROJECTS */}
        <div
          className="grid grid-cols-3 gap-0.5 p-0.5 bg-zv-raised border border-zv-line rounded-lg text-[11.5px] font-medium text-zv-secondary"
          data-testid="sidebar-tabs-segment"
        >
          <button
            type="button"
            onClick={() => handleTabSwitch('sessions')}
            className={`h-6 rounded-md flex items-center justify-center gap-1 transition-all cursor-pointer ${
              activeTab === 'sessions'
                ? 'bg-zv-overlay text-zv-primary shadow-xs font-semibold'
                : 'hover:text-zv-primary hover:bg-zv-hover'
            }`}
            data-testid="tab-sessions"
          >
            <IconMessageCircle size={12} className={activeTab === 'sessions' ? 'text-zv-violet' : ''} />
            <span>Chats</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabSwitch('bots')}
            className={`h-6 rounded-md flex items-center justify-center gap-1 transition-all cursor-pointer ${
              activeTab === 'bots'
                ? 'bg-zv-overlay text-zv-primary shadow-xs font-semibold'
                : 'hover:text-zv-primary hover:bg-zv-hover'
            }`}
            data-testid="tab-bots"
          >
            <IconRobot size={12} className={activeTab === 'bots' ? 'text-zv-violet' : ''} />
            <span>Bots</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabSwitch('projects')}
            className={`h-6 rounded-md flex items-center justify-center gap-1 transition-all cursor-pointer ${
              activeTab === 'projects'
                ? 'bg-zv-overlay text-zv-primary shadow-xs font-semibold'
                : 'hover:text-zv-primary hover:bg-zv-hover'
            }`}
            data-testid="tab-projects"
          >
            <IconFolders size={12} className={activeTab === 'projects' ? 'text-zv-violet' : ''} />
            <span>Projects</span>
          </button>
        </div>

        {/* "+ New" Action Button tailored to active tab */}
        <button
          type="button"
          onClick={handleNewAction}
          className="w-full h-8 px-2.5 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary font-medium flex items-center justify-between shadow-sm transition-all cursor-pointer group"
          data-testid="new-sidebar-action-button"
        >
          <div className="flex items-center gap-2">
            <IconPlus size={14} className="text-zv-secondary group-hover:text-zv-primary" />
            <span className="text-[12.5px]">{getNewButtonLabel()}</span>
          </div>
          <span className="text-[10px] text-zv-muted font-mono">⌘N</span>
        </button>

        {/* Global Shortcuts (Search, Scheduled, Customize) */}
        <div className="flex flex-col gap-0.5 pt-0.5 text-zv-secondary">
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              className="h-7 px-2 rounded-md flex items-center justify-between hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 text-[12.5px]">
                <IconSearch size={14} className="text-zv-muted" />
                <span>Search</span>
              </div>
              <span className="text-[10px] text-zv-disabled font-mono">⌘K</span>
            </button>
          )}

          {onOpenScheduled && (
            <button
              type="button"
              onClick={onOpenScheduled}
              className="h-7 px-2 rounded-md flex items-center gap-2 hover:bg-zv-hover hover:text-zv-primary transition-colors text-[12.5px] cursor-pointer"
            >
              <IconClock size={14} className="text-zv-muted" />
              <span>Scheduled</span>
            </button>
          )}

          {onOpenMarketplace && (
            <button
              type="button"
              onClick={onOpenMarketplace}
              className={`h-7 px-2 rounded-md flex items-center gap-2 transition-colors text-[12.5px] cursor-pointer ${
                isMarketplaceActive
                  ? 'bg-zv-overlay text-zv-primary font-medium'
                  : 'hover:bg-zv-hover hover:text-zv-primary text-zv-secondary'
              }`}
              title="Customize: Plugins, Skills & MCP"
              data-testid="sidebar-customize-button"
            >
              <IconAdjustmentsHorizontal
                size={14}
                className={isMarketplaceActive ? 'text-zv-violet' : 'text-zv-muted'}
              />
              <span>Customize</span>
            </button>
          )}
        </div>
      </div>

      {/* Main View Area based on Active Tab */}
      <div className="flex-1 overflow-hidden min-h-0">
        {activeTab === 'sessions' && (
          <SessionsSidebar
            sessions={sessions}
            activeSessionId={activeSessionId}
            onSelectSession={onSelectSession}
            onTogglePin={onTogglePin}
            onRenameSession={onRenameSession}
            onDeleteSession={onDeleteSession}
            onNewSession={onNewSession}
            initialGroupingMode={sessionGroupingMode}
            initialSortOrder={sessionSortOrder}
            referenceNowMs={sessionReferenceNowMs}
          />
        )}

        {activeTab === 'bots' && (
          <BotsSidebar
            bots={bots}
            selectedBotId={selectedBotId}
            onSelectBot={onSelectBot}
            onSpawnBotSession={onSpawnBotSession}
            onAddToSwarm={onAddToSwarm}
            onInspectBot={onInspectBot}
            onCreateBot={onCreateBot}
          />
        )}

        {activeTab === 'projects' && (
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
        )}
      </div>

      {/* Bottom Profile / Settings Row */}
      <div className="p-3 border-t border-zv-line flex items-center justify-between bg-zv-canvas">
        <div className="flex items-center gap-2 cursor-pointer hover:opacity-90 transition-opacity">
          <div className="w-6 h-6 rounded-full bg-zv-violet-soft border border-zv-line-violet flex items-center justify-center text-zv-violet text-[11px] font-semibold">
            {userName.charAt(0).toUpperCase()}
          </div>
          <div className="flex items-center gap-1 text-[12.5px] font-medium text-zv-primary">
            <span>{userName}</span>
            <span className="text-[10px] text-zv-muted font-normal">• {userRole}</span>
            <IconChevronDown size={11} className="text-zv-secondary" />
          </div>
        </div>

        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-1.5 text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded-md transition-colors cursor-pointer"
            title="Settings"
            data-testid="sidebar-settings-button"
          >
            <IconSettings size={15} />
          </button>
        )}
      </div>
    </aside>
  );
};
