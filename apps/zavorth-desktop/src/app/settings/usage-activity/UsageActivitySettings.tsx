import React, { useMemo, useState } from 'react';
import { useUsageActivityState, type HeatmapViewFilter } from './use-usage-activity-state';
import type { HeatmapDayCell, ToolUsageStat } from './types';

const MONTH_NAMES = ['out.', 'nov.', 'dez.', 'jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.'];
const DAY_LABELS = ['Seg', 'Qua', 'Sex'];
const DAY_NAMES_FULL = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];

const LEGEND_TIERS = [
  { level: 0, title: 'Sem atividade', desc: '0 tokens' },
  { level: 1, title: 'Atividade leve', desc: '1 a 5 mi tokens' },
  { level: 2, title: 'Atividade moderada', desc: '5 a 15 mi tokens' },
  { level: 3, title: 'Atividade alta', desc: '15 a 40 mi tokens' },
  { level: 4, title: 'Atividade intensa', desc: '> 40 mi tokens' },
];

function formatTokenNumber(num: number): string {
  if (num >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} bi`;
  }
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mi`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil`;
  }
  return num.toLocaleString('pt-BR');
}

function getToolBadgeGradient(name: string): string {
  if (name.includes('computer')) return 'linear-gradient(135deg, #38bdf8 0%, #818cf8 50%, #f472b6 100%)';
  if (name.includes('terminal')) return 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)';
  if (name.includes('git')) return 'linear-gradient(135deg, #ea580c 0%, #fb923c 100%)';
  if (name.includes('memory')) return 'linear-gradient(135deg, #db2777 0%, #f43f5e 100%)';
  if (name.includes('search')) return 'linear-gradient(135deg, #059669 0%, #06b6d4 100%)';
  return 'linear-gradient(135deg, #10b981 0%, #047857 100%)';
}

function renderToolIcon(name: string) {
  if (name.includes('computer')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <path d="M4 3l7.5 18 2.5-7.5L21.5 11z" />
      </svg>
    );
  }
  if (name.includes('terminal')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <polyline points="4 17 10 11 4 5" />
        <line x1="12" y1="19" x2="20" y2="19" />
      </svg>
    );
  }
  if (name.includes('git')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <line x1="6" y1="3" x2="6" y2="15" />
        <circle cx="18" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <path d="M18 9a9 9 0 0 1-9 9" />
      </svg>
    );
  }
  if (name.includes('memory')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <ellipse cx="12" cy="5" rx="9" ry="3" />
        <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
        <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
      </svg>
    );
  }
  if (name.includes('search')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  title: string;
  sub: string;
}

export function UsageActivitySettings() {
  const { data, filter, setFilter } = useUsageActivityState();
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    title: '',
    sub: '',
  });

  const showTooltip = (title: string, sub: string, e: React.MouseEvent) => {
    const offset = 14;
    let x = e.clientX + offset;
    let y = e.clientY + offset;
    if (x + 240 > window.innerWidth) {
      x = e.clientX - 240;
    }
    if (y + 60 > window.innerHeight) {
      y = e.clientY - 60;
    }
    setTooltip({ visible: true, x, y, title, sub });
  };

  const moveTooltip = (e: React.MouseEvent) => {
    const offset = 14;
    let x = e.clientX + offset;
    let y = e.clientY + offset;
    if (x + 240 > window.innerWidth) {
      x = e.clientX - 240;
    }
    if (y + 60 > window.innerHeight) {
      y = e.clientY - 60;
    }
    setTooltip((prev) => ({ ...prev, x, y }));
  };

  const hideTooltip = () => {
    setTooltip((prev) => ({ ...prev, visible: false }));
  };

  const { metrics, heatmap, insights, topTools } = data;

  const monthLabels = useMemo(() => {
    return MONTH_NAMES;
  }, []);

  const getCellLevelClass = (level: 0 | 1 | 2 | 3 | 4) => {
    switch (level) {
      case 1:
        return 'bg-[#064e3b]';
      case 2:
        return 'bg-[#047857]';
      case 3:
        return 'bg-[#10b981]';
      case 4:
        return 'bg-[#34d399]';
      default:
        return 'bg-[#1a1c22]';
    }
  };

  return (
    <div className="w-full max-w-[980px] mx-auto px-6 py-6 text-[13px] text-[#ededed] select-none">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 mb-6 border-b border-white/5">
        <div>
          <h2 className="text-[16px] font-semibold text-white tracking-tight">Uso e Atividade</h2>
          <p className="text-[12px] text-[#9a9ca3] mt-0.5">
            Histórico de consumo de tokens, conversas e ferramentas mais utilizadas
          </p>
        </div>
      </div>

      {/* 5 Metrics Cards */}
      <div className="grid grid-cols-5 gap-2.5 mb-5">
        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {formatTokenNumber(metrics.totalTokens)}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">Total de tokens</div>
        </div>

        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {formatTokenNumber(metrics.peakDailyTokens)}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">Pico de tokens</div>
        </div>

        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {metrics.longestSessionDuration || '0s'}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">Chat mais longo</div>
        </div>

        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {metrics.currentStreakDays} {metrics.currentStreakDays === 1 ? 'dia' : 'dias'}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">Sequência atual</div>
        </div>

        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {metrics.maxStreakDays} {metrics.maxStreakDays === 1 ? 'dia' : 'dias'}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">Maior sequência</div>
        </div>
      </div>

      {/* Heatmap Card */}
      <div className="bg-[#141519] border border-white/5 rounded-lg p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div className="text-[13.5px] font-semibold text-white">Atividade de tokens</div>
          <div className="flex gap-3 text-[11.5px] text-[#9a9ca3]">
            <button
              type="button"
              className={`transition-colors cursor-pointer ${filter === 'daily' ? 'text-white font-medium' : 'hover:text-[#ededed]'}`}
              onClick={() => setFilter('daily')}
            >
              Diário
            </button>
            <button
              type="button"
              className={`transition-colors cursor-pointer ${filter === 'weekly' ? 'text-white font-medium' : 'hover:text-[#ededed]'}`}
              onClick={() => setFilter('weekly')}
            >
              Semanal
            </button>
            <button
              type="button"
              className={`transition-colors cursor-pointer ${filter === 'cumulative' ? 'text-white font-medium' : 'hover:text-[#ededed]'}`}
              onClick={() => setFilter('cumulative')}
            >
              Acumulado
            </button>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          {/* Months Header */}
          <div className="grid grid-cols-12 text-[10.5px] text-[#9a9ca3] mb-2 pl-7">
            {monthLabels.map((m, idx) => (
              <div key={idx}>{m}</div>
            ))}
          </div>

          <div className="flex gap-2">
            {/* Day Names (Seg, Qua, Sex) */}
            <div className="flex flex-col justify-between text-[10px] text-[#5e6068] h-[98px] py-0.5 w-5 shrink-0">
              {DAY_LABELS.map((d, idx) => (
                <div key={idx}>{d}</div>
              ))}
            </div>

            {/* Matrix */}
            <div
              className="grid gap-[3.5px] flex-1"
              style={{
                gridTemplateRows: 'repeat(7, 11px)',
                gridAutoFlow: 'column',
                gridAutoColumns: '11px',
              }}
            >
              {heatmap.weeks.map((week, wIdx) => {
                const monthIdx = Math.min(11, Math.floor(wIdx / 4.42));
                const month = monthLabels[monthIdx] || '';
                return week.days.map((cell: HeatmapDayCell, dIdx: number) => {
                  const dayName = DAY_NAMES_FULL[dIdx] || 'Dia';
                  const title =
                    cell.tokens > 0
                      ? `${formatTokenNumber(cell.tokens)} tokens`
                      : 'Sem atividade';
                  const sub = `• ${dayName}, ${month} (Semana ${wIdx + 1})`;

                  return (
                    <div
                      key={`${wIdx}-${dIdx}`}
                      className={`w-[11px] h-[11px] rounded-[2px] cursor-pointer transition-all duration-150 ease-out hover:scale-140 hover:outline-1 hover:outline-[#10b981] hover:shadow-[0_0_8px_rgba(16,185,129,0.4)] hover:z-20 ${getCellLevelClass(cell.level)}`}
                      onMouseEnter={(e) => showTooltip(title, sub, e)}
                      onMouseMove={moveTooltip}
                      onMouseLeave={hideTooltip}
                    />
                  );
                });
              })}
            </div>
          </div>
        </div>

        {/* Scale Legend (Bottom Right) */}
        <div className="flex items-center justify-end gap-1.5 text-[10.5px] text-[#9a9ca3] mt-3.5">
          <div className="flex gap-1">
            {LEGEND_TIERS.map((tier) => (
              <div
                key={tier.level}
                className={`w-[11px] h-[11px] rounded-[2px] cursor-pointer transition-all duration-150 ease-out hover:scale-135 hover:outline-1 hover:outline-[#10b981] hover:shadow-[0_0_6px_rgba(16,185,129,0.5)] ${getCellLevelClass(tier.level as 0 | 1 | 2 | 3 | 4)}`}
                onMouseEnter={(e) => showTooltip(tier.title, `• ${tier.desc}`, e)}
                onMouseMove={moveTooltip}
                onMouseLeave={hideTooltip}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Two Columns: Activity Insights & Top Tools */}
      <div className="grid grid-cols-2 gap-6">
        {/* Left Column: Insights */}
        <div className="flex flex-col">
          <div className="text-[13px] font-semibold text-white mb-3">Insights de atividade</div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5">
            <span className="text-[#9a9ca3]">Modo rápido</span>
            <span className="text-[#ededed] font-normal">{insights.fastModeSummary}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5">
            <span className="text-[#9a9ca3]">Raciocínio mais usado</span>
            <span className="text-[#ededed] font-normal">{insights.mostUsedReasoning}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5">
            <span className="text-[#9a9ca3]">Habilidades exploradas</span>
            <span className="text-[#ededed] font-normal">{insights.skillsExplored}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5">
            <span className="text-[#9a9ca3]">Total de habilidades usadas</span>
            <span className="text-[#ededed] font-normal">{insights.totalSkillsUsed}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px]">
            <span className="text-[#9a9ca3]">Total de chats</span>
            <span className="text-[#ededed] font-normal">{insights.totalChats}</span>
          </div>
        </div>

        {/* Right Column: Top Tools */}
        <div className="flex flex-col">
          <div className="text-[13px] font-semibold text-white mb-3">Ferramentas mais usadas</div>

          {topTools.tools.length === 0 ? (
            <div className="text-[12px] text-[#5e6068] py-2">Nenhuma execução registrada ainda.</div>
          ) : (
            topTools.tools.map((tool: ToolUsageStat, idx: number) => (
              <div
                key={idx}
                className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5 last:border-b-0"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-4 h-4 rounded-[3.5px] inline-flex items-center justify-center shrink-0 shadow-sm"
                    style={{ background: getToolBadgeGradient(tool.name) }}
                  >
                    {renderToolIcon(tool.name)}
                  </span>
                  <span className="text-[#ededed] text-[12.5px] font-normal tracking-tight">
                    {tool.name}
                  </span>
                </div>
                <span className="text-[#9a9ca3] text-[12.5px] font-normal">
                  {tool.count} {tool.count === 1 ? 'execução' : 'execuções'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Interactive Floating Tooltip */}
      {tooltip.visible && (
        <div
          className="fixed pointer-events-none z-[10000] px-2.5 py-1.5 rounded-md text-[11.5px] text-white bg-[#141519] border border-[#10b981]/45 shadow-[0_8px_24px_rgba(0,0,0,0.7)] backdrop-blur-md whitespace-nowrap leading-tight"
          style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
        >
          <strong className="text-[#10b981] font-semibold">{tooltip.title}</strong>
          <span className="text-[#94a3b8] text-[10.5px] ml-1.5">{tooltip.sub}</span>
        </div>
      )}
    </div>
  );
}
