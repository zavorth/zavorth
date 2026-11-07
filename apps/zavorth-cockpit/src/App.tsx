import React, { useState, useMemo, useEffect } from 'react';
import { HeaderBridge } from './presentation/molecules/HeaderBridge';
import { AppSidebar } from './presentation/molecules/AppSidebar';
import { SectorId } from './presentation/molecules/SectorDock';
import { DynamicSectorHost } from './presentation/dynamic/DynamicSectorHost';
import { CommandPaletteModal } from './presentation/molecules/CommandPaletteModal';
import { MascotMood } from './presentation/mascot/ZavorthMascot';
import { ZavorthGatewayHttpAdapter } from './infrastructure/gateway/ZavorthGatewayHttpAdapter';
import { DocumentThemeAdapter } from './infrastructure/theme/DocumentThemeAdapter';
import { useSessionStore } from './application/state/useSessionStore';
import { useGovernanceStore } from './application/state/useGovernanceStore';
import { useTelemetryStore } from './application/state/useTelemetryStore';
import { useThemeStore } from './application/state/useThemeStore';

export const App: React.FC = () => {
  const gatewayAdapter = useMemo(() => new ZavorthGatewayHttpAdapter(), []);
  const themeAdapter = useMemo(() => new DocumentThemeAdapter(), []);

  const [activeSector, setActiveSector] = useState<SectorId>('dashboards');
  const [mascotMood, setMascotMood] = useState<MascotMood>('idle');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  const sessionStore = useSessionStore(gatewayAdapter);
  const governanceStore = useGovernanceStore(gatewayAdapter);
  const telemetryStore = useTelemetryStore(gatewayAdapter);
  const themeStore = useThemeStore(themeAdapter);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Bi-directional PrismUI bridge integration
  useEffect(() => {
    const handlePrismBridgeMessage = (event: MessageEvent) => {
      if (
        event.data &&
        typeof event.data === 'object' &&
        event.data.type === 'zavorth:prism:intent' &&
        typeof event.data.prompt === 'string'
      ) {
        setActiveSector('inbox');
        void sessionStore.submitPrompt(event.data.prompt);
      }
    };
    window.addEventListener('message', handlePrismBridgeMessage);
    return () => window.removeEventListener('message', handlePrismBridgeMessage);
  }, [sessionStore]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#07090e] text-[var(--text-primary)]">
      {/* Persistent Left Sidebar */}
      <AppSidebar
        activeSector={activeSector}
        onSelectSector={setActiveSector}
        pendingApprovalsCount={governanceStore.pendingApprovals.length}
        mascotMood={mascotMood}
        latencyMs={telemetryStore.localNode.latencyMs}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        onNewSession={() => setActiveSector('inbox')}
      />

      {/* Main Execution Canvas */}
      <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
        <HeaderBridge
          currentSector={activeSector}
          activeTheme={themeStore.activeTheme}
          onThemeChange={themeStore.setTheme}
          latencyMs={telemetryStore.localNode.latencyMs}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        />

        <div className="flex-1 overflow-hidden relative flex flex-col">
          <DynamicSectorHost
            activeSector={activeSector}
            onSelectSector={setActiveSector}
            sessionStore={sessionStore}
            governanceStore={governanceStore}
            telemetryStore={telemetryStore}
            onMascotMoodChange={setMascotMood}
          />
        </div>
      </div>

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectSector={setActiveSector}
        onNewSession={() => {
          sessionStore.startNewSession();
          setActiveSector('inbox');
        }}
        onRefreshTelemetry={() => void telemetryStore.refresh()}
      />
    </div>
  );
};
