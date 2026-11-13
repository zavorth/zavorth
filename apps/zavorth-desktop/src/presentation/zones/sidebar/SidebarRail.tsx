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
  activeSessionIdStore,
  projectsStore,
  activeWorkspaceStore,
  botsStore,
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
  openProjectInTerminal,
  openProjectInExplorer,
  updateActiveWorkspace,
} from '@/core/session/SessionBus';
import {
  activeSurfaceStore,
  openSurface,
} from '@/core/shell/SurfaceBus';
import { openSettings } from '@/core/settings/SettingsBus';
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
        onTabChange={setSidebarTab}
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
        bots={bots}
        onSpawnBotSession={(botId) => {
          openSurface('workspace');
          void spawnBotSession(botId);
        }}
        onAddToSwarm={addBotToSwarm}
        onOpenBotsStudio={() => {
          setSidebarTab('bots');
          openSurface('bots');
        }}
        onCreateBot={() => setIsForgeModalOpen(true)}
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
