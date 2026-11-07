import React, { useState } from 'react';
import {
  IconSparkles,
  IconSearchLens,
  IconTerminalPrompt,
} from '../../components/CockpitIcons';

export interface SkillEntry {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: 'architecture' | 'engineering' | 'ui' | 'reverse-engineering' | 'automation';
  readonly path: string;
  readonly version: string;
}

export const INSTALLED_SKILLS: readonly SkillEntry[] = [
  {
    id: 'arquiteto',
    name: 'arquiteto',
    description: 'System Architect Engineer — planeja e implementa soluções de software completas seguindo arquitetura agnóstica, DDD e ADRs.',
    category: 'architecture',
    path: '.gemini/config/skills/arquiteto',
    version: '1.0.0',
  },
  {
    id: 'ub-mode',
    name: 'ub-mode',
    description: 'Reduced principles: First Make it Work, Then Make it Right, Follow Practice.',
    category: 'engineering',
    path: '.gemini/config/skills/ub-mode',
    version: '1.0.0',
  },
  {
    id: 'clean-code',
    name: 'clean-code',
    description: 'Mandatory software engineering standards: English-first codebase, zero any, minimal comments, zero dead code.',
    category: 'engineering',
    path: '.gemini/config/skills/clean-code',
    version: '1.2.0',
  },
  {
    id: 'frontend-master',
    name: 'frontend-master',
    description: 'Unified Master Orchestrator for Frontend & UI/UX design intelligence.',
    category: 'ui',
    path: '.gemini/config/skills/frontend-master',
    version: '2.0.0',
  },
  {
    id: 'reverse-engineer-anything',
    name: 'reverse-engineer-anything',
    description: 'Reverse engineer native, managed, Electron, and browser targets with REA runtime evidence.',
    category: 'reverse-engineering',
    path: '.gemini/config/skills/reverse-engineer-anything',
    version: '1.5.0',
  },
  {
    id: 'automation',
    name: 'automation',
    description: 'Interactive guide to design and create scheduled background automations and cron jobs.',
    category: 'automation',
    path: 'builtin/skills/automation',
    version: '1.0.0',
  },
];

export const SkillsSector: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'catalog' | 'workshop'>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState<string>('arquiteto');
  const [testInput, setTestInput] = useState('');

  const filteredSkills = INSTALLED_SKILLS.filter(
    (s) =>
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const selectedSkill = INSTALLED_SKILLS.find((s) => s.id === selectedSkillId) ?? INSTALLED_SKILLS[0];

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Skills & Workshop</h1>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono border border-emerald-500/20">
              {INSTALLED_SKILLS.length} Habilidades Instaladas
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Catálogo de competências especializadas e estúdio de prototipagem de novas habilidades.
          </p>
        </div>

        <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/[0.06] text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTab === 'catalog'
                ? 'bg-white/[0.1] text-white font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Catálogo de Skills
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('workshop')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTab === 'workshop'
                ? 'bg-white/[0.1] text-white font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Skill Workshop
          </button>
        </div>
      </div>

      {activeTab === 'catalog' ? (
        <div className="space-y-4">
          {/* Search bar */}
          <div className="flex items-center gap-2 max-w-md px-3 py-2 rounded-xl bg-[#0c1017] border border-white/[0.06]">
            <IconSearchLens size={14} className="text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar skills por nome ou tags..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredSkills.map((skill) => (
              <div
                key={skill.id}
                onClick={() => setSelectedSkillId(skill.id)}
                className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                  selectedSkillId === skill.id
                    ? 'border-emerald-500/40 bg-emerald-950/15 shadow-lg'
                    : 'border-white/[0.06] bg-[#0c1017] hover:border-white/[0.14] hover:bg-[#10141d]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-mono font-bold text-emerald-400">
                      /{skill.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/[0.04] text-slate-400 font-mono">
                      v{skill.version}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                    {skill.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-white/[0.04] flex items-center justify-between text-[10px] text-slate-500 font-mono truncate">
                  <span className="truncate">{skill.path}</span>
                  <span className="text-emerald-400 shrink-0 ml-2">Pronta</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="p-5 rounded-2xl border border-white/[0.08] bg-[#0c1017] space-y-4">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
            <div>
              <h2 className="text-sm font-bold text-white">Workshop de Execução & Teste</h2>
              <span className="text-xs text-slate-400">Testando /{selectedSkill.name}</span>
            </div>
            <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
              Sandboxed Runner
            </span>
          </div>

          <div className="space-y-3">
            <textarea
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              placeholder={`Digite um prompt de teste para disparar a skill /${selectedSkill.name}...`}
              rows={4}
              className="w-full p-3 rounded-xl border border-white/[0.08] bg-black/40 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-emerald-500/50 resize-none font-mono"
            />

            <div className="flex justify-between items-center pt-2">
              <span className="text-[11px] text-slate-500 font-mono">
                Caminho: {selectedSkill.path}/SKILL.md
              </span>
              <button
                type="button"
                onClick={() => {
                  alert(`Executando skill /${selectedSkill.name} em modo de teste!`);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-all cursor-pointer shadow"
              >
                Disparar Teste de Skill
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
