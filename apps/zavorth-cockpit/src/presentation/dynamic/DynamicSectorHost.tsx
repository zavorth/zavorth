import React, { Suspense, lazy } from 'react';
import { SectorId } from '../molecules/SectorDock';
import { useSessionStore } from '@application/state/useSessionStore';
import { useConversationStore } from '../../application/state/useConversationStore';
import { useGovernanceStore } from '@application/state/useGovernanceStore';
import { useTelemetryStore } from '@application/state/useTelemetryStore';
import { MascotMood } from '../mascot/ZavorthMascot';

// Intelligent Dynamic Code Splitting for each Sector
const LazyDashboardsSector = lazy(() =>
  import('../sectors/dashboards/DashboardsSector').then((m) => ({ default: m.DashboardsSector })),
);
const LazyTerminalSector = lazy(() =>
  import('../sectors/terminal/TerminalSector').then((m) => ({ default: m.TerminalSector })),
);
const LazyWorkboardSector = lazy(() =>
  import('../sectors/workboard/WorkboardSector').then((m) => ({ default: m.WorkboardSector })),
);
const LazyGovernanceSector = lazy(() =>
  import('../sectors/governance/GovernanceSector').then((m) => ({ default: m.GovernanceSector })),
);
const LazyOperationsSector = lazy(() =>
  import('../sectors/operations/OperationsSector').then((m) => ({ default: m.OperationsSector })),
);
const LazyCodexSector = lazy(() =>
  import('../sectors/codex/CodexSector').then((m) => ({ default: m.CodexSector })),
);
const LazyFabricSector = lazy(() =>
  import('../sectors/fabric/FabricSector').then((m) => ({ default: m.FabricSector })),
);

export interface DynamicSectorHostProps {
  readonly activeSector: SectorId;
  readonly onSelectSector: (sector: SectorId) => void;
  readonly sessionStore: ReturnType<typeof useSessionStore>;
  readonly conversationStore?: ReturnType<typeof useConversationStore>;
  readonly governanceStore: ReturnType<typeof useGovernanceStore>;
  readonly telemetryStore: ReturnType<typeof useTelemetryStore>;
  readonly onMascotMoodChange: (mood: MascotMood) => void;
}

const SectorLoadingSkeleton: React.FC = () => (
  <div className="flex-1 flex items-center justify-center p-8 select-none">
    <div className="glass-panel p-6 rounded-2xl flex items-center gap-3 animate-pulse">
      <div className="w-4 h-4 rounded-full bg-emerald-400" />
      <span className="text-xs font-mono text-slate-300">Resolving dynamic sector module...</span>
    </div>
  </div>
);

export const DynamicSectorHost: React.FC<DynamicSectorHostProps> = ({
  activeSector,
  onSelectSector,
  sessionStore,
  conversationStore,
  governanceStore,
  telemetryStore,
  onMascotMoodChange,
}) => {
  return (
    <main className="flex-1 overflow-hidden relative flex flex-col bg-[#07090e]">
      <Suspense fallback={<SectorLoadingSkeleton />}>
        {activeSector === 'dashboards' && conversationStore && (
          <LazyDashboardsSector
            conversationStore={conversationStore}
            onOpenSession={() => onSelectSector('inbox')}
            onNewSession={() => onSelectSector('inbox')}
          />
        )}
        {activeSector === 'inbox' && (
          <LazyTerminalSector />
        )}
        {activeSector === 'workboard' && (
          <LazyWorkboardSector
            onOpenSession={() => onSelectSector('inbox')}
          />
        )}
        {activeSector === 'governance' && (
          <LazyGovernanceSector governanceStore={governanceStore} />
        )}
        {activeSector === 'operations' && (
          <LazyOperationsSector telemetryStore={telemetryStore} />
        )}
        {activeSector === 'codex' && <LazyCodexSector />}
        {activeSector === 'fabric' && <LazyFabricSector />}
      </Suspense>
    </main>
  );
};
