import React, { useState, useMemo } from 'react';
import { HeaderBridge } from './presentation/molecules/HeaderBridge';
import { AppSidebar } from './presentation/molecules/AppSidebar';
import { SectorId } from './presentation/molecules/SectorDock';
import { DynamicSectorHost } from './presentation/dynamic/DynamicSectorHost';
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

  const sessionStore = useSessionStore(gatewayAdapter);
  const governanceStore = useGovernanceStore(gatewayAdapter);
  const telemetryStore = useTelemetryStore(gatewayAdapter);
  const themeStore = useThemeStore(themeAdapter);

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
          mascotMood={mascotMood}
          latencyMs={telemetryStore.localNode.latencyMs}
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
    </div>
  );
};
