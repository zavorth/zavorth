import { useState, useCallback } from 'react';

export type NavigationRailView = 'chat' | 'hubs' | 'fleet' | 'governance' | 'settings';

export type CockpitHubId =
  | 'dashboards'
  | 'workboard'
  | 'fleet'
  | 'skills'
  | 'terminal'
  | 'codex'
  | 'mesh'
  | 'governance'
  | 'settings';

export function useCockpitNavigationStore() {
  const [activeRailView, setActiveRailView] = useState<NavigationRailView>('chat');
  const [activeHubId, setActiveHubId] = useState<CockpitHubId>('dashboards');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);

  const selectView = useCallback((view: NavigationRailView) => {
    setActiveRailView(view);
  }, []);

  const selectHub = useCallback((hubId: CockpitHubId) => {
    setActiveHubId(hubId);
    setActiveRailView('hubs');
  }, []);

  const toggleSidebar = useCallback(() => {
    setIsSidebarCollapsed((prev) => !prev);
  }, []);

  const openPalette = useCallback(() => setIsPaletteOpen(true), []);
  const closePalette = useCallback(() => setIsPaletteOpen(false), []);
  const togglePalette = useCallback(() => setIsPaletteOpen((prev) => !prev), []);

  return {
    activeRailView,
    activeHubId,
    isSidebarCollapsed,
    isPaletteOpen,
    selectView,
    selectHub,
    toggleSidebar,
    openPalette,
    closePalette,
    togglePalette,
  };
}

export type CockpitNavigationStore = ReturnType<typeof useCockpitNavigationStore>;
