import React, { useState, useMemo } from 'react';
import { HeaderBridge } from './presentation/molecules/HeaderBridge';
import { SectorDock, SectorId } from './presentation/molecules/SectorDock';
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

  const [activeSector, setActiveSector] = useState<SectorId>('inbox');
  const [mascotMood, setMascotMood] = useState<MascotMood>('idle');

  const sessionStore = useSessionStore(gatewayAdapter);
  const governanceStore = useGovernanceStore(gatewayAdapter);
  const telemetryStore = useTelemetryStore(gatewayAdapter);
  const themeStore = useThemeStore(themeAdapter);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Top Header Bridge */}
      <HeaderBridge
        currentSector={activeSector}
        activeTheme={themeStore.activeTheme}
        onThemeChange={themeStore.setTheme}
        mascotMood={mascotMood}
        latencyMs={telemetryStore.localNode.latencyMs}
      />

      {/* Main Dynamic Viewport */}
      <div className="flex-1 overflow-hidden relative flex flex-col">
        <DynamicSectorHost
          activeSector={activeSector}
          sessionStore={sessionStore}
          governanceStore={governanceStore}
          telemetryStore={telemetryStore}
          onMascotMoodChange={setMascotMood}
        />

        {/* Floating Navigation Sector Dock */}
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 pointer-events-auto">
          <SectorDock
            activeSector={activeSector}
            onSelectSector={setActiveSector}
            pendingApprovalsCount={governanceStore.pendingApprovals.length}
          />
        </div>
      </div>
    </div>
  );
};
