import React, { useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  UnifiedSidebar,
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
  openProjectInTerminal,
  openProjectInExplorer,
  updateActiveWorkspace,
} from '@/core/session/SessionBus';
import { activeSurfaceStore, openMarketplace } from '@/core/marketplace/MarketplaceBus';

export interface SidebarRailProps {
  readonly onToggleCollapse?: () => void;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({ onToggleCollapse }) => {
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const projects = useStore(projectsStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const bots = useStore(botsStore);
  const activeTab = useStore(activeSidebarTabStore);
  const activeSurface = useStore(activeSurfaceStore);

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
    const proj = projects.find((p) => p.id === projectId);
    createNewSessionInWorkspace(projectId, proj?.name ?? projectId);
  };

  return (
    <UnifiedSidebar
      activeTab={activeTab}
      onTabChange={setSidebarTab}
      onToggleCollapse={onToggleCollapse}
      sessions={mappedSessions}
      activeSessionId={activeSessionId}
      onSelectSession={handleSelectSession}
      onTogglePin={togglePinSession}
      onRenameSession={renameSession}
      onDeleteSession={deleteSession}
      onNewSession={() => createNewSession()}
      bots={bots}
      onSpawnBotSession={spawnBotSession}
      onAddToSwarm={addBotToSwarm}
      projects={mappedProjects}
      activeProjectId={activeWorkspace?.id}
      onSelectProject={handleSelectProject}
      onOpenFolderDialog={promptOpenProjectFolder}
      onOpenTerminal={openProjectInTerminal}
      onOpenExplorer={openProjectInExplorer}
      onNewSessionInProject={handleNewSessionInProject}
      onOpenMarketplace={openMarketplace}
      isMarketplaceActive={activeSurface === 'marketplace'}
      userName="Rafael"
      userRole="Ultra-Code"
    />
  );
};
