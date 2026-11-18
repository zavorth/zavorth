import React, { useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  UnifiedSidebar,
  useTranslator,
  type SessionSummary,
  type ProjectSummary,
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
} from '@/core/session/SessionBus';
import {
  activeSurfaceStore,
  openSurface,
} from '@/core/shell/SurfaceBus';
import { openSettings } from '@/core/settings/SettingsBus';
import { createGatewayGroup, gatewayGroupsStore, openGroupChatSession } from '@/core/gateway/GatewayStores';
import { ProjectContextMenu } from './ProjectContextMenu';
import { DisplayOptionsPopover } from './DisplayOptionsPopover';
import { BotForgeModal } from '@/presentation/zones/bots/BotForgeModal';

export interface SidebarRailProps {
  readonly onToggleCollapse?: () => void;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({ onToggleCollapse }) => {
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

      return {
        id: s.id,
        title: s.title,
        projectId: s.workspaceId,
        projectName: s.workspaceName,
        isPinned: s.isPinned,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        statusIndicator: s.statusIndicator,
        totalTokens: totalTokens > 0 ? totalTokens : undefined,
        costCents: costCents > 0 ? costCents : undefined,
        messageCount: s.messages.length,
      };
    });
  }, [sessions]);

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

  return (
    <>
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
        sessions={mappedSessions}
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
          // A room the gateway knows routes on the gateway. A local group is
          // a different thing: the host has never heard of it, so opening it
          // as a room would make every message fail.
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
            // The bots rail calls both handlers for a group; the room is the
            // same target, so it opens the real room and nothing else.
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
          // Real multi-bot room: created on the gateway, with the focused bot
          // as its first member so the group opens on a live conversation.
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
        onOpenDisplayOptions={(trigger) =>
          setDisplayOptionsTrigger((current) => (current === trigger ? null : trigger))
        }
        displayOptionsOpen={displayOptionsTrigger !== null}
      />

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
