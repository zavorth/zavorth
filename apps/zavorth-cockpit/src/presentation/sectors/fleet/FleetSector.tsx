import React, { useState } from 'react';
import { ZavorthMascot } from '../../mascot/ZavorthMascot';
import {
  IconTeam,
  IconCpuChip,
  IconSlidersFilter,
} from '../../components/CockpitIcons';

export interface AgentDescriptor {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly model: string;
  readonly status: 'active' | 'idle' | 'executing';
  readonly toolsCount: number;
  readonly description: string;
}

export const INITIAL_FLEET: readonly AgentDescriptor[] = [
  {
    id: 'zavorth-core',
    name: 'Zavorth Core',
    role: 'Orquestrador Geral & Autonomia de Frota',
    model: 'Nemotron 3.5 Lightning 30B',
    status: 'active',
    toolsCount: 18,
    description: 'Coordenação soberana de turnos, despacho de subprocessos e supervisão de tarefas.',
  },
  {
    id: 'codebase-architect',
    name: 'Codebase Architect',
    role: 'Engenheiro de Sistemas & Validador DDD',
    model: 'Claude 3.7 Sonnet',
    status: 'executing',
    toolsCount: 12,
    description: 'Aplicação das regras /arquiteto e /clean-code, decomposição em agregados e refatoração.',
  },
  {
    id: 'security-sentinel',
    name: 'Security Sentinel',
    role: 'Guardião de Limites & Análise AST',
    model: 'Gemini 2.5 Pro',
    status: 'active',
    toolsCount: 8,
    description: 'Auditoria de integridade, zero regressão de dead code e verificação de fronteiras seguras.',
  },
  {
    id: 'knowledge-custodian',
    name: 'Knowledge Custodian',
    role: 'Gestor Epistêmico & ZavorthDex',
    model: 'GPT-4o',
    status: 'idle',
    toolsCount: 6,
    description: 'Indexação vetorial de repositórios, recuperação de âncoras e busca contextual.',
  },
];

export const FleetSector: React.FC = () => {
  const [agents, setAgents] = useState<readonly AgentDescriptor[]>(INITIAL_FLEET);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('zavorth-core');

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) ?? agents[0];

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Frota de Agentes Autônomos</h1>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono border border-emerald-500/20">
              {agents.length} Personas Operacionais
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Gestão dos agentes soberanos, alocação de modelos cognitivos e permissões de ferramentas.
          </p>
        </div>
      </div>

      {/* Agents Roster Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {agents.map((agent) => {
          const isSelected = agent.id === selectedAgentId;

          return (
            <div
              key={agent.id}
              onClick={() => setSelectedAgentId(agent.id)}
              className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? 'border-emerald-500/40 bg-emerald-950/15 shadow-lg'
                  : 'border-white/[0.06] bg-[#0c1017] hover:border-white/[0.14] hover:bg-[#10141d]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center">
                    <ZavorthMascot size={26} mood={agent.status === 'executing' ? 'thinking' : 'idle'} />
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                      agent.status === 'executing'
                        ? 'bg-emerald-500/20 text-emerald-400 animate-pulse'
                        : agent.status === 'active'
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : 'bg-white/[0.04] text-slate-500'
                    }`}
                  >
                    {agent.status === 'executing' ? 'Executando' : agent.status === 'active' ? 'Ativo' : 'Em espera'}
                  </span>
                </div>

                <h3 className="text-xs font-bold text-white group-hover:text-emerald-300">
                  {agent.name}
                </h3>
                <span className="text-[11px] text-emerald-400/90 font-medium block mt-0.5">
                  {agent.role}
                </span>

                <p className="text-[11px] text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                  {agent.description}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-white/[0.04] flex items-center justify-between text-[10px] text-slate-500 font-mono">
                <span className="flex items-center gap-1">
                  <IconCpuChip size={11} />
                  {agent.model.split(' ')[0]}
                </span>
                <span>{agent.toolsCount} ferramentas</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Agent Detail Card */}
      <div className="p-5 rounded-2xl border border-white/[0.08] bg-[#0c1017] space-y-4">
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-3">
            <ZavorthMascot size={32} mood={selectedAgent.status === 'executing' ? 'thinking' : 'idle'} />
            <div>
              <h2 className="text-sm font-bold text-white">{selectedAgent.name}</h2>
              <span className="text-xs text-slate-400">{selectedAgent.role}</span>
            </div>
          </div>
          <span className="text-xs font-mono text-emerald-400 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
            Modelo: {selectedAgent.model}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-3 rounded-xl bg-black/30 border border-white/[0.04] space-y-1.5">
            <span className="text-[10px] uppercase font-mono text-slate-500">Instruções do Sistema</span>
            <p className="text-slate-300 leading-relaxed text-[11px]">
              Agente soberano especializado operando em conformidade estrita com /clean-code, English-first, zero dead code e arquitetura em camadas Domain-Driven Design (DDD).
            </p>
          </div>

          <div className="p-3 rounded-xl bg-black/30 border border-white/[0.04] space-y-1.5">
            <span className="text-[10px] uppercase font-mono text-slate-500">Capacidades e Acesso</span>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {['File System', 'Terminal Runner', 'AST Parser', 'Git Verification', 'LLM Inference', 'Vector Recall'].map((cap) => (
                <span key={cap} className="px-2 py-0.5 rounded bg-white/[0.05] text-slate-300 text-[10px] font-mono">
                  {cap}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
