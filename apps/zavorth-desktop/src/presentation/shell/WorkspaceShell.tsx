import React, { Suspense, lazy, useState, useEffect, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  MarketplaceView,
  ZAVORTH_MODE_ATTRIBUTE,
  useKeybinding,
} from '@zavorth/ui';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { AgentInspectorDrawer } from '@/presentation/zones/bots/AgentInspectorDrawer';
import { ZavorthLoadingScreen } from '@/presentation/components/ZavorthLoadingScreen';
import { BackdropSceneCanvas } from '@/presentation/components/BackdropSceneCanvas';
import { PluginSlotErrorBoundary, PluginTabHost } from '@/presentation/components/PluginSlot';
import {
  applyThemeMod,
  clearThemeMod,
  syncThemeModFromBackend,
} from '@/core/theme/CustomThemeBus';
import { parseThemeModSpec } from '@/core/theme/ThemeModContract';
import {
  loadDesktopRuntimePlugins,
  mountDiscoveredDesktopPlugins,
  unloadDesktopRuntimePlugins,
} from '@/presentation/zones/plugins/DesktopPluginRuntimeLoader';
import {
  IPC_CHANNELS,
  type DiscoveredDesktopPlugin,
} from '../../core/contracts/IpcContracts';
import { $registeredDesktopSurfaces } from '@/core/plugins/DesktopSurfaceRegistry';
import { registerBuiltinDesktopSurfacePlugins } from '@/core/plugins/BuiltinDesktopSurfacePlugins';
import { $registeredDesktopChromeWidgets } from '@/core/plugins/DesktopChromeRegistry';
import { syncDesktopPluginProfile } from '@/core/plugins/DesktopPluginProfileStore';
import { CommandPaletteModal } from './CommandPaletteModal';
import { SessionSwitcherModal } from './SessionSwitcherModal';
import { Titlebar } from '@/presentation/zones/chrome/Titlebar';
import { Statusbar } from '@/presentation/zones/chrome/Statusbar';
import { FindBar } from '@/presentation/zones/chrome/FindBar';
import { FloatingSurfacesHost } from '@/presentation/surfaces';
import { AppContextMenu } from '@/presentation/shell/AppContextMenu';
import { AmbientTipsHost } from '@/presentation/zones/chrome/AmbientTipsHost';
import { GuidedTourOverlay } from '@/presentation/zones/chrome/GuidedTourOverlay';
import { OnboardingWelcomePopup } from './OnboardingWelcomePopup';
import {
  $workspaceSurfaceMode,
  setWorkspaceSurfaceMode,
} from '@/core/workspace/ideModeStore';

const IdeWorkspaceView = lazy(() =>
  import('@/presentation/zones/ide/IdeWorkspaceView').then((m) => ({
    default: m.IdeWorkspaceView,
  })),
);

const CodexView = lazy(() => import('@/app/codex').then((m) => ({ default: m.CodexView })));
const OnboardingSurface = lazy(() =>
  import('@/presentation/zones/onboarding/OnboardingSurface').then((m) => ({ default: m.OnboardingSurface })),
);
const BotCreatorView = lazy(() =>
  import('@/presentation/zones/bots/BotCreatorView').then((m) => ({ default: m.BotCreatorView })),
);
const ScheduleView = lazy(() =>
  import('@/presentation/zones/schedule/ScheduleView').then((m) => ({ default: m.ScheduleView })),
);
const SwarmRoomsView = lazy(() =>
  import('@/presentation/zones/rooms/SwarmRoomsView').then((m) => ({ default: m.SwarmRoomsView })),
);
const WorkspaceConversationsView = lazy(() =>
  import('@/presentation/zones/conversations/WorkspaceConversationsView').then((m) => ({
    default: m.WorkspaceConversationsView,
  })),
);
const UsageAndCostsView = lazy(() =>
  import('@/presentation/zones/usage/UsageAndCostsView').then((m) => ({ default: m.UsageAndCostsView })),
);
const ProfileView = lazy(() =>
  import('@/presentation/zones/profile/ProfileView').then((m) => ({ default: m.ProfileView })),
);
const ArtifactsLibraryView = lazy(() =>
  import('@/presentation/zones/artifacts/ArtifactsLibraryView').then((m) => ({
    default: m.ArtifactsLibraryView,
  })),
);
const KanbanBoardView = lazy(() =>
  import('@/presentation/zones/kanban/KanbanBoardView').then((m) => ({ default: m.KanbanBoardView })),
);
const SettingsModal = lazy(() =>
  import('@/presentation/zones/settings/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const ProvidersSettingsPanel = lazy(() =>
  import('@/presentation/zones/settings/panels/ProvidersSettingsPanel').then((m) => ({
    default: m.ProvidersSettingsPanel,
  })),
);
const MeetingConnectorsSection = lazy(() =>
  import('@/presentation/zones/marketplace/MeetingConnectorsSection').then((m) => ({
    default: m.MeetingConnectorsSection,
  })),
);
const PersonalizeExtensionsSection = lazy(() =>
  import('@/presentation/zones/marketplace/PersonalizeExtensionsSection').then((m) => ({
    default: m.PersonalizeExtensionsSection,
  })),
);
import { $providersList, isProviderConfigured } from '@/core/providers/ProvidersBus';
import {
  activeSessionIdStore,
  botSessionsStore,
  createNewSession,
  editingBotStore,
  initRuntimeSync,
  isStreamingStore,
  promptOpenProjectFolder,
  saveBot,
  sessionsStore,
  setActiveSession,
  setSelectedBotId,
  setSplitSession,
  spawnBotSession,
  splitSessionIdStore,
} from '@/core/session/SessionBus';
import { parsePopoutDeepLink } from '@/core/session/popoutDeepLink';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { chatStreamingStore, approvalsStore } from '@/core/gateway/GatewayStores';
import { useDynamicFavicon } from '@/core/shell/dynamicFavicon';
import {
  activeSurfaceStore,
  closeSurface,
  openOnboardingFromLink,
  openSurface,
  recordSessionNavigation,
  registerSessionNavigationHandlers,
  type DesktopSurface,
} from '@/core/shell/SurfaceBus';
import {
  commandPaletteOpenStore,
  openFindBar,
  refreshGatewayStatus,
  setRightRailOpen,
  setSidebarOpen,
  sidebarOpenStore,
  toggleHudMode,
  toggleRightRail,
  toggleSidebar,
  toggleStatusbar,
} from '@/core/shell/LayoutBus';
import {
  closeSettings,
  openSettings,
  openSettingsFromLink,
  startSettingsLocationSync,
} from '@/core/settings/SettingsBus';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';
import {
  $workspaceLayout,
  adjustUiScaleAction,
  resetUiScaleAction,
  toggleRightPane,
} from '@/core/workspace/workspaceLayoutStorage';
import { keybindingsStore, matchesKeybinding } from '@/core/settings/KeybindingsBus';
import { initDesktopHaptics } from '@/core/motion/HapticsBus';
import { initDesktopKeybinds } from '@/core/keybinds/DesktopKeybindsBus';
import {
  startReasoningDisplayPreferenceSync,
  startTypographyPreferenceSync,
} from '@/core/settings/DomainRuntimeConsumers';
import { startDesktopOnboardingAutoOpen } from '@/core/shell/DesktopOnboardingAutoOpen';
import { startDesktopShellOutboxRecovery } from '@/core/conversation/DesktopConversationRuntime';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { workspaceConnectionStatusStore } from '@/core/gateway/IWorkspaceGatewayPort';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

/** Returns whether the current URL explicitly targets a desktop surface. */
export function hasExplicitDesktopSurfaceDeepLink(search: string): boolean {
  const params = new URLSearchParams(search);
  return (
    params.has('surface') ||
    params.has('settings') ||
    params.has('tab') ||
    params.has('onboarding')
  );
}

export function shouldAutoOpenDesktopOnboarding(
  search: string,
  activeSurface: DesktopSurface,
  openedFromLink: boolean,
): boolean {
  return (
    !openedFromLink &&
    !hasExplicitDesktopSurfaceDeepLink(search) &&
    activeSurface === 'workspace'
  );
}

export const WorkspaceShell: React.FC = () => {
  const isSidebarOpen = useStore(sidebarOpenStore);
  const isPaletteOpen = useStore(commandPaletteOpenStore);
  const localStreaming = useStore(isStreamingStore);
  const gatewayStreaming = useStore(chatStreamingStore);
  const pendingApprovals = useStore(approvalsStore);
  useDynamicFavicon(
    pendingApprovals.length > 0
      ? 'approval'
      : localStreaming || gatewayStreaming
        ? 'thinking'
        : 'idle',
  );
  const workspaceSurfaceMode = useStore($workspaceSurfaceMode);
  const chromeWidgets = useStore($registeredDesktopChromeWidgets);
  const hasChrome = (id: 'sidebar' | 'statusbar' | 'command-palette' | 'overlays'): boolean =>
    chromeWidgets.length === 0 || chromeWidgets.some((w) => w.id === id);
  const [isHoverPeeking, setIsHoverPeeking] = useState(false);

  useEffect(() => {
    const busy = localStreaming || gatewayStreaming;
    void desktopBridge.setWindowIndicator({ progress: busy ? 0.45 : -1 });
  }, [gatewayStreaming, localStreaming]);
  const [bootSplashVisible, setBootSplashVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    } catch (error) { rendererLogger.debug('Ignore matchMedia errors in headless environments.', error); }
    return true;
  });

  useEffect(() => {
    if (!bootSplashVisible) return;
    const timer = window.setTimeout(() => setBootSplashVisible(false), 1100);
    return () => window.clearTimeout(timer);
  }, [bootSplashVisible]);

  const activeSurface = useStore(activeSurfaceStore);
  const registeredSurfaces = useStore($registeredDesktopSurfaces);
  const editingBot = useStore(editingBotStore);
  const providersList = useStore($providersList);
  const workspaceLayout = useStore($workspaceLayout);

  const activeProvidersCount = useMemo(
    () => providersList.filter(isProviderConfigured).length,
    [providersList],
  );

  useEffect(() => {
    const initialSearch = typeof window !== 'undefined' ? window.location.search : '';
    const stopReasoningPreferenceSync = startReasoningDisplayPreferenceSync();
    const stopTypographyPreferenceSync = startTypographyPreferenceSync();
    initDesktopHaptics();
    initDesktopKeybinds();
    let runtimeSyncStarted = false;
    const stopRuntimeSync = workspaceConnectionStatusStore.subscribe((status) => {
      if (status !== 'connected' || runtimeSyncStarted) return;
      runtimeSyncStarted = true;
      void initRuntimeSync();
    });
    openSettingsFromLink();
    const stopSettingsLocationSync = startSettingsLocationSync();
    const stopShellOutboxRecovery = startDesktopShellOutboxRecovery(
      () => getRendererGatewayClient() as Parameters<typeof startDesktopShellOutboxRecovery>[0] extends () => infer R ? R : never,
    );
    void refreshGatewayStatus();
    const offGatewayStatusState =
      typeof window !== 'undefined' && window.zavorthDesktop?.ipcOn
        ? window.zavorthDesktop.ipcOn('gateway:state-change', () => {
            void refreshGatewayStatus();
          })
        : null;
    const openedFromLink = openOnboardingFromLink();
    const initialParams = typeof window !== 'undefined' ? new URLSearchParams(initialSearch) : null;
    if (openedFromLink || initialParams?.get('popout') === '1') {
      setSidebarOpen(false);
    } else if (initialParams?.get('surface') === 'conversations') {
      openSurface('conversations');
    } else if (initialParams?.get('surface') === 'artifacts') {
      openSurface('artifacts');
    }

    // First-run goes straight to onboarding; the Intro film is explicit-only.
    let stopOnboardingAutoOpen: (() => void) | null = null;
    if (
      typeof window !== 'undefined' &&
      shouldAutoOpenDesktopOnboarding(
        initialSearch,
        activeSurfaceStore.get(),
        openedFromLink,
      )
    ) {
      stopOnboardingAutoOpen = startDesktopOnboardingAutoOpen();
    }

    void syncThemeModFromBackend();
    void syncDesktopPluginProfile().finally(() => {
      registerBuiltinDesktopSurfacePlugins();
      void loadDesktopRuntimePlugins();
    });

    const stopDesktopPluginsLive =
      typeof window !== 'undefined' && typeof window.zavorthDesktop?.ipcOn === 'function'
        ? window.zavorthDesktop.ipcOn(IPC_CHANNELS.DESKTOP_PLUGINS_CHANGED, (payload: unknown) => {
            const rec = payload as { readonly plugins?: readonly DiscoveredDesktopPlugin[] } | null;
            if (rec && Array.isArray(rec.plugins)) {
              mountDiscoveredDesktopPlugins(rec.plugins);
            }
          })
        : null;
    const stopThemeModLive =
      typeof window !== 'undefined' && typeof window.zavorthDesktop?.ipcOn === 'function'
        ? window.zavorthDesktop.ipcOn(IPC_CHANNELS.THEME_MOD_CHANGED, (payload: unknown) => {
            const rec = payload as { readonly activeMod?: Record<string, unknown> | null } | null;
            if (!rec?.activeMod) {
              clearThemeMod();
              return;
            }
            const parsed = parseThemeModSpec(rec.activeMod);
            if (parsed) {
              applyThemeMod(parsed);
            }
          })
        : null;

    return () => {
      stopDesktopPluginsLive?.();
      stopThemeModLive?.();
      unloadDesktopRuntimePlugins();
      stopOnboardingAutoOpen?.();
      stopRuntimeSync();
      stopReasoningPreferenceSync();
      stopTypographyPreferenceSync();
      stopSettingsLocationSync();
      stopShellOutboxRecovery();
      offGatewayStatusState?.();
    };
  }, []);

  // Synchronize session selection changes with SurfaceBus navigation history.
  useEffect(() => {
    const unregisterHandlers = registerSessionNavigationHandlers({
      getSessionId: () => activeSessionIdStore.get(),
      setSessionId: (sessionId) => {
        if (!sessionId) {
          activeSessionIdStore.set('');
          return;
        }
        const sessionExists =
          sessionsStore.get().some((session) => session.id === sessionId) ||
          botSessionsStore.get().some((session) => session.id === sessionId);
        if (sessionExists) {
          setActiveSession(sessionId);
        }
      },
    });

    const initialSessionId = activeSessionIdStore.get();
    if (initialSessionId) {
      recordSessionNavigation(initialSessionId);
    }

    const unsubscribeSession = activeSessionIdStore.listen((nextSessionId) => {
      recordSessionNavigation(nextSessionId);
    });

    return () => {
      unsubscribeSession();
      unregisterHandlers();
    };
  }, []);

  // A popout window boots straight into the transcript it was opened for. The
  // target may arrive with the gateway session list, so an absent id waits for
  // the first list that contains it instead of opening a fresh session.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const deepLink = parsePopoutDeepLink(window.location.search);
    if (!deepLink.popout || !deepLink.sessionId) return;
    const targetSessionId = deepLink.sessionId;

    const applyTarget = (): boolean => {
      const exists =
        sessionsStore.get().some((session) => session.id === targetSessionId) ||
        botSessionsStore.get().some((session) => session.id === targetSessionId);
      if (!exists) return false;
      setActiveSession(targetSessionId);
      return true;
    };

    if (applyTarget()) return;
    const unsubscribe = sessionsStore.subscribe(() => {
      if (applyTarget()) unsubscribe();
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.zoom = String(workspaceLayout.uiScale);
    }
  }, [workspaceLayout.uiScale]);

  // Global shortcuts driven by KeybindingsBus plus UI zoom shortcuts.
  useEffect(() => {
    const handleGlobalKeys = (event: KeyboardEvent) => {
      const bindings = keybindingsStore.get();
      if (matchesKeybinding(event, bindings.openSettings)) {
        event.preventDefault();
        openSettings();
      } else if (matchesKeybinding(event, bindings.commandPalette)) {
        event.preventDefault();
        commandPaletteOpenStore.set(!commandPaletteOpenStore.get());
      } else if (matchesKeybinding(event, bindings.toggleRightPanel)) {
        event.preventDefault();
        toggleRightPane();
      } else if (matchesKeybinding(event, bindings.newSession)) {
        event.preventDefault();
        const hasOpenModal =
          activeSurfaceStore.get() === 'settings' ||
          (typeof document !== 'undefined' &&
            document.querySelector('[aria-modal="true"]') !== null);
        if (hasOpenModal) return;
        commandPaletteOpenStore.set(false);
        openSurface('workspace');
        void createNewSession().catch((error: unknown) => {
          rendererLogger.error('[WorkspaceShell] Failed to create new session via shortcut:', error);
        });
      } else if ((event.ctrlKey || event.metaKey) && (event.key === '=' || event.key === '+')) {
        event.preventDefault();
        adjustUiScaleAction(0.1);
      } else if ((event.ctrlKey || event.metaKey) && (event.key === '-' || event.key === '_')) {
        event.preventDefault();
        adjustUiScaleAction(-0.1);
      } else if ((event.ctrlKey || event.metaKey) && event.key === '0') {
        event.preventDefault();
        resetUiScaleAction();
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, []);

  const actionHandlers = useMemo(() => {
    const slotHandlers = Object.fromEntries(
      Array.from({ length: 9 }, (_, idx) => [
        `session.slot.${idx + 1}`,
        () => {
          const target = sessionsStore.get()[idx];
          if (target) {
            openSurface('workspace');
            setActiveSession(target.id);
          }
        },
      ]),
    );

    return {
      ...slotHandlers,
      'composer.focus': () => {
        openSurface('workspace');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('zavorth:focus-composer'));
        }
      },
      'view.toggleSidebar': () => toggleSidebar(),
      'view.toggleRightSidebar': () => toggleRightRail(),
      'view.toggleStatusbar': () => toggleStatusbar(),
      'view.showFiles': () => toggleRightRail('files'),
      'view.showBrowser': () => toggleRightRail('feed'),
      'view.showTerminal': () => toggleRightRail('terminal'),
      'view.toggleReview': () => toggleRightRail('changes'),
      'view.toggleHud': () => toggleHudMode(),
      'view.findInPage': () => openFindBar(),
      'view.findNext': () => {
        window.dispatchEvent(new CustomEvent('zavorth:find-step', { detail: 'next' }));
      },
      'view.findPrevious': () => {
        window.dispatchEvent(new CustomEvent('zavorth:find-step', { detail: 'previous' }));
      },
      'view.closeTab': () => {
        if (splitSessionIdStore.get()) {
          setSplitSession(null);
        } else {
          setRightRailOpen(false);
        }
      },
      'view.reopenTab': () => setRightRailOpen(true),
      'workspace.openFolder': () => {
        void promptOpenProjectFolder();
      },
      'nav.commandPalette': () => {
        commandPaletteOpenStore.set(!commandPaletteOpenStore.get());
      },
      'nav.commandCenter': () => openSurface('capabilities'),
      'nav.profiles': () => openSurface('profile'),
      'nav.skills': () => openSurface('marketplace'),
      'nav.workbench': () => {
        openSurface('workspace');
        setWorkspaceSurfaceMode(
          $workspaceSurfaceMode.get() === 'ide' ? 'chat' : 'ide',
        );
      },
      'nav.messaging': () => openSurface('marketplace'),
      'nav.artifacts': () => openSurface('artifacts'),
      'nav.cron': () => openSurface('scheduled'),
      'nav.agents': () => openSurface('bots'),
      'nav.settings': () => openSettings(),
      'nav.onboarding': () => {
        setSidebarOpen(false);
        openSurface('onboarding');
      },
      'keybinds.openPanel': () => openSettings('shortcuts'),
      'session.new': () => {
        commandPaletteOpenStore.set(false);
        openSurface('workspace');
        void createNewSession();
      },
      'session.next': () => {
        const list = sessionsStore.get();
        if (list.length <= 1) return;
        const index = list.findIndex((session) => session.id === activeSessionIdStore.get());
        const next = list[(index + 1) % list.length];
        if (next) setActiveSession(next.id);
      },
      'session.prev': () => {
        const list = sessionsStore.get();
        if (list.length <= 1) return;
        const index = list.findIndex((session) => session.id === activeSessionIdStore.get());
        const previous = list[(index - 1 + list.length) % list.length];
        if (previous) setActiveSession(previous.id);
      },
      'appearance.toggleMode': () => {
        if (typeof document === 'undefined') return;
        const current = document.documentElement.getAttribute(ZAVORTH_MODE_ATTRIBUTE);
        document.documentElement.setAttribute(
          ZAVORTH_MODE_ATTRIBUTE,
          current === 'light' ? 'dark' : 'light',
        );
      },
    };
  }, []);

  useKeybinding(actionHandlers);

  // Edge hover-peek detection while the pinned sidebar is closed.
  useEffect(() => {
    if (isSidebarOpen) {
      setIsHoverPeeking(false);
      return;
    }

    const handlePointerMove = (event: MouseEvent) => {
      if (event.clientX <= 14) {
        setIsHoverPeeking(true);
      } else if (isHoverPeeking && event.clientX > 274) {
        setIsHoverPeeking(false);
      }
    };

    window.addEventListener('mousemove', handlePointerMove);
    return () => window.removeEventListener('mousemove', handlePointerMove);
  }, [isSidebarOpen, isHoverPeeking]);

  return (
    <div className="relative flex flex-col h-screen w-screen bg-zv-canvas text-zv-primary overflow-hidden select-none">
      <BackdropSceneCanvas />
      <PluginTabHost />
      {activeSurface !== 'onboarding' && <Titlebar />}

      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {hasChrome('sidebar') && !isSidebarOpen && activeSurface !== 'onboarding' && (
          <div
            className="fixed left-0 top-0 bottom-0 w-[14px] z-30 pointer-events-auto cursor-e-resize"
            onMouseEnter={() => setIsHoverPeeking(true)}
            data-testid="edge-hover-trigger"
          />
        )}

        {hasChrome('sidebar') && !isSidebarOpen && isHoverPeeking && activeSurface !== 'onboarding' && (
          <div
            className="fixed left-0 top-0 bottom-0 z-40 shadow-2xl transition-transform duration-200 ease-out bg-zv-canvas"
            onMouseLeave={() => setIsHoverPeeking(false)}
            data-testid="hover-peek-sidebar"
          >
            <SidebarRail
              onToggleCollapse={() => {
                setIsHoverPeeking(false);
                setSidebarOpen(false);
              }}
              onOpenCommandPalette={() => commandPaletteOpenStore.set(true)}
            />
          </div>
        )}

        {hasChrome('sidebar') && isSidebarOpen && activeSurface !== 'onboarding' && workspaceSurfaceMode !== 'ide' && (
          <SidebarRail
            onToggleCollapse={() => setSidebarOpen(false)}
            onOpenCommandPalette={() => commandPaletteOpenStore.set(true)}
          />
        )}

        <main id="workspace-main-content" className="flex-1 flex overflow-hidden min-w-0">
          <Suspense fallback={<div className="flex-1 bg-zv-canvas" />}>
          {(() => {
            const resolvedSurfaceId =
              activeSurface === 'workspace'
                ? workspaceSurfaceMode === 'ide'
                  ? 'ide'
                  : 'workspace'
                : activeSurface;
            const dynamicSurface =
              activeSurface !== 'settings'
                ? registeredSurfaces.find((surface) => surface.id === resolvedSurfaceId)
                : null;
            if (dynamicSurface) {
              return (
                <PluginSlotErrorBoundary pluginId={dynamicSurface.pluginId}>
                  {dynamicSurface.render({ onNavigateBack: closeSurface, className: 'flex-1' })}
                </PluginSlotErrorBoundary>
              );
            }
            return null;
          })() ?? (activeSurface === 'onboarding' ? (
            <OnboardingSurface onNavigateBack={closeSurface} className="flex-1" />
          ) : activeSurface === 'marketplace' || activeSurface === 'capabilities' ? (
            <MarketplaceView
              operations={desktopMarketplaceOperations}
              onNavigateBack={closeSurface}
              renderProviders={(query) => (
                <ProvidersSettingsPanel externalSearchQuery={query ?? ''} />
              )}
              renderConnectorsExtra={(query) => (
                <div className="flex flex-col gap-6">
                  <MeetingConnectorsSection searchQuery={query ?? ''} />
                  <PersonalizeExtensionsSection searchQuery={query ?? ''} />
                </div>
              )}
              activeProvidersCount={activeProvidersCount}
              onInstallAgentTemplate={(bot) => {
                saveBot(bot);
                setSelectedBotId(bot.id);
              }}
              className="flex-1"
            />
          ) : activeSurface === 'bots' ? (
            <BotCreatorView
              editingBot={editingBot}
              onNavigateBack={() => {
                editingBotStore.set(null);
                closeSurface();
              }}
              onBotCreated={(bot) => {
                saveBot(bot);
                setSelectedBotId(bot.id);
                void spawnBotSession(bot.id);
                editingBotStore.set(null);
                closeSurface();
              }}
              onBotUpdated={(bot) => {
                saveBot(bot);
                editingBotStore.set(null);
                closeSurface();
              }}
              className="flex-1"
            />
          ) : activeSurface === 'scheduled' ? (
            <ScheduleView onNavigateBack={closeSurface} className="flex-1" />
          ) : activeSurface === 'usage' ? (
            <UsageAndCostsView onNavigateBack={closeSurface} className="flex-1" />
          ) : activeSurface === 'profile' ? (
            <ProfileView onNavigateBack={closeSurface} className="flex-1" />
          ) : activeSurface === 'artifacts' ? (
            <ArtifactsLibraryView onNavigateBack={closeSurface} className="flex-1" />
          ) : activeSurface === 'kanban' ? (
            <KanbanBoardView onNavigateBack={closeSurface} />
          ) : activeSurface === 'rooms' ? (
            <SwarmRoomsView onNavigateBack={closeSurface} className="flex-1" />
          ) : activeSurface === 'conversations' ? (
            <WorkspaceConversationsView />
          ) : activeSurface === 'codex' ? (
            <CodexView onNavigateBack={closeSurface} />
          ) : workspaceSurfaceMode === 'ide' ? (
            <IdeWorkspaceView
              onExitIdeMode={() => setWorkspaceSurfaceMode('chat')}
            />
          ) : (
            <UnifiedWorkspace />
          ))}
          </Suspense>
        </main>

        {hasChrome('overlays') && <AgentInspectorDrawer />}

        {hasChrome('overlays') && <FindBar />}
      </div>

      {hasChrome('statusbar') && activeSurface !== 'onboarding' && workspaceSurfaceMode === 'ide' && <Statusbar />}

      {hasChrome('command-palette') && (
        <CommandPaletteModal
          isOpen={isPaletteOpen}
          onClose={() => commandPaletteOpenStore.set(false)}
          onToggleSidebar={() => setSidebarOpen(!sidebarOpenStore.get())}
        />
      )}
      {hasChrome('overlays') && <SessionSwitcherModal />}

      {activeSurface === 'settings' && (() => {
        const settingsSurface = registeredSurfaces.find((surface) => surface.id === 'settings');
        if (!settingsSurface) {
          return (
            <Suspense fallback={null}>
              <SettingsModal isOpen onClose={closeSettings} />
            </Suspense>
          );
        }
        return (
          <Suspense fallback={null}>
            <PluginSlotErrorBoundary pluginId={settingsSurface.pluginId}>
              {settingsSurface.render({ onNavigateBack: closeSettings })}
            </PluginSlotErrorBoundary>
          </Suspense>
        );
      })()}
      {hasChrome('overlays') && <FloatingSurfacesHost />}
      <AppContextMenu />
      {hasChrome('overlays') && <AmbientTipsHost />}
      {hasChrome('overlays') && <GuidedTourOverlay />}
      <OnboardingWelcomePopup />
      <ZavorthLoadingScreen visible={bootSplashVisible} />
    </div>
  );
};
