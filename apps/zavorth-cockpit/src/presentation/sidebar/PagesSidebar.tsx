import React, { useState, useMemo } from 'react';
import {
  IconGrid4,
  IconKanban,
  IconTeam,
  IconSparkles,
  IconPlug,
  IconClock,
  IconTerminalPrompt,
  IconBookCodex,
  IconCpuChip,
  IconHistoryLogs,
  IconServerTopology,
  IconSettingsGear,
  IconChevronRight,
  IconPin,
  IconSidebarToggle,
} from '../components/CockpitIcons';

export type CockpitHubId =
  | 'chat'
  | 'dashboards'
  | 'workboard'
  | 'fleet'
  | 'skills'
  | 'plugins'
  | 'automation'
  | 'terminal'
  | 'codex'
  | 'fabric'
  | 'logs'
  | 'systems'
  | 'settings';

export interface PageItemDescriptor {
  readonly id: CockpitHubId;
  readonly label: string;
  readonly subtitle: string;
  readonly icon: React.FC<{ size?: number; className?: string; stroke?: number }>;
  readonly badge?: string;
  readonly defaultPinned?: boolean;
}

export const COCKPIT_PAGES_CATALOG: readonly PageItemDescriptor[] = [
  {
    id: 'dashboards',
    label: 'Dashboards',
    subtitle: 'Galeria de Sessões & Métricas',
    icon: IconGrid4,
    defaultPinned: true,
  },
  {
    id: 'workboard',
    label: 'Workboard',
    subtitle: 'Quadro Kanban de Missões',
    icon: IconKanban,
    defaultPinned: true,
  },
  {
    id: 'fleet',
    label: 'Frota de Agentes',
    subtitle: 'Roster & Personas Autônomas',
    icon: IconTeam,
    badge: '4 ativos',
    defaultPinned: true,
  },
  {
    id: 'skills',
    label: 'Skills & Workshop',
    subtitle: 'Estúdio de Criação de Habilidades',
    icon: IconSparkles,
  },
  {
    id: 'plugins',
    label: 'Plugins & Extensões',
    subtitle: 'Marketplace & Conectores MCP',
    icon: IconPlug,
  },
  {
    id: 'automation',
    label: 'Automações & Cron',
    subtitle: 'Tarefas em Segundo Plano',
    icon: IconClock,
  },
  {
    id: 'terminal',
    label: 'Terminal Operacional',
    subtitle: 'Console Interativo de Comandos',
    icon: IconTerminalPrompt,
  },
  {
    id: 'codex',
    label: 'ZavorthDex & Memória',
    subtitle: 'Âncoras Vetoriais & Documentos',
    icon: IconBookCodex,
  },
  {
    id: 'fabric',
    label: 'Model Fabric & Chaves',
    subtitle: 'Provedores de IA & Roteamento',
    icon: IconCpuChip,
    badge: 'Configurado',
  },
  {
    id: 'logs',
    label: 'Logs & Auditoria',
    subtitle: 'Feed de Eventos e Execuções',
    icon: IconHistoryLogs,
  },
  {
    id: 'systems',
    label: 'Sistemas & Nós',
    subtitle: 'Hardware, Latência & Gateway',
    icon: IconServerTopology,
  },
  {
    id: 'settings',
    label: 'Configurações',
    subtitle: 'Preferências do Cockpit & Perfil',
    icon: IconSettingsGear,
  },
];

export interface PagesSidebarProps {
  readonly activeHub: CockpitHubId;
  readonly onSelectHub: (hubId: CockpitHubId) => void;
  readonly isCollapsed?: boolean;
  readonly onToggleCollapse?: () => void;
}

export const PagesSidebar: React.FC<PagesSidebarProps> = ({
  activeHub,
  onSelectHub,
  isCollapsed = false,
  onToggleCollapse,
}) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [pinnedIds, setPinnedIds] = useState<string[]>(['dashboards', 'workboard', 'fleet']);

  const togglePin = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredPages = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return COCKPIT_PAGES_CATALOG;
    return COCKPIT_PAGES_CATALOG.filter(
      (page) =>
        page.label.toLowerCase().includes(q) || page.subtitle.toLowerCase().includes(q)
    );
  }, [filterQuery]);

  if (isCollapsed) return null;

  return (
    <aside className="w-[230px] h-full bg-[#0a0d14] border-r border-white/[0.06] flex flex-col select-none shrink-0 z-20">
      {/* Sidebar Header */}
      <div className="h-11 px-3.5 border-b border-white/[0.06] flex items-center justify-between text-slate-300">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
          Páginas & Hubs
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          title="Recolher barra lateral"
        >
          <IconSidebarToggle size={14} />
        </button>
      </div>

      {/* Search Input Filter */}
      <div className="px-3 pt-2.5 pb-1.5">
        <input
          type="text"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Filtrar destinos..."
          className="w-full px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-black/30 text-xs text-slate-200 placeholder:text-slate-500 outline-none focus:border-emerald-500/50 transition-colors"
        />
      </div>

      {/* Pages List */}
      <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5 custom-scrollbar">
        {filteredPages.map((page) => {
          const IconComp = page.icon;
          const isActive = activeHub === page.id;
          const isPinned = pinnedIds.includes(page.id);

          return (
            <div
              key={page.id}
              onClick={() => onSelectHub(page.id)}
              className={`group flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer ${
                isActive
                  ? 'bg-white/[0.1] text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div
                  className={`p-1.5 rounded-lg shrink-0 transition-colors ${
                    isActive
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-white/[0.04] text-slate-400 group-hover:text-slate-200'
                  }`}
                >
                  <IconComp size={15} stroke={1.7} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium truncate leading-tight block">
                      {page.label}
                    </span>
                    {page.badge && (
                      <span className="text-[10px] px-1 py-0.2 rounded bg-emerald-500/10 text-emerald-400 font-mono border border-emerald-500/20 shrink-0">
                        {page.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 truncate block leading-tight mt-0.5">
                    {page.subtitle}
                  </span>
                </div>
              </div>

              {/* Pin button */}
              <button
                type="button"
                onClick={(e) => togglePin(page.id, e)}
                className={`p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                  isPinned
                    ? 'opacity-100 text-emerald-400 hover:text-emerald-300'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
                title={isPinned ? 'Desafixar' : 'Fixar'}
              >
                <IconPin size={12} />
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
