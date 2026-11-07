import React, { useState } from 'react';
import {
  IconKanban,
  IconChevronRight,
  IconChatBubble,
  IconSlidersFilter,
} from '../../components/CockpitIcons';
import {
  WorkboardAggregate,
  WorkboardCard,
  WorkboardCardStatus,
  WorkboardPriority,
} from '../../../domain/workboard/WorkboardAggregate';

export interface WorkboardSectorProps {
  readonly onOpenSession?: (sessionId: string) => void;
}

export const WorkboardSector: React.FC<WorkboardSectorProps> = ({
  onOpenSession,
}) => {
  const [board, setBoard] = useState<WorkboardAggregate>(() => WorkboardAggregate.createDefault());
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newAgent, setNewAgent] = useState('Zavorth Core');
  const [newPriority, setNewPriority] = useState<WorkboardPriority>('medium');

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const newCard: WorkboardCard = {
      id: `task-${Date.now().toString(36)}`,
      title: newTitle.trim(),
      description: newDesc.trim() || 'Sem descrição adicional.',
      status: 'backlog',
      agent: newAgent,
      priority: newPriority,
      updatedAt: new Date(),
    };

    setBoard((prev) => prev.addCard(newCard));
    setNewTitle('');
    setNewDesc('');
    setIsCreatingTask(false);
  };

  const handleMoveStatus = (id: string, nextStatus: WorkboardCardStatus) => {
    setBoard((prev) => prev.moveCard(id, nextStatus));
  };

  const columns: { id: WorkboardCardStatus; title: string; color: string; badge: string }[] = [
    { id: 'backlog', title: 'BACKLOG', color: 'bg-slate-500', badge: 'text-slate-400' },
    { id: 'in_progress', title: 'EM EXECUÇÃO', color: 'bg-emerald-400 animate-pulse', badge: 'text-emerald-400' },
    { id: 'review', title: 'REVISÃO & APROVAÇÃO', color: 'bg-amber-400', badge: 'text-amber-400' },
    { id: 'done', title: 'CONCLUÍDO', color: 'bg-emerald-500', badge: 'text-emerald-500' },
  ];

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Workboard Kanban</h1>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono border border-emerald-500/20">
              Orquestração de Missões
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Gestão de tarefas operacionais, atribuição de agentes e avanço de estágios em tempo real.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreatingTask(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold shadow-md transition-all cursor-pointer active:scale-95"
        >
          <span className="text-sm font-bold">+</span>
          <span>Nova Tarefa</span>
        </button>
      </div>

      {/* New Task Inline Modal */}
      {isCreatingTask && (
        <form
          onSubmit={handleCreateCard}
          className="p-4 rounded-2xl border border-emerald-500/30 bg-[#0d121c] shadow-2xl space-y-3 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">
              Criar Nova Tarefa Operacional
            </span>
            <button
              type="button"
              onClick={() => setIsCreatingTask(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2 space-y-2">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Título da missão..."
                autoFocus
                className="w-full px-3 py-2 rounded-xl border border-white/[0.08] bg-black/40 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-emerald-500/50"
              />
              <textarea
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Descrição e escopo técnico..."
                rows={2}
                className="w-full px-3 py-2 rounded-xl border border-white/[0.08] bg-black/40 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-emerald-500/50 resize-none"
              />
            </div>

            <div className="space-y-2">
              <div>
                <label className="text-[10px] text-slate-400 font-mono block mb-1">Agente Responsável</label>
                <select
                  value={newAgent}
                  onChange={(e) => setNewAgent(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-white/[0.08] bg-[#12161f] text-xs text-slate-200 outline-none"
                >
                  <option value="Zavorth Core">Zavorth Core</option>
                  <option value="Codebase Architect">Codebase Architect</option>
                  <option value="Security Sentinel">Security Sentinel</option>
                  <option value="Knowledge Custodian">Knowledge Custodian</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 font-mono block mb-1">Prioridade</label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as WorkboardPriority)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-white/[0.08] bg-[#12161f] text-xs text-slate-200 outline-none"
                >
                  <option value="low">Baixa</option>
                  <option value="medium">Média</option>
                  <option value="high">Alta</option>
                  <option value="critical">Crítica</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full mt-2 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-all cursor-pointer shadow"
              >
                Salvar Tarefa no Backlog
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Kanban Board Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
        {columns.map((col) => {
          const cardsInCol = board.getCardsByStatus(col.id);

          return (
            <div
              key={col.id}
              className="p-3 rounded-2xl border border-white/[0.06] bg-[#0a0d14] flex flex-col min-h-[450px]"
            >
              {/* Column Header */}
              <div className="flex items-center justify-between px-1 pb-3 border-b border-white/[0.06] mb-3">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${col.color}`} />
                  <span className={`text-[11px] font-mono font-bold tracking-wider ${col.badge}`}>
                    {col.title}
                  </span>
                </div>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/[0.05] text-slate-400 font-mono">
                  {cardsInCol.length}
                </span>
              </div>

              {/* Cards List */}
              <div className="space-y-3 flex-1 overflow-y-auto custom-scrollbar">
                {cardsInCol.length === 0 ? (
                  <div className="h-32 flex items-center justify-center text-[11px] text-slate-600 border border-dashed border-white/[0.04] rounded-xl">
                    Nenhuma tarefa neste estágio
                  </div>
                ) : (
                  cardsInCol.map((card) => (
                    <div
                      key={card.id}
                      className="group p-3.5 rounded-xl border border-white/[0.06] bg-[#0e121a] hover:border-white/[0.14] transition-all shadow-sm space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          {card.agent}
                        </span>
                        <span
                          className={`text-[9px] uppercase font-mono px-1 py-0.2 rounded ${
                            card.priority === 'critical'
                              ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                              : card.priority === 'high'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {card.priority}
                        </span>
                      </div>

                      <div>
                        <h4 className="text-xs font-semibold text-slate-100 group-hover:text-emerald-300 transition-colors">
                          {card.title}
                        </h4>
                        <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                          {card.description}
                        </p>
                      </div>

                      {card.sessionId && onOpenSession && (
                        <div
                          onClick={() => onOpenSession(card.sessionId!)}
                          className="flex items-center gap-1 text-[10px] text-emerald-400 hover:underline cursor-pointer pt-1"
                        >
                          <IconChatBubble size={11} />
                          <span>Sessão: {card.sessionId}</span>
                        </div>
                      )}

                      {/* Status Transition Controls */}
                      <div className="flex items-center justify-between pt-2 border-t border-white/[0.04] text-[10px]">
                        {col.id !== 'backlog' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleMoveStatus(
                                card.id,
                                col.id === 'done'
                                  ? 'review'
                                  : col.id === 'review'
                                    ? 'in_progress'
                                    : 'backlog'
                              )
                            }
                            className="text-slate-500 hover:text-slate-300 cursor-pointer"
                          >
                            ← Voltar
                          </button>
                        )}
                        <span className="flex-1" />
                        {col.id !== 'done' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleMoveStatus(
                                card.id,
                                col.id === 'backlog'
                                  ? 'in_progress'
                                  : col.id === 'in_progress'
                                    ? 'review'
                                    : 'done'
                              )
                            }
                            className="text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-0.5 cursor-pointer ml-auto"
                          >
                            <span>Avançar</span>
                            <IconChevronRight size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
