import React, { useState } from 'react';
import { SectorId } from './SectorDock';
import { ZavorthMascot, MascotMood } from '../mascot/ZavorthMascot';
import {
  IconDashboard,
  IconTerminal2,
  IconLayoutBoard,
  IconShieldCheck,
  IconBooks,
  IconCpu,
  IconServer2,
  IconChevronRight,
  IconActivity,
  IconUser,
  IconPlus,
} from '@tabler/icons-react';
import {
  SessionTelemetryHovercard,
  SessionTelemetryHovercardData,
} from './SessionTelemetryHovercard';

export interface AppSidebarProps {
  readonly activeSector: SectorId;
  readonly onSelectSector: (sector: SectorId) => void;
  readonly pendingApprovalsCount?: number;
  readonly mascotMood?: MascotMood;
  readonly latencyMs?: number;
  readonly isCollapsed?: boolean;
  readonly onToggleCollapse?: () => void;
  readonly onNewSession?: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  activeSector,
  onSelectSector,
  pendingApprovalsCount = 0,
  mascotMood = 'idle',
  latencyMs = 18,
  isCollapsed = false,
  onToggleCollapse,
  onNewSession,
}) => {
  const [hoveredSession, setHoveredSession] = useState<{
    data: SessionTelemetryHovercardData;
    position: { x: number; y: number };
  } | null>(null);

  const navGroups: Array<{
    group: string;
    items: Array<{
      id: SectorId;
      label: string;
      icon: React.ReactNode;
      badge?: number;
      shortcut?: string;
    }>;
  }> = [
    {
      group: 'FLEET CONTROL',
      items: [
        {
          id: 'dashboards',
          label: 'Dashboards',
          icon: <IconDashboard size={17} />,
          shortcut: 'D',
        },
        {
          id: 'inbox',
          label: 'Live Console',
          icon: <IconTerminal2 size={17} />,
          shortcut: 'C',
        },
        {
          id: 'workboard',
          label: 'Prism Canvas',
          icon: <IconLayoutBoard size={17} />,
          shortcut: 'W',
        },
      ],
    },
    {
      group: 'SAFETY & TRUST',
      items: [
        {
          id: 'governance',
          label: 'Trust Loop',
          icon: <IconShieldCheck size={17} />,
          badge: pendingApprovalsCount,
          shortcut: 'G',
        },
      ],
    },
    {
      group: 'KNOWLEDGE & FABRIC',
      items: [
        {
          id: 'codex',
          label: 'Codex Vault',
          icon: <IconBooks size={17} />,
          shortcut: 'K',
        },
        {
          id: 'fabric',
          label: 'Model Fabric',
          icon: <IconCpu size={17} />,
          shortcut: 'F',
        },
      ],
    },
    {
      group: 'NODE RUNTIME',
      items: [
        {
          id: 'operations',
          label: 'Telemetry & Logs',
          icon: <IconServer2 size={17} />,
          shortcut: 'T',
        },
      ],
    },
  ];

  const sidebarSessions: SessionTelemetryHovercardData[] = [
    {
      id: 'sess_governed_audit',
      name: 'Workspace Security Audit & AST Diff Hunks',
      status: 'live',
      latencyMs: 18,
      tokensPrompt: 14200,
      tokensCompletion: 4200,
      heapMb: 48,
      securityScore: 100,
      lastThought: 'Zero policy violations detected across 429 files.',
      activeTool: 'verify_dna_integrity',
    },
    {
      id: 'sess_refactor_ddd',
      name: 'Autonomous Cockpit DDD Layering Overhaul',
      status: 'idle',
      latencyMs: 24,
      tokensPrompt: 25100,
      tokensCompletion: 7000,
      heapMb: 52,
      securityScore: 100,
      lastThought: 'Clean architecture ports and adapters verified.',
      activeTool: 'build_bundle',
    },
    {
      id: 'sess_codex_sync',
      name: 'Codex Knowledge Anchors & Epistemic Scopes',
      status: 'governed',
      latencyMs: 14,
      tokensPrompt: 8100,
      tokensCompletion: 1700,
      heapMb: 44,
      securityScore: 100,
      lastThought: '14 memory anchors indexed and persisted to store.',
      activeTool: 'sync_anchors',
    },
  ];

  return (
    <aside
      className={`h-screen border-r border-white/[0.08] bg-[#07090e] flex flex-col shrink-0 select-none transition-all duration-200 z-20 relative ${
        isCollapsed ? 'w-16' : 'w-64'
      }`}
      aria-label="Application Primary Sidebar"
    >
      {/* Brand & Workspace Header */}
      <div className="h-14 px-3.5 border-b border-white/[0.07] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => onSelectSector('dashboards')}
          className="flex items-center gap-2.5 text-left cursor-pointer group min-w-0"
        >
          <div className="shrink-0">
            <ZavorthMascot mood={mascotMood} size={30} />
          </div>
          {!isCollapsed && (
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm tracking-tight text-white group-hover:text-emerald-300 transition-colors">
                  ZAVORTH
                </span>
                <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 font-bold uppercase">
                  Cockpit
                </span>
              </div>
              <span className="text-[10px] text-slate-400 truncate">Autonomous Fleet OS</span>
            </div>
          )}
        </button>

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1 rounded-md text-slate-500 hover:text-slate-300 hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <IconChevronRight
              size={14}
              className={`transform transition-transform ${isCollapsed ? '' : 'rotate-180'}`}
            />
          </button>
        )}
      </div>

      {/* Active Workspace Pill & New Mission CTA */}
      {!isCollapsed && (
        <div className="p-3 border-b border-white/[0.06] space-y-2">
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
              <span className="text-[11px] font-mono font-medium text-slate-300 truncate">
                DEV WORKSPACE
              </span>
            </div>
            <span className="text-[9px] uppercase tracking-wider text-slate-500 font-mono">LOCAL</span>
          </div>

          <button
            type="button"
            onClick={onNewSession}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition-all cursor-pointer shadow-xs active:scale-98"
          >
            <IconPlus size={14} />
            <span>New Mission</span>
          </button>
        </div>
      )}

      {/* Grouped Navigation Links */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {navGroups.map((group) => (
          <div key={group.group} className="space-y-1">
            {!isCollapsed && (
              <div className="px-2 text-[10px] font-bold tracking-wider text-slate-400 uppercase font-mono">
                {group.group}
              </div>
            )}

            {group.items.map((item) => {
              const isActive = activeSector === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSector(item.id)}
                  title={item.label}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? 'bg-emerald-500/15 text-emerald-300 font-semibold border border-emerald-500/30 shadow-xs'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={isActive ? 'text-emerald-400' : 'text-slate-400'}>{item.icon}</span>
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </div>

                  {!isCollapsed && (
                    <div className="flex items-center gap-1.5">
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-amber-500 text-black shadow-xs">
                          {item.badge}
                        </span>
                      )}
                      {item.shortcut && (
                        <kbd className="hidden lg:inline-block px-1 py-0.2 text-[9px] font-mono text-slate-500 bg-white/[0.04] border border-white/[0.06] rounded">
                          {item.shortcut}
                        </kbd>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        ))}

        {/* Live Active Sessions with Telemetry Hovercard Triggers */}
        {!isCollapsed && (
          <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
            <div className="px-2 text-[10px] font-bold tracking-wider text-slate-400 uppercase font-mono flex items-center justify-between">
              <span>ACTIVE RUNS</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>

            <div className="space-y-1">
              {sidebarSessions.map((sess) => (
                <button
                  key={sess.id}
                  type="button"
                  onClick={() => onSelectSector('inbox')}
                  onMouseEnter={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHoveredSession({
                      data: sess,
                      position: { x: rect.right + 12, y: rect.top - 20 },
                    });
                  }}
                  onMouseLeave={() => setHoveredSession(null)}
                  className="w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-white/[0.03] text-left text-[11px] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 truncate">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        sess.status === 'live'
                          ? 'bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.8)]'
                          : sess.status === 'governed'
                          ? 'bg-blue-400'
                          : 'bg-slate-600'
                      }`}
                    />
                    <span className="font-mono truncate">{sess.id}</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono shrink-0">
                    {sess.status === 'live' ? 'live' : 'ready'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Hovercard Portal Display */}
      {hoveredSession && (
        <SessionTelemetryHovercard
          data={hoveredSession.data}
          position={hoveredSession.position}
          isOpen={true}
          onOpenConsole={(id) => {
            setHoveredSession(null);
            onSelectSector('inbox');
          }}
        />
      )}

      {/* Persistent Footer with Gateway Vitals & Profile */}
      <div className="p-3 border-t border-white/[0.07] bg-black/20 space-y-2">
        {!isCollapsed ? (
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="text-[11px] font-mono text-slate-300">Gateway {latencyMs}ms</span>
            </div>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono border border-emerald-500/20">
              Safe
            </span>
          </div>
        ) : (
          <div className="flex justify-center">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
          </div>
        )}

        {!isCollapsed && (
          <div className="flex items-center justify-between pt-1 text-slate-400 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-5 h-5 rounded-full bg-white/[0.08] flex items-center justify-center text-slate-300 shrink-0">
                <IconUser size={12} />
              </div>
              <span className="text-[11px] text-slate-300 truncate">Operator / Personal</span>
            </div>
            <IconActivity size={14} className="text-emerald-400 shrink-0" />
          </div>
        )}
      </div>
    </aside>
  );
};
