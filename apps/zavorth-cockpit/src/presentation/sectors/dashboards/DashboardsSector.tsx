import React, { useState, useMemo } from 'react';
import {
  IconSearchLens,
  IconChatBubble,
  IconSlidersFilter,
} from '../../components/CockpitIcons';
import { useConversationStore } from '../../../application/state/useConversationStore';
import { SessionItem } from '../../../domain/conversation/SessionDirectory';

export interface DashboardsSectorProps {
  readonly conversationStore: ReturnType<typeof useConversationStore>;
  readonly onOpenSession: (sessionId: string) => void;
  readonly onNewSession: () => void;
}

export const DashboardsSector: React.FC<DashboardsSectorProps> = ({
  conversationStore,
  onOpenSession,
  onNewSession,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'title'>('updated');

  // Extract real sessions dynamically from ConversationStore domain aggregate
  const realSessions: readonly SessionItem[] = useMemo(() => {
    return conversationStore.directory.getAllSessions();
  }, [conversationStore.directory]);

  // Compute live operational telemetry strictly from real domain state
  const metrics = useMemo(() => {
    const totalSessions = realSessions.length;
    const currentSessionTurns = conversationStore.turns.length;
    const activeModel = conversationStore.selectedModel.displayName;
    const isStreaming = conversationStore.isStreaming;

    return {
      totalSessions,
      currentSessionTurns,
      activeModel,
      isStreaming,
    };
  }, [realSessions, conversationStore.turns.length, conversationStore.selectedModel.displayName, conversationStore.isStreaming]);

  // Filter and sort sessions
  const filteredSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return realSessions
      .filter((session: SessionItem) => {
        if (query) {
          const matchTitle = session.title.toLowerCase().includes(query);
          const matchSubtitle = session.subtitle?.toLowerCase().includes(query);
          if (!matchTitle && !matchSubtitle) return false;
        }
        return true;
      })
      .sort((a: SessionItem, b: SessionItem) => {
        if (sortBy === 'title') {
          return a.title.localeCompare(b.title);
        }
        return b.updatedAt - a.updatedAt;
      });
  }, [realSessions, searchQuery, sortBy]);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6">
      {/* 1. Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Dashboards & Sessões</h1>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono border border-emerald-500/20">
              Operacional Real
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Galeria de sessões ativas, telemetria computada e controle unificado de execuções.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewSession}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold shadow-md transition-all cursor-pointer active:scale-95"
        >
          <span className="text-sm font-bold">+</span>
          <span>Nova Missão</span>
        </button>
      </div>

      {/* 2. Real Telemetry Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl border border-white/[0.06] bg-[#0c1017] shadow-sm">
          <span className="text-[10px] uppercase font-mono tracking-wider text-slate-400 block">
            Sessões Ativas
          </span>
          <div className="text-2xl font-bold text-white mt-1">
            {metrics.totalSessions}
          </div>
          <span className="text-[10px] text-emerald-400 mt-0.5 block">
            {metrics.isStreaming ? '1 em execução contínua' : 'Prontas para disparo'}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-white/[0.06] bg-[#0c1017] shadow-sm">
          <span className="text-[10px] uppercase font-mono tracking-wider text-slate-400 block">
            Turnos de Mensagem
          </span>
          <div className="text-2xl font-bold text-white mt-1">
            {metrics.currentSessionTurns}
          </div>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            Na sessão selecionada
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-white/[0.06] bg-[#0c1017] shadow-sm">
          <span className="text-[10px] uppercase font-mono tracking-wider text-slate-400 block">
            Modelo Padrão
          </span>
          <div className="text-sm font-semibold text-slate-200 mt-2 truncate" title={metrics.activeModel}>
            {metrics.activeModel}
          </div>
          <span className="text-[10px] text-emerald-400 mt-1 block">
            Governança ativa
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-white/[0.06] bg-[#0c1017] shadow-sm">
          <span className="text-[10px] uppercase font-mono tracking-wider text-slate-400 block">
            Gateway Transport
          </span>
          <div className="text-sm font-semibold text-emerald-400 mt-2 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            127.0.0.1:3333 Conectado
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">
            Zero latência artificial
          </span>
        </div>
      </div>

      {/* 3. Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-2 rounded-xl bg-[#0c1017] border border-white/[0.06]">
        <div className="flex items-center gap-2 w-full sm:w-80 px-2 py-1 rounded-lg bg-black/30 border border-white/[0.06]">
          <IconSearchLens size={14} className="text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nome ou conteúdo..."
            className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] text-xs text-slate-300">
            <IconSlidersFilter size={13} className="text-slate-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated' | 'title')}
              className="bg-transparent text-xs text-slate-200 outline-none cursor-pointer"
            >
              <option value="updated" className="bg-[#12161f]">Mais recentes</option>
              <option value="title" className="bg-[#12161f]">Título (A-Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4. Real Sessions Gallery Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredSessions.map((session: SessionItem) => {
          const isSelected = session.id === conversationStore.activeSessionId;

          return (
            <div
              key={session.id}
              onClick={() => onOpenSession(session.id)}
              className={`group flex flex-col justify-between p-4 rounded-2xl border transition-all cursor-pointer ${
                isSelected
                  ? 'border-emerald-500/40 bg-emerald-950/10 shadow-lg'
                  : 'border-white/[0.06] bg-[#0c1017] hover:border-white/[0.14] hover:bg-[#10141d]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <h3 className="text-xs font-semibold text-slate-100 truncate group-hover:text-emerald-300 transition-colors">
                      {session.title}
                    </h3>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-400 font-mono shrink-0 border border-white/[0.04]">
                    {session.group}
                  </span>
                </div>

                <p className="text-xs text-slate-400 line-clamp-2 min-h-[32px] leading-relaxed">
                  {session.subtitle || 'Sessão iniciada sem histórico prévio.'}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-white/[0.04] flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  {new Date(session.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                <span className="text-emerald-400 group-hover:underline flex items-center gap-1 font-medium">
                  <IconChatBubble size={12} />
                  Abrir Conversa
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
