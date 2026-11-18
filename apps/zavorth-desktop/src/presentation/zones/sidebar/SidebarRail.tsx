import React, { useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  UnifiedSidebar,
  useTranslator,
  type SessionSummary,
  type ProjectSummary,
  type SessionStatusIndicator,
  type MessageKey,
} from '@zavorth/ui';
import {
  sessionsStore,
  botSessionsStore,
  activeSessionIdStore,
  projectsStore,
  activeWorkspaceStore,
  botsStore,
  selectedBotIdStore,
  setSelectedBotId,
  activeSidebarTabStore,
  setSidebarTab,
  setActiveSession,
  setSplitSession,
  createNewSession,
  createNewSessionInWorkspace,
  togglePinSession,
  renameSession,
  deleteSession,
  promptOpenProjectFolder,
  spawnBotSession,
  addBotToSwarm,
  saveBot,
  openBotEditor,
  openBotCreator,
  botGroupsStore,
  selectedGroupIdStore,
  pinnedBotIdsStore,
  togglePinBot,
  spawnBotGroupSession,
  openProjectInTerminal,
  openProjectInExplorer,
  updateActiveWorkspace,
  streamingSessionIdsStore,
} from '@/core/session/SessionBus';
import {
  activeSurfaceStore,
  openSurface,
} from '@/core/shell/SurfaceBus';
import { openSettings } from '@/core/settings/SettingsBus';
import { createGatewayGroup, gatewayGroupsStore, openGroupChatSession, approvalsStore } from '@/core/gateway/GatewayStores';
import { serverRequestsStore } from '@/core/gateway/serverRequestsStore';
import {
  triageFilterStore,
  setTriageFilter,
  computeSessionTriageStatus,
  ackSessionViewed,
  getTriagePillCounts,
  unreadSessionIdsStore,
  type SessionTriageFilter,
} from '@/core/session/sessionUnreadStore';
import { ProjectContextMenu } from './ProjectContextMenu';
import { DisplayOptionsPopover } from './DisplayOptionsPopover';
import { BotForgeModal } from '@/presentation/zones/bots/BotForgeModal';

export interface SidebarRailProps {
  readonly onToggleCollapse?: () => void;
  readonly onOpenCommandPalette?: () => void;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({
  onToggleCollapse,
  onOpenCommandPalette,
}) => {
  const t = useTranslator();
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const projects = useStore(projectsStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const bots = useStore(botsStore);
  const activeTab = useStore(activeSidebarTabStore);
  const activeSurface = useStore(activeSurfaceStore);
  const selectedBotId = useStore(selectedBotIdStore);
  const botGroups = useStore(botGroupsStore);
  const gatewayGroups = useStore(gatewayGroupsStore);
  const selectedGroupId = useStore(selectedGroupIdStore);
  const pinnedBotIds = useStore(pinnedBotIdsStore);

  // Reactive subscriptions for triage calculations
  const triageFilter = useStore(triageFilterStore);
  const unreadIds = useStore(unreadSessionIdsStore);
  const streamingIds = useStore(streamingSessionIdsStore);
  const serverRequests = useStore(serverRequestsStore);
  const approvals = useStore(approvalsStore);

  const [activeContextMenuProjectId, setActiveContextMenuProjectId] = useState<string | null>(null);
  const [contextMenuTop, setContextMenuTop] = useState(200);
  const [isForgeModalOpen, setIsForgeModalOpen] = useState(false);
  const [displayOptionsTrigger, setDisplayOptionsTrigger] = useState<HTMLButtonElement | null>(null);

  const mappedSessions: readonly SessionSummary[] = useMemo(() => {
    return sessions.map((s) => {
      const totalTokens = s.messages.reduce((acc, m) => {
        if (!m.tokenomics) return acc;
        return (
          acc +
          m.tokenomics.promptTokens +
          m.tokenomics.reasoningTokens +
          m.tokenomics.completionTokens +
          (m.tokenomics.cacheReadTokens || 0)
        );
      }, 0);

      const costCents = s.messages.reduce(
        (acc, m) => acc + (m.tokenomics?.costCents ?? 0),
        0
      );

      const triage = computeSessionTriageStatus(s.id);
      const statusIndicator: SessionStatusIndicator =
        triage === 'needs-attention'
          ? 'amber'
          : triage === 'working'
          ? 'blue'
          : triage === 'unread'
          ? 'green'
          : 'none';

      return {
        id: s.id,
        title: s.title,
        projectId: s.workspaceId,
        projectName: s.workspaceName,
        isPinned: s.isPinned,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        statusIndicator,
        totalTokens: totalTokens > 0 ? totalTokens : undefined,
        costCents: costCents > 0 ? costCents : undefined,
        messageCount: s.messages.length,
      };
    });
  }, [sessions, unreadIds, streamingIds, serverRequests, approvals]);

  const filteredSessions = useMemo(() => {
    if (triageFilter === 'all') return mappedSessions;
    return mappedSessions.filter((s) => computeSessionTriageStatus(s.id) === triageFilter);
  }, [mappedSessions, triageFilter]);

  const pillCounts = useMemo(() => {
    return getTriagePillCounts(sessions.map((s) => s.id));
  }, [sessions, unreadIds, streamingIds, serverRequests, approvals]);

  const mappedProjects: readonly ProjectSummary[] = useMemo(() => {
    return projects.map((p) => ({
      id: p.id,
      name: p.name,
      path: p.path,
      createdAt: p.createdAt,
      branch: p.branch,
      dirtyCount: p.dirtyCount,
      worktrees: p.worktrees,
      sessionsCount: sessions.filter((s) => s.workspaceId === p.id).length,
    }));
  }, [projects, sessions]);

  const handleSelectSession = (id: string, isSplit?: boolean) => {
    ackSessionViewed(id);
    openSurface('workspace');
    if (isSplit) {
      setSplitSession(id);
    } else {
      setActiveSession(id);
      const session = sessions.find((s) => s.id === id);
      if (session?.workspaceId) {
        const proj = projects.find((p) => p.id === session.workspaceId);
        if (proj) {
          void updateActiveWorkspace(proj);
        }
      }
    }
  };

  const handleSelectProject = (id: string) => {
    const proj = projects.find((p) => p.id === id);
    if (proj) {
      void updateActiveWorkspace(proj);
    }
  };

  const handleNewSessionInProject = (projectId: string) => {
    openSurface('workspace');
    const proj = projects.find((p) => p.id === projectId);
    createNewSessionInWorkspace(projectId, proj?.name ?? projectId);
  };

  const handleOpenContextMenu = (projectId: string, e: React.MouseEvent) => {
    setActiveContextMenuProjectId(projectId);
    setContextMenuTop(Math.min(e.clientY, window.innerHeight - 200));
  };

  const activeContextMenuProject = useMemo(() => {
    if (!activeContextMenuProjectId) return null;
    return projects.find((p) => p.id === activeContextMenuProjectId) ?? null;
  }, [projects, activeContextMenuProjectId]);

  const triagePills: readonly {
    readonly id: SessionTriageFilter;
    readonly label: string;
    readonly count: number;
    readonly testId: string;
  }[] = [
    {
      id: 'all',
      label: t('sidebar.triage.all' as MessageKey) || 'All',
      count: pillCounts.all,
      testId: 'triage-pill-all',
    },
    {
      id: 'needs-attention',
      label: t('sidebar.triage.needsAttention' as MessageKey) || 'Needs you',
      count: pillCounts.needsAttention,
      testId: 'triage-pill-needs-attention',
    },
    {
      id: 'working',
      label: t('sidebar.triage.working' as MessageKey) || 'Working',
      count: pillCounts.working,
      testId: 'triage-pill-working',
    },
    {
      id: 'unread',
      label: t('sidebar.triage.unread' as MessageKey) || 'Unread',
      count: pillCounts.unread,
      testId: 'triage-pill-unread',
    },
  ];

  return (
    <>
      <aside
        className="w-[260px] h-full bg-zv-canvas border-r border-zv-line flex flex-col select-none text-[13px] shrink-0 overflow-hidden"
        data-testid="sidebar-rail-host"
      >
        {activeTab === 'sessions' && (
          <div
            className="px-2 pt-1.5 pb-1 border-b border-zv-line/40 flex items-center gap-1 flex-wrap text-[10.5px] font-medium bg-zv-canvas z-10 shrink-0"
            data-testid="sidebar-triage-filter-pills"
          >
            {triagePills.map((pill) => {
              const isActive = triageFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setTriageFilter(pill.id)}
                  className={`px-2 py-0.5 rounded-full flex items-center gap-1 transition-colors cursor-pointer shrink-0 text-[10.5px] ${
                    isActive
                      ? 'bg-zv-hover text-zv-primary font-semibold shadow-xs'
                      : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover/60'
                  }`}
                  data-testid={pill.testId}
                  data-active={isActive}
                >
                  <span>{pill.label}</span>
                  {pill.count > 0 && (
                    <span
                      className={`px-1 py-0.2 rounded-full text-[9px] font-mono leading-none ${
                        pill.id === 'needs-attention'
                          ? 'bg-zv-sunken text-zv-accent font-semibold'
                          : pill.id === 'working'
                          ? 'bg-zv-accent-soft text-zv-accent font-semibold'
                          : pill.id === 'unread'
                          ? 'bg-zv-hover text-zv-primary font-semibold'
                          : 'bg-zv-sunken text-zv-muted'
                      }`}
                    >
                      {pill.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex-1 min-h-0 [&>aside]:w-full [&>aside]:h-full [&>aside]:border-r-0">
          <UnifiedSidebar
            activeTab={activeTab}
            onTabChange={(tab) => {
              setSidebarTab(tab);
              if (tab === 'sessions') {
                openSurface('workspace');
                const currentActiveId = activeSessionIdStore.get();
                const isBot = botSessionsStore.get().some((b: { id: string }) => b.id === currentActiveId);
                if (isBot) {
                  const normalSessions = sessionsStore.get();
                  if (normalSessions.length > 0) {
                    activeSessionIdStore.set(normalSessions[0].id);
                  } else {
                    activeSessionIdStore.set('');
                  }
                }
              } else if (tab === 'bots') {
                setSelectedBotId(null);
                openSurface('bots');
              }
            }}
            onToggleCollapse={onToggleCollapse}
            layoutVariant="legacy-tree"
            sessions={filteredSessions}
            activeSessionId={activeSessionId}
            onSelectSession={handleSelectSession}
            onTogglePin={togglePinSession}
            onRenameSession={renameSession}
            onDeleteSession={deleteSession}
            onNewSession={() => {
              openSurface('workspace');
              createNewSession();
            }}
            bots={bots ?? []}
            groups={botGroups}
            selectedBotId={selectedBotId ?? undefined}
            selectedGroupId={selectedGroupId ?? undefined}
            pinnedBotIds={pinnedBotIds}
            onSelectBot={(id) => {
              setSelectedBotId(id);
              selectedGroupIdStore.set(null);
              openSurface('workspace');
              void spawnBotSession(id);
            }}
            onSelectGroup={(groupId) => {
              selectedGroupIdStore.set(groupId);
              selectedBotIdStore.set(null);
              openSurface('workspace');
              const room = gatewayGroups.find((group) => group.id === groupId);
              if (room) {
                openGroupChatSession(room.id, room.memberIds);
                return;
              }
              void spawnBotGroupSession(groupId);
            }}
            onSpawnBotSession={(id) => {
              const room = gatewayGroups.find((group) => group.id === id);
              if (room) {
                selectedGroupIdStore.set(room.id);
                selectedBotIdStore.set(null);
                openSurface('workspace');
                openGroupChatSession(room.id, room.memberIds);
              } else if (id.startsWith('bot-group-')) {
                const grpId = id.replace(/^bot-group-/, '');
                selectedGroupIdStore.set(grpId);
                selectedBotIdStore.set(null);
                openSurface('workspace');
                void spawnBotGroupSession(grpId);
              } else {
                setSelectedBotId(id);
                selectedGroupIdStore.set(null);
                openSurface('workspace');
                void spawnBotSession(id);
              }
            }}
            onTogglePinBot={togglePinBot}
            onAddToSwarm={addBotToSwarm}
            onOpenBotsStudio={() => {
              setSidebarTab('bots');
              openBotCreator();
            }}
            onCreateBot={() => {
              setSidebarTab('bots');
              openBotCreator();
            }}
            onCreateGroup={() => {
              const memberIds = activeSessionId ? [activeSessionId] : [];
              void createGatewayGroup(t('bots.sidebar.createGroup'), memberIds)
                .then((group) => {
                  setSidebarTab('bots');
                  selectedBotIdStore.set(null);
                  selectedGroupIdStore.set(group.id);
                  openSurface('workspace');
                })
                .catch((error: unknown) => {
                  console.error('[SidebarRail] Failed to create gateway group:', error);
                });
            }}
            onEditBot={(bot) => {
              setSidebarTab('bots');
              openBotEditor(bot);
            }}
            isBotsActive={activeTab === 'bots'}
            projects={mappedProjects}
            activeProjectId={activeWorkspace?.id}
            onSelectProject={handleSelectProject}
            onOpenFolderDialog={() => void promptOpenProjectFolder(t('sidebar.openProjectFolder'))}
            onOpenTerminal={openProjectInTerminal}
            onOpenExplorer={openProjectInExplorer}
            onNewSessionInProject={handleNewSessionInProject}
            onOpenProjectContextMenu={handleOpenContextMenu}
            onOpenMarketplace={() => openSurface('marketplace')}
            isMarketplaceActive={activeSurface === 'marketplace'}
            onOpenScheduled={() => openSurface('scheduled')}
            isScheduledActive={activeSurface === 'scheduled'}
            onOpenSettings={() => openSettings()}
            onOpenSearch={onOpenCommandPalette}
            onOpenDisplayOptions={(trigger) =>
              setDisplayOptionsTrigger((current) => (current === trigger ? null : trigger))
            }
            displayOptionsOpen={displayOptionsTrigger !== null}
          />
        </div>
      </aside>

      {displayOptionsTrigger && (
        <DisplayOptionsPopover
          trigger={displayOptionsTrigger}
          onClose={() => setDisplayOptionsTrigger(null)}
        />
      )}

      <BotForgeModal
        isOpen={isForgeModalOpen}
        onClose={() => setIsForgeModalOpen(false)}
        onSave={(newBot) => {
          saveBot(newBot);
          setIsForgeModalOpen(false);
        }}
      />

      {activeContextMenuProject && (
        <ProjectContextMenu
          project={activeContextMenuProject}
          top={contextMenuTop}
          onClose={() => setActiveContextMenuProjectId(null)}
        />
      )}
    </>
  );
};
