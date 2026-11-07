import React from 'react';
import { IconSparkles, IconCheck, IconPuzzle, IconTool } from '@tabler/icons-react';

interface SovereignSkill {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly toolsCount: number;
  readonly isEnabled: boolean;
  readonly category: 'core' | 'engineering' | 'ui' | 'reverse_engineering';
}

export const SkillsSector: React.FC = () => {
  const skills: readonly SovereignSkill[] = [
    {
      id: 'skl_arquiteto',
      name: 'System Architect Engineer (/arquiteto)',
      description: 'Domain-Driven Design (DDD) layered architecture. Ports & Adapters, zero coupling, mandatory ADR and 20 challenge questions.',
      toolsCount: 6,
      isEnabled: true,
      category: 'engineering',
    },
    {
      id: 'skl_clean_code',
      name: 'Clean Code & Universal Standards (/clean-code)',
      description: '100% English-First codebase, strict static typing, minimal essential comments, zero dead code, and mandatory i18n localization.',
      toolsCount: 4,
      isEnabled: true,
      category: 'engineering',
    },
    {
      id: 'skl_ub_mode',
      name: 'Reduced Principles Engine (/ub-mode)',
      description: 'Three-stage disciplined cycle: 1. First Make it Work, 2. Then Make it Right, 3. Follow Practice.',
      toolsCount: 5,
      isEnabled: true,
      category: 'core',
    },
    {
      id: 'skl_frontend_master',
      name: 'Frontend Master & Design Intelligence (/frontend-master)',
      description: 'Unified orchestrator for distinctive, intentional UI design, design tokens, typography, and responsive micro-layouts.',
      toolsCount: 8,
      isEnabled: true,
      category: 'ui',
    },
    {
      id: 'skl_rea',
      name: 'Reverse Engineering Anything (/reverse-engineer-anything)',
      description: 'Disassembles and reconstructs native, managed, packaged, and JavaScript application evidence into sovereign architectures.',
      toolsCount: 12,
      isEnabled: true,
      category: 'reverse_engineering',
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/30">
          <IconSparkles size={20} />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-100">Skills Workshop</h1>
          <p className="text-xs text-slate-400">Installed sovereign engineering capabilities, plugins, and execution contracts</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {skills.map((skill) => (
          <div
            key={skill.id}
            className="p-5 rounded-2xl bg-[#0c1017] border border-white/6 hover:border-emerald-500/30 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                  <IconPuzzle size={18} className="text-emerald-400" />
                  <h3 className="text-sm font-bold text-slate-100">{skill.name}</h3>
                </div>
                <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  <IconCheck size={11} stroke={2.5} />
                  Active
                </span>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                {skill.description}
              </p>
            </div>

            <div className="pt-3 border-t border-white/4 flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1 font-mono text-[11px]">
                <IconTool size={13} className="text-slate-400" />
                {skill.toolsCount} exposed tools
              </span>
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                {skill.category.replace('_', ' ')}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
