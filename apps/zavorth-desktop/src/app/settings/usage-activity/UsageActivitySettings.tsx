import React, { useMemo, useState } from 'react';
import { useI18n } from '@/i18n';
import { useUsageActivityState } from './use-usage-activity-state';
import { LifecycleActivitySection } from './lifecycle-activity-section';
import type { HeatmapDayCell, ToolUsageStat } from './types';

const AGNOSTIC_TOOL_GRADIENTS = [
  'linear-gradient(135deg, #10b981 0%, #047857 100%)',
  'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
  'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)',
  'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
  'linear-gradient(135deg, #db2777 0%, #f43f5e 100%)',
  'linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)',
  'linear-gradient(135deg, #14b8a6 0%, #06b6d4 100%)',
  'linear-gradient(135deg, #eab308 0%, #ca8a04 100%)',
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function formatTokenNumber(num: number, locale: string): string {
  if (num <= 0) return '0';
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(num);
}

function getToolBadgeGradient(name: string): string {
  const lower = name.toLowerCase();
  if (lower.startsWith('mcp__') || lower.includes('mcp')) {
    return 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 50%, #ec4899 100%)';
  }
  if (lower.includes('computer') || lower.includes('mouse') || lower.includes('screen')) {
    return 'linear-gradient(135deg, #38bdf8 0%, #818cf8 50%, #f472b6 100%)';
  }
  if (
    lower.includes('terminal') ||
    lower.includes('bash') ||
    lower.includes('shell') ||
    lower.includes('command') ||
    lower.includes('exec') ||
    lower.includes('run')
  ) {
    return 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)';
  }
  if (lower.includes('git') || lower.includes('diff') || lower.includes('commit')) {
    return 'linear-gradient(135deg, #ea580c 0%, #fb923c 100%)';
  }
  if (lower.includes('memory') || lower.includes('starmap') || lower.includes('ledger')) {
    return 'linear-gradient(135deg, #db2777 0%, #f43f5e 100%)';
  }
  if (lower.includes('search') || lower.includes('web') || lower.includes('browser') || lower.includes('fetch')) {
    return 'linear-gradient(135deg, #059669 0%, #06b6d4 100%)';
  }
  if (lower.includes('file') || lower.includes('read') || lower.includes('write') || lower.includes('edit')) {
    return 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)';
  }
  const idx = hashString(name) % AGNOSTIC_TOOL_GRADIENTS.length;
  return AGNOSTIC_TOOL_GRADIENTS[idx];
}

function renderToolIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.startsWith('mcp__') || lower.includes('mcp')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <path d="M19.439 7.85c0-1.571-1.28-2.85-2.85-2.85a2.85 2.85 0 0 0-2.85 2.85V10H9V7.85A2.85 2.85 0 0 0 6.15 5C4.58 5 3.3 6.279 3.3 7.85c0 1.341.93 2.469 2.19 2.77V15H3.35A2.85 2.85 0 0 0 .5 17.85C.5 19.42 1.78 20.7 3.35 20.7a2.85 2.85 0 0 0 2.85-2.85V16h4.7v2.15a2.85 2.85 0 0 0 2.85 2.85c1.57 0 2.85-1.28 2.85-2.85 0-1.341-.93-2.469-2.19-2.77V11h2.14a2.85 2.85 0 0 0 2.85-2.85z" />
      </svg>
    );
  }
  if (lower.includes('computer') || lower.includes('mouse') || lower.includes('screen')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <path d="M4 3l7.5 18 2.5-7.5L21.5 11z" />
      </svg>
    );
  }
  if (
    lower.includes('terminal') ||
    lower.includes('bash') ||
    lower.includes('shell') ||
    lower.includes('command') ||
    lower.includes('exec') ||
    lower.includes('run')
  ) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <polyline points="4 17 10 11 4 5" />
        <line x1="12" y1="19" x2="20" y2="19" />
      </svg>
    );
  }
  if (lower.includes('git') || lower.includes('diff') || lower.includes('commit')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <line x1="6" y1="3" x2="6" y2="15" />
        <circle cx="18" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <path d="M18 9a9 9 0 0 1-9 9" />
      </svg>
    );
  }
  if (lower.includes('memory') || lower.includes('starmap') || lower.includes('ledger') || lower.includes('db')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <ellipse cx="12" cy="5" rx="9" ry="3" />
        <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
        <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
      </svg>
    );
  }
  if (lower.includes('search') || lower.includes('web') || lower.includes('browser') || lower.includes('fetch')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    );
  }
  if (lower.includes('file') || lower.includes('read') || lower.includes('write') || lower.includes('edit')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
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
  const { locale, t } = useI18n();
  const copy = t.settings.usageActivity;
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
    const formatter = new Intl.DateTimeFormat(locale, { month: 'short' });
    const now = new Date();
    const months: string[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(formatter.format(d));
    }
    return months;
  }, [locale]);

  const dayLabels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    return [
      formatter.format(new Date(2026, 0, 5)),
      formatter.format(new Date(2026, 0, 7)),
      formatter.format(new Date(2026, 0, 9)),
    ];
  }, [locale]);

  const dayNamesFull = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { weekday: 'long' });
    return [0, 1, 2, 3, 4, 5, 6].map((i) => formatter.format(new Date(2026, 0, 5 + i)));
  }, [locale]);

  const legendTiers = useMemo(
    () => [
      { level: 0, title: copy.heatmap.legend.tier0Title, desc: copy.heatmap.legend.tier0Desc },
      { level: 1, title: copy.heatmap.legend.tier1Title, desc: copy.heatmap.legend.tier1Desc },
      { level: 2, title: copy.heatmap.legend.tier2Title, desc: copy.heatmap.legend.tier2Desc },
      { level: 3, title: copy.heatmap.legend.tier3Title, desc: copy.heatmap.legend.tier3Desc },
      { level: 4, title: copy.heatmap.legend.tier4Title, desc: copy.heatmap.legend.tier4Desc },
    ],
    [copy]
  );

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
          <h2 className="text-[16px] font-semibold text-white tracking-tight">{copy.title}</h2>
          <p className="text-[12px] text-[#9a9ca3] mt-0.5">{copy.subtitle}</p>
        </div>
      </div>

      {/* 5 Metrics Cards */}
      <div className="grid grid-cols-5 gap-2.5 mb-5">
        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {formatTokenNumber(metrics.totalTokens, locale)}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">{copy.metrics.totalTokens}</div>
        </div>

        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {formatTokenNumber(metrics.peakDailyTokens, locale)}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">{copy.metrics.peakDailyTokens}</div>
        </div>

        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {metrics.longestSessionDuration || '0s'}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">{copy.metrics.longestSession}</div>
        </div>

        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {metrics.currentStreakDays}{' '}
            {metrics.currentStreakDays === 1 ? copy.metrics.daySingular : copy.metrics.dayPlural}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">{copy.metrics.currentStreak}</div>
        </div>

        <div className="bg-[#141519] border border-white/5 rounded-lg p-3.5 text-center">
          <div className="text-[19px] font-semibold text-white tracking-tight mb-1">
            {metrics.maxStreakDays}{' '}
            {metrics.maxStreakDays === 1 ? copy.metrics.daySingular : copy.metrics.dayPlural}
          </div>
          <div className="text-[11px] text-[#9a9ca3]">{copy.metrics.maxStreak}</div>
        </div>
      </div>

      {/* Heatmap Card */}
      <div className="bg-[#141519] border border-white/5 rounded-lg p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div className="text-[13.5px] font-semibold text-white">{copy.heatmap.title}</div>
          <div className="flex gap-3 text-[11.5px] text-[#9a9ca3]">
            <button
              type="button"
              className={`transition-colors cursor-pointer ${
                filter === 'daily' ? 'text-white font-medium' : 'hover:text-[#ededed]'
              }`}
              onClick={() => setFilter('daily')}
            >
              {copy.heatmap.filters.daily}
            </button>
            <button
              type="button"
              className={`transition-colors cursor-pointer ${
                filter === 'weekly' ? 'text-white font-medium' : 'hover:text-[#ededed]'
              }`}
              onClick={() => setFilter('weekly')}
            >
              {copy.heatmap.filters.weekly}
            </button>
            <button
              type="button"
              className={`transition-colors cursor-pointer ${
                filter === 'cumulative' ? 'text-white font-medium' : 'hover:text-[#ededed]'
              }`}
              onClick={() => setFilter('cumulative')}
            >
              {copy.heatmap.filters.cumulative}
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
            {/* Day Names (3 Rows) */}
            <div className="flex flex-col justify-between text-[10px] text-[#5e6068] h-[98px] py-0.5 w-5 shrink-0">
              {dayLabels.map((d, idx) => (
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
                  const dayName = dayNamesFull[dIdx] || '';
                  const title =
                    cell.tokens > 0
                      ? copy.heatmap.tokensTooltip(formatTokenNumber(cell.tokens, locale))
                      : copy.heatmap.noActivity;
                  const sub = `• ${dayName}, ${month} (${copy.heatmap.weekTooltip(wIdx + 1)})`;

                  return (
                    <div
                      key={`${wIdx}-${dIdx}`}
                      className={`w-[11px] h-[11px] rounded-[2px] cursor-pointer transition-all duration-150 ease-out hover:scale-140 hover:outline-1 hover:outline-[#10b981] hover:shadow-[0_0_8px_rgba(16,185,129,0.4)] hover:z-20 ${getCellLevelClass(
                        cell.level
                      )}`}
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
            {legendTiers.map((tier) => (
              <div
                key={tier.level}
                className={`w-[11px] h-[11px] rounded-[2px] cursor-pointer transition-all duration-150 ease-out hover:scale-135 hover:outline-1 hover:outline-[#10b981] hover:shadow-[0_0_6px_rgba(16,185,129,0.5)] ${getCellLevelClass(
                  tier.level as 0 | 1 | 2 | 3 | 4
                )}`}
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
          <div className="text-[13px] font-semibold text-white mb-3">{copy.insights.title}</div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5">
            <span className="text-[#9a9ca3]">{copy.insights.fastMode}</span>
            <span className="text-[#ededed] font-normal">
              {insights.fastModeUsed ? insights.fastModeSummary : copy.insights.fastModeNotUsed}
            </span>
          </div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5">
            <span className="text-[#9a9ca3]">{copy.insights.mostUsedReasoning}</span>
            <span className="text-[#ededed] font-normal">
              {insights.mostUsedReasoning || copy.insights.none}
            </span>
          </div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5">
            <span className="text-[#9a9ca3]">{copy.insights.skillsExplored}</span>
            <span className="text-[#ededed] font-normal">{insights.skillsExplored}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-white/5">
            <span className="text-[#9a9ca3]">{copy.insights.totalSkillsUsed}</span>
            <span className="text-[#ededed] font-normal">{insights.totalSkillsUsed}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 text-[12.5px]">
            <span className="text-[#9a9ca3]">{copy.insights.totalChats}</span>
            <span className="text-[#ededed] font-normal">{insights.totalChats}</span>
          </div>
        </div>

        {/* Right Column: Top Tools */}
        <div className="flex flex-col">
          <div className="text-[13px] font-semibold text-white mb-3">{copy.tools.title}</div>

          {topTools.tools.length === 0 ? (
            <div className="text-[12px] text-[#5e6068] py-2">{copy.tools.empty}</div>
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
                  {tool.count}{' '}
                  {tool.count === 1 ? copy.tools.executionSingular : copy.tools.executionPlural}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <LifecycleActivitySection />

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
