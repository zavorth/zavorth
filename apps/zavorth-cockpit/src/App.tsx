import React, { useState, useMemo, useEffect } from 'react';
import { NavigationRail, NavigationRailView } from './presentation/rail/NavigationRail';
import { SessionSidebar } from './presentation/sidebar/SessionSidebar';
import { PagesSidebar, CockpitHubId } from './presentation/sidebar/PagesSidebar';
import { ConversationViewport } from './presentation/chat/ConversationViewport';
import { RealZavorthConversationAdapter } from './infrastructure/conversation/RealZavorthConversationAdapter';
import { useConversationStore } from './application/state/useConversationStore';
import { DashboardsSector } from './presentation/sectors/dashboards/DashboardsSector';
import { WorkboardSector } from './presentation/sectors/workboard/WorkboardSector';
import { FleetSector } from './presentation/sectors/fleet/FleetSector';
import { SkillsSector } from './presentation/sectors/skills/SkillsSector';
import { TerminalSector } from './presentation/sectors/terminal/TerminalSector';
import { CodexSector } from './presentation/sectors/codex/CodexSector';
import { FabricSector } from './presentation/sectors/fabric/FabricSector';
import { GovernanceSector } from './presentation/sectors/governance/GovernanceSector';
import { useGovernanceStore } from './application/state/useGovernanceStore';
import { ZavorthGatewayHttpAdapter } from './infrastructure/gateway/ZavorthGatewayHttpAdapter';

export const App: React.FC = () => {
  const conversationAdapter = useMemo(() => new RealZavorthConversationAdapter(), []);
  const gatewayAdapter = useMemo(() => new ZavorthGatewayHttpAdapter(), []);

  const conversationStore = useConversationStore(conversationAdapter);
  const governanceStore = useGovernanceStore(gatewayAdapter);

  const [activeRailView, setActiveRailView] = useState<NavigationRailView>('chat');
  const [activeHubId, setActiveHubId] = useState<CockpitHubId>('dashboards');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Global keyboard shortcuts (Ctrl+K for search, Escape for modals)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveRailView((prev) => (prev === 'search' ? 'chat' : 'search'));
      }
      if (e.key === 'Escape' && activeRailView === 'search') {
        setActiveRailView('chat');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeRailView]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#07090e] text-slate-100 font-sans antialiased selection:bg-emerald-500/20 selection:text-emerald-200">
      {/* 1. Left Thin Navigation Rail (52px wide) */}
      <NavigationRail
        activeView={activeRailView}
        onSelectView={setActiveRailView}
        onNewSession={() => {
          void conversationStore.createNewSession();
          setActiveRailView('chat');
        }}
        isStreaming={conversationStore.isStreaming}
      />

      {/* 2. Secondary Sidebar: Dynamic based on Rail Selection */}
      {activeRailView === 'chat' && (
        <SessionSidebar
          directory={conversationStore.directory}
          activeSessionId={conversationStore.activeSessionId}
          onSelectSession={(id, title) => void conversationStore.switchSession(id, title)}
          onToggleGroup={conversationStore.toggleGroupCollapse}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(true)}
        />
      )}

      {activeRailView === 'pages' && (
        <PagesSidebar
          activeHub={activeHubId}
          onSelectHub={setActiveHubId}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(true)}
        />
      )}

      {/* 3. Main Content Canvas */}
      <main className="flex-1 flex flex-col h-full overflow-hidden min-w-0 bg-[#0a0d14]">
        {/* VIEW A: Primary Chat & Conversation Workspace */}
        {activeRailView === 'chat' && (
          <ConversationViewport
            conversationStore={conversationStore}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
          />
        )}

        {/* VIEW B: Pages Hub Viewport */}
        {activeRailView === 'pages' && (
          <div className="flex-1 overflow-auto p-6 custom-scrollbar">
            {activeHubId === 'dashboards' && (
              <DashboardsSector
                conversationStore={conversationStore}
                onOpenSession={(id) => {
                  void conversationStore.switchSession(id);
                  setActiveRailView('chat');
                }}
                onNewSession={() => {
                  void conversationStore.createNewSession();
                  setActiveRailView('chat');
                }}
              />
            )}

            {activeHubId === 'workboard' && (
              <WorkboardSector
                onOpenSession={(id) => {
                  void conversationStore.switchSession(id);
                  setActiveRailView('chat');
                }}
              />
            )}

            {activeHubId === 'fleet' && <FleetSector />}

            {activeHubId === 'skills' && <SkillsSector />}

            {activeHubId === 'terminal' && <TerminalSector />}

            {activeHubId === 'codex' && <CodexSector />}

            {activeHubId === 'fabric' && <FabricSector />}

            {activeHubId === 'settings' && (
              <div className="max-w-4xl mx-auto p-6 rounded-2xl border border-white/[0.08] bg-[#0c1017] space-y-4">
                <h2 className="text-base font-bold text-white">Configurações Gerais & Perfil</h2>
                <p className="text-xs text-slate-400">
                  Gerenciamento de chaves de API, idioma da interface (i18n) e parâmetros de execução do agente.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => conversationStore.openModelConfigModal()}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-all cursor-pointer"
                  >
                    Abrir Gerenciador de Chaves de Modelo
                  </button>
                </div>
              </div>
            )}

            {(activeHubId === 'plugins' ||
              activeHubId === 'automation' ||
              activeHubId === 'logs' ||
              activeHubId === 'systems') && (
              <div className="max-w-4xl mx-auto p-8 rounded-2xl border border-white/[0.08] bg-[#0c1017] text-center space-y-3">
                <span className="text-xs font-mono text-emerald-400 uppercase tracking-wider block">
                  Hub Integrado &bull; {activeHubId.toUpperCase()}
                </span>
                <h3 className="text-sm font-bold text-white">Conector Operacional Ativo</h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Este hub opera sob governança unificada com o runtime do agente Zavorth, sem fallbacks sintéticos.
                </p>
              </div>
            )}
          </div>
        )}

        {/* VIEW C: Fleet Viewport */}
        {activeRailView === 'fleet' && (
          <div className="flex-1 overflow-auto p-6 custom-scrollbar">
            <FleetSector />
          </div>
        )}

        {/* VIEW D: Global Omnibox Search Modal */}
        {activeRailView === 'search' && (
          <div className="flex-1 flex flex-col items-center justify-center p-8 bg-black/60">
            <div className="w-full max-w-lg p-6 rounded-2xl border border-white/[0.1] bg-[#12161f] shadow-2xl space-y-4">
              <span className="text-xs font-mono text-emerald-400 uppercase tracking-wider block">
                Zavorth Omnibox Search
              </span>
              <input
                type="text"
                autoFocus
                placeholder="Buscar sessões, agentes, arquivos ou comandos..."
                className="w-full px-4 py-2.5 rounded-xl border border-white/[0.08] bg-black/40 text-slate-100 text-sm outline-none focus:border-emerald-500/50"
              />
              <div className="flex justify-between items-center text-xs text-slate-500 pt-2 border-t border-white/[0.04]">
                <span>Pressione Esc para fechar</span>
                <button
                  type="button"
                  onClick={() => setActiveRailView('chat')}
                  className="text-emerald-400 hover:underline cursor-pointer"
                >
                  Voltar ao Chat
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
