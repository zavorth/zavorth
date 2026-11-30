import React, { useEffect, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  CommandPalette,
  MarketplaceView,
  ZAVORTH_MODE_ATTRIBUTE,
  useKeybinding,
} from '@zavorth/ui';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { CodexView } from '@/app/codex';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { OnboardingSurface } from '@/presentation/zones/onboarding/OnboardingSurface';
import { BotCreatorView } from '@/presentation/zones/bots/BotCreatorView';
import { SettingsModal } from '@/presentation/zones/settings/SettingsModal';
import { Titlebar } from '@/presentation/zones/chrome/Titlebar';
import { Statusbar } from '@/presentation/zones/chrome/Statusbar';
import { FindBar } from '@/presentation/zones/chrome/FindBar';
import { FloatingSurfacesHost } from '@/presentation/surfaces';
import {
  activeSessionIdStore,
  createNewSession,
  editingBotStore,
  initRuntimeSync,
  saveBot,
  sessionsStore,
  setActiveSession,
  setSelectedBotId,
  setSplitSession,
  spawnBotSession,
  splitSessionIdStore,
} from '@/core/session/SessionBus';
import {
  activeSurfaceStore,
  closeSurface,
  openOnboardingFromLink,
  openSurface,
  type DesktopSurface,
} from '@/core/shell/SurfaceBus';
import {
  commandPaletteOpenStore,
  openFindBar,
  refreshGatewayStatus,
  setRightRailOpen,
  setSidebarOpen,
  setSidebarWidth,
  sidebarOpenStore,
  sidebarWidthStore,
  findBarQueryStore,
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
import { initDesktopHaptics } from '@/core/motion/HapticsBus';
import { initDesktopKeybinds } from '@/core/keybinds/DesktopKeybindsBus';
import {
  startReasoningDisplayPreferenceSync,
  startTypographyPreferenceSync,
} from '@/core/settings/DomainRuntimeConsumers';
import { startDesktopOnboardingAutoOpen } from '@/core/shell/DesktopOnboardingAutoOpen';
import { startQuickEntryBridge } from '@/core/surfaces/QuickEntryBridge';
import { startDesktopShellOutboxRecovery } from '@/core/conversation/DesktopConversationRuntime';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { ContextWindowSync } from '@/core/context/ContextWindowSync';
import {
  installIntroRevealBridgeListeners,
  shouldPlayFirstRunIntro,
  startIntroReveal,
} from '@/app/intro-reveal/intro-state';

/**
 * Returns whether the current URL explicitly targets a desktop surface.
 * Settings use `tab`, while the shell surface registry uses `surface`.
 */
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
  const sidebarWidth = useStore(sidebarWidthStore);
  const isPaletteOpen = useStore(commandPaletteOpenStore);
  const activeSurface = useStore(activeSurfaceStore);
  const editingBot = useStore(editingBotStore);

  useEffect(() => {
    const initialSearch =
      typeof window !== 'undefined' ? window.location.search : '';
    const stopReasoningPreferenceSync = startReasoningDisplayPreferenceSync();
    const stopTypographyPreferenceSync = startTypographyPreferenceSync();
    initDesktopHaptics();
    initDesktopKeybinds();
    void initRuntimeSync();
    openSettingsFromLink();
    const stopSettingsLocationSync = startSettingsLocationSync();
    const stopQuickEntryBridge = startQuickEntryBridge();
    const stopIntroListeners = installIntroRevealBridgeListeners();
    if (
      typeof window !== 'undefined' &&
      window.zavorthDesktop?.introReveal &&
      shouldPlayFirstRunIntro(hasExplicitDesktopSurfaceDeepLink(initialSearch))
    ) {
      startIntroReveal();
    }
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
    if (openedFromLink) {
      setSidebarOpen(false);
    }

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

    return () => {
      stopOnboardingAutoOpen?.();
      stopReasoningPreferenceSync();
      stopTypographyPreferenceSync();
      stopSettingsLocationSync();
      stopQuickEntryBridge();
      stopIntroListeners();
      stopShellOutboxRecovery();
      offGatewayStatusState?.();
    };
  }, []);

  const actionHandlers = useMemo(
    () => ({
      'view.toggleSidebar': () => toggleSidebar(),
      'view.toggleRightSidebar': () => toggleRightRail(),
      'view.toggleStatusbar': () => toggleStatusbar(),
      'view.showFiles': () => toggleRightRail('files'),
      'view.showBrowser': () => toggleRightRail('feed'),
      'view.showTerminal': () => toggleRightRail('terminal'),
      'view.toggleReview': () => toggleRightRail('changes'),
      'view.toggleHud': () => toggleHudMode(),
      'view.findInPage': () => openFindBar(),
      'view.findNext': () => void window.zavorthDesktop?.findNext?.(findBarQueryStore.get()),
      'view.findPrevious': () => void window.zavorthDesktop?.findPrevious?.(findBarQueryStore.get()),
      'view.closeTab': () => {
        if (splitSessionIdStore.get()) {
          setSplitSession(null);
        } else {
          setRightRailOpen(false);
        }
      },
      'view.reopenTab': () => setRightRailOpen(true),
      'nav.commandPalette': () => {
        commandPaletteOpenStore.set(!commandPaletteOpenStore.get());
      },
      'nav.settings': () => openSettings(),
      'nav.onboarding': () => {
        setSidebarOpen(false);
        openSurface('onboarding');
      },
      'keybinds.openPanel': () => openSettings('shortcuts'),
      'session.new': () => {
        void createNewSession();
      },
      'session.next': () => {
        const list = sessionsStore.get();
        if (list.length <= 1) return;
        const idx = list.findIndex((s) => s.id === activeSessionIdStore.get());
        const next = list[(idx + 1) % list.length];
        if (next) setActiveSession(next.id);
      },
      'session.prev': () => {
        const list = sessionsStore.get();
        if (list.length <= 1) return;
        const idx = list.findIndex((s) => s.id === activeSessionIdStore.get());
        const prev = list[(idx - 1 + list.length) % list.length];
        if (prev) setActiveSession(prev.id);
      },
      'appearance.toggleMode': () => {
        if (typeof document === 'undefined') return;
        const current = document.documentElement.getAttribute(ZAVORTH_MODE_ATTRIBUTE);
        document.documentElement.setAttribute(
          ZAVORTH_MODE_ATTRIBUTE,
          current === 'light' ? 'dark' : 'light'
        );
      },
    }),
    []
  );

  useKeybinding(actionHandlers);

  const handleSidebarResizeStart = (e: React.MouseEvent): void => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const onMouseMove = (moveEvt: MouseEvent): void => {
      setSidebarWidth(startWidth + (moveEvt.clientX - startX));
    };

    const onMouseUp = (): void => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-zv-canvas text-zv-primary overflow-hidden select-none">
      <ContextWindowSync />
      {/* Top Native Titlebar (hidden during full-screen onboarding) */}
      {activeSurface !== 'onboarding' && <Titlebar />}

      {/* Middle Shell: Left Sidebar + Main Surface */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {isSidebarOpen && activeSurface !== 'onboarding' && (
          <div className="flex h-full shrink-0">
            <div style={{ width: `${sidebarWidth}px` }} className="h-full flex shrink-0 overflow-hidden">
              <SidebarRail onToggleCollapse={() => setSidebarOpen(false)} />
            </div>
            <div
              onMouseDown={handleSidebarResizeStart}
              data-testid="sidebar-resizer"
              className="w-1 cursor-col-resize hover:bg-[var(--zv-alias-accent-solid)]/60 transition-colors bg-transparent shrink-0"
              title="Drag to resize sidebar"
            />
          </div>
        )}

        <main id="workspace-main-content" className="flex-1 flex overflow-hidden min-w-0">
          {activeSurface === 'onboarding' ? (
            <OnboardingSurface onNavigateBack={closeSurface} className="flex-1" />
          ) : activeSurface === 'marketplace' ? (
            <MarketplaceView
              operations={desktopMarketplaceOperations}
              onNavigateBack={closeSurface}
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
          ) : activeSurface === 'codex' ? (
            <CodexView onNavigateBack={closeSurface} />
          ) : (
            <UnifiedWorkspace />
          )}
        </main>

        {/* Capture-phase Find-in-Page Bar */}
        <FindBar />
      </div>

      {/* Bottom Statusbar (hidden during full-screen onboarding) */}
      {activeSurface !== 'onboarding' && <Statusbar />}

      {/* Global Command Palette */}
      <CommandPalette
        isOpen={isPaletteOpen}
        onOpenChange={(open) => commandPaletteOpenStore.set(open)}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={activeSurface === 'settings'}
        onClose={closeSettings}
      />

      {/* Floating Surfaces Host (§15 F2: Island, HUD, Companion, Quick Entry, Wake Indicator) */}
      <FloatingSurfacesHost />
    </div>
  );
};
