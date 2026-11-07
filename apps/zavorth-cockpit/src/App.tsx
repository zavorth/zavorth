import React, { useMemo, useEffect } from 'react';
import { SovereignControlRail } from './presentation/rail/SovereignControlRail';
import { SovereignMissionSidebar } from './presentation/sidebar/SovereignMissionSidebar';
import { SovereignHubsSidebar } from './presentation/sidebar/SovereignHubsSidebar';
import { MissionTurnStreamViewport } from './presentation/stream/MissionTurnStreamViewport';
import { MissionPromptComposer } from './presentation/composer/MissionPromptComposer';
import { SovereignCommandPalette } from './presentation/palette/SovereignCommandPalette';
import { DashboardsSector } from './presentation/sectors/dashboards/DashboardsSector';
import { PrismWorkboardSector } from './presentation/sectors/workboard/PrismWorkboardSector';
import { FleetSector } from './presentation/sectors/fleet/FleetSector';
import { SkillsSector } from './presentation/sectors/skills/SkillsSector';
import { TerminalSector } from './presentation/sectors/terminal/TerminalSector';
import { EpistemicCodexSector } from './presentation/sectors/codex/EpistemicCodexSector';
import { CognitiveModelMeshSector } from './presentation/sectors/mesh/CognitiveModelMeshSector';
import { TrustLoopSector } from './presentation/sectors/governance/TrustLoopSector';
import { CockpitSettingsSector } from './presentation/sectors/settings/CockpitSettingsSector';

import { HarnessStreamAdapter } from './infrastructure/harness/HarnessStreamAdapter';
import { LocalStorageMissionPersistenceAdapter } from './infrastructure/storage/LocalStorageMissionPersistenceAdapter';

import { useMissionLedgerStore } from './application/state/useMissionLedgerStore';
import { useTaskOrchestrationStore } from './application/state/useTaskOrchestrationStore';
import { useEpistemicCodexStore } from './application/state/useEpistemicCodexStore';
import { useCognitiveModelMeshStore } from './application/state/useCognitiveModelMeshStore';
import { useTrustLoopStore } from './application/state/useTrustLoopStore';
import { useAgentFleetStore } from './application/state/useAgentFleetStore';
import { useCockpitTelemetryStore } from './application/state/useCockpitTelemetryStore';
import { useCockpitNavigationStore } from './application/state/useCockpitNavigationStore';

export const App: React.FC = () => {
  // Hexagonal Adapters instantiated via memo
  const harnessAdapter = useMemo(() => new HarnessStreamAdapter(), []);
  const persistenceAdapter = useMemo(() => new LocalStorageMissionPersistenceAdapter(), []);

  // Reactive Application Stores
  const missionStore = useMissionLedgerStore(harnessAdapter, persistenceAdapter);
  const taskStore = useTaskOrchestrationStore();
  const codexStore = useEpistemicCodexStore();
  const meshStore = useCognitiveModelMeshStore();
  const trustStore = useTrustLoopStore(harnessAdapter);
  const fleetStore = useAgentFleetStore();
  const telemetryStore = useCockpitTelemetryStore(harnessAdapter);
  const navigationStore = useCockpitNavigationStore();

  const {
    activeRailView,
    activeHubId,
    isSidebarCollapsed,
    isPaletteOpen,
    selectView,
    selectHub,
    toggleSidebar,
    openPalette,
    closePalette,
  } = navigationStore;

  // Global Keyboard Shortcuts (Ctrl+K / Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigationStore.togglePalette();
      }
      if (e.key === 'Escape' && isPaletteOpen) {
        closePalette();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigationStore, isPaletteOpen, closePalette]);

  // Connect to Agent Runtime Harness on mount
  useEffect(() => {
    void harnessAdapter.connect();
    return () => {
      harnessAdapter.disconnect();
    };
  }, [harnessAdapter]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#07090e] text-slate-100 font-sans antialiased selection:bg-emerald-500/20 selection:text-emerald-200">
      {/* 1. Sovereign Control Rail (52px wide) */}
      <SovereignControlRail
        activeView={activeRailView}
        onSelectView={selectView}
        onNewSession={() => {
          void missionStore.createNewMission();
          selectView('chat');
        }}
        onOpenPalette={openPalette}
        pendingApprovalsCount={trustStore.pendingRequests.length}
        isStreaming={missionStore.isStreaming}
      />

      {/* 2. Secondary Sidebar: Sessions Directory or Hubs Catalog (230px wide) */}
      {activeRailView === 'chat' && (
        <SovereignMissionSidebar
          directory={missionStore.directory}
          visibleSessions={missionStore.visibleSessions}
          activeMissionId={missionStore.missionId}
          isCollapsed={isSidebarCollapsed}
          onSelectMission={(id) => void missionStore.switchMission(id)}
          onNewMission={() => void missionStore.createNewMission()}
          onDeleteMission={(id) => void missionStore.deleteMission(id)}
          onFilterChange={missionStore.setFilterQuery}
          onToggleGroup={missionStore.toggleGroupCollapse}
          onToggleCollapse={toggleSidebar}
        />
      )}

      {activeRailView === 'hubs' && (
        <SovereignHubsSidebar
          activeHubId={activeHubId}
          isCollapsed={isSidebarCollapsed}
          onSelectHub={selectHub}
          onToggleCollapse={toggleSidebar}
        />
      )}

      {/* 3. Main Operational Viewport Canvas */}
      <main className="flex-1 flex flex-col h-full overflow-hidden min-w-0 bg-[#0a0d14] relative">
        {/* VIEW A: Primary Mission Turn Stream & Floating Composer */}
        {activeRailView === 'chat' && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <MissionTurnStreamViewport
              missionStore={missionStore}
              telemetryStore={telemetryStore}
              isSidebarCollapsed={isSidebarCollapsed}
              onToggleSidebar={toggleSidebar}
              onApproveAction={(id) => void trustStore.decide(id, true)}
              onRejectAction={(id) => void trustStore.decide(id, false)}
            />

            <MissionPromptComposer
              onDispatch={(prompt, modelId) => missionStore.dispatchPrompt(prompt, modelId)}
              isStreaming={missionStore.isStreaming}
              activeModelId={missionStore.activeModelId}
              onSelectModel={(modelId) => missionStore.setActiveModel(modelId)}
              onInterrupt={() => void harnessAdapter.interruptMission(missionStore.missionId)}
            />
          </div>
        )}

        {/* VIEW B: Operations Hub Sectors */}
        {activeRailView === 'hubs' && (
          <div className="flex-1 overflow-auto p-6 custom-scrollbar">
            {activeHubId === 'dashboards' && (
              <DashboardsSector
                missionStore={missionStore}
                telemetryStore={telemetryStore}
                taskStore={taskStore}
                onOpenSession={(id) => {
                  void missionStore.switchMission(id);
                  selectView('chat');
                }}
                onNewSession={() => {
                  void missionStore.createNewMission();
                  selectView('chat');
                }}
              />
            )}

            {activeHubId === 'workboard' && <PrismWorkboardSector taskStore={taskStore} />}
            {activeHubId === 'fleet' && <FleetSector fleetStore={fleetStore} />}
            {activeHubId === 'skills' && <SkillsSector />}
            {activeHubId === 'terminal' && <TerminalSector />}
            {activeHubId === 'codex' && <EpistemicCodexSector codexStore={codexStore} />}
            {activeHubId === 'mesh' && <CognitiveModelMeshSector meshStore={meshStore} />}
            {activeHubId === 'governance' && <TrustLoopSector trustStore={trustStore} />}
            {activeHubId === 'settings' && <CockpitSettingsSector />}
          </div>
        )}

        {/* Quick View C: Standalone Fleet View */}
        {activeRailView === 'fleet' && (
          <div className="flex-1 overflow-auto p-6 custom-scrollbar">
            <FleetSector fleetStore={fleetStore} />
          </div>
        )}

        {/* Quick View D: Standalone Governance View */}
        {activeRailView === 'governance' && (
          <div className="flex-1 overflow-auto p-6 custom-scrollbar">
            <TrustLoopSector trustStore={trustStore} />
          </div>
        )}

        {/* Quick View E: Standalone Settings View */}
        {activeRailView === 'settings' && (
          <div className="flex-1 overflow-auto p-6 custom-scrollbar">
            <CockpitSettingsSector />
          </div>
        )}
      </main>

      {/* 4. Global Sovereign Command Palette (Ctrl+K Modal) */}
      <SovereignCommandPalette
        isOpen={isPaletteOpen}
        onClose={closePalette}
        onSelectView={selectView}
        onSelectHub={selectHub}
        onNewMission={() => void missionStore.createNewMission()}
      />
    </div>
  );
};
