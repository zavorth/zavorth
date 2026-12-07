import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconBolt,
  IconCalendarStats,
  IconCoin,
  IconCpu,
  IconDatabase,
  IconDeviceDesktop,
  IconDownload,
  IconFile,
  IconGitBranch,
  IconRefresh,
  IconRobot,
  IconSearch,
  IconSparkles,
  IconTerminal,
  IconTool,
  IconTrendingDown,
  IconTrendingUp,
} from '@tabler/icons-react';
import { useLocale, useTranslator } from '@zavorth/ui';
import { MachineTelemetrySection } from './MachineTelemetrySection';
import {
  $usageCostsDashboard,
  formatCompactNumber,
  formatUsd,
  loadUsageAndCostsDashboard,
  transformHeatmapForView,
  type HeatmapDayCell,
  type HeatmapLevel,
  type HeatmapViewFilter,
  type ToolUsageStat,
} from '@/core/usage/UsageAnalyticsBus';

export interface UsageAndCostsViewProps {
  readonly onNavigateBack?: () => void;
  readonly embedded?: boolean;
  readonly className?: string;
}

interface TooltipState {
  readonly visible: boolean;
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly sub: string;
}

function hashToolName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash << 5) - hash + name.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function getToolBadgeClass(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('mcp')) return 'zv-tool-badge-5';
  if (lower.includes('computer') || lower.includes('screen')) return 'zv-tool-badge-2';
  if (lower.includes('terminal') || lower.includes('shell') || lower.includes('exec')) return 'zv-tool-badge-1';
  if (lower.includes('git') || lower.includes('diff')) return 'zv-tool-badge-3';
  if (lower.includes('memory') || lower.includes('starmap') || lower.includes('ledger')) return 'zv-tool-badge-4';
  if (lower.includes('search') || lower.includes('web') || lower.includes('browser')) return 'zv-tool-badge-6';
  if (lower.includes('file') || lower.includes('read') || lower.includes('write')) return 'zv-tool-badge-0';
  return `zv-tool-badge-${hashToolName(name) % 8}`;
}

function renderToolIcon(name: string): React.ReactNode {
  const lower = name.toLowerCase();
  if (lower.includes('mcp')) return <IconTool size={10} />;
  if (lower.includes('computer') || lower.includes('screen')) return <IconDeviceDesktop size={10} />;
  if (lower.includes('terminal') || lower.includes('shell') || lower.includes('exec')) return <IconTerminal size={10} />;
  if (lower.includes('git') || lower.includes('diff')) return <IconGitBranch size={10} />;
  if (lower.includes('memory') || lower.includes('starmap') || lower.includes('db')) return <IconDatabase size={10} />;
  if (lower.includes('search') || lower.includes('web') || lower.includes('browser')) return <IconSearch size={10} />;
  if (lower.includes('file') || lower.includes('read') || lower.includes('write')) return <IconFile size={10} />;
  return <IconBolt size={10} />;
}

function getLevelClass(level: HeatmapLevel): string {
  return `zv-heatmap-l${level}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function buildUsageReportCsv(state: ReturnType<typeof $usageCostsDashboard.get>): string {
  const header = ['section', 'name', 'calls_or_turns', 'input_tokens', 'output_tokens', 'total_tokens', 'estimated_cost_usd'];
  const rows: string[][] = [];
  for (const model of state.billing?.byModel ?? []) {
    rows.push([
      'model',
      model.modelKey,
      String(model.calls),
      String(model.inputTokens),
      String(model.outputTokens),
      String(model.inputTokens + model.outputTokens),
      model.estimatedCostUsd.toFixed(6),
    ]);
  }
  for (const actor of state.actors) {
    rows.push([
      'agent',
      actor.actor ?? 'unassigned',
      String(actor.turns),
      '',
      '',
      String(actor.totalTokens),
      actor.costUsd.toFixed(6),
    ]);
  }
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export const UsageAndCostsView: React.FC<UsageAndCostsViewProps> = ({
  onNavigateBack,
  embedded = false,
  className = '',
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const dashboard = useStore($usageCostsDashboard);
  const [filter, setFilter] = useState<HeatmapViewFilter>('daily');
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    title: '',
    sub: '',
  });

  useEffect(() => {
    void loadUsageAndCostsDashboard();
  }, []);

  const showTooltip = (title: string, sub: string, event: React.MouseEvent): void => {
    const offset = 14;
    let x = event.clientX + offset;
    let y = event.clientY + offset;
    if (typeof window !== 'undefined') {
      if (x + 240 > window.innerWidth) x = event.clientX - 240;
      if (y + 60 > window.innerHeight) y = event.clientY - 60;
    }
    setTooltip({ visible: true, x, y, title, sub });
  };

  const moveTooltip = (event: React.MouseEvent): void => {
    const offset = 14;
    let x = event.clientX + offset;
    let y = event.clientY + offset;
    if (typeof window !== 'undefined') {
      if (x + 240 > window.innerWidth) x = event.clientX - 240;
      if (y + 60 > window.innerHeight) y = event.clientY - 60;
    }
    setTooltip((prev) => ({ ...prev, x, y }));
  };

  const hideTooltip = (): void => {
    setTooltip((prev) => ({ ...prev, visible: false }));
  };

  const { metrics, heatmap, insights, topTools } = dashboard.activity;
  const displayedHeatmap = useMemo(
    () => transformHeatmapForView(heatmap, filter),
    [heatmap, filter],
  );

  const monthLabels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { month: 'short' });
    const now = new Date();
    const months: string[] = [];
    for (let i = 11; i >= 0; i -= 1) {
      months.push(formatter.format(new Date(now.getFullYear(), now.getMonth() - i, 1)));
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
      { level: 0 as HeatmapLevel, title: t('blocoC.usage.legendTier0Title'), desc: t('blocoC.usage.legendTier0Desc') },
      { level: 1 as HeatmapLevel, title: t('blocoC.usage.legendTier1Title'), desc: t('blocoC.usage.legendTier1Desc') },
      { level: 2 as HeatmapLevel, title: t('blocoC.usage.legendTier2Title'), desc: t('blocoC.usage.legendTier2Desc') },
      { level: 3 as HeatmapLevel, title: t('blocoC.usage.legendTier3Title'), desc: t('blocoC.usage.legendTier3Desc') },
      { level: 4 as HeatmapLevel, title: t('blocoC.usage.legendTier4Title'), desc: t('blocoC.usage.legendTier4Desc') },
    ],
    [t],
  );

  const billing = dashboard.billing;
  const maxModelCost = useMemo(
    () => Math.max(0.0001, ...(billing?.byModel.map((m) => m.estimatedCostUsd) ?? [0])),
    [billing],
  );
  const maxActorTokens = useMemo(
    () => Math.max(1, ...dashboard.actors.map((a) => a.totalTokens)),
    [dashboard.actors],
  );

  const windowStats = useMemo(() => {
    const weeks = heatmap.weeks;
    const sumWeek = (weekIdx: number): number => {
      const target = weeks[weekIdx];
      if (!target) return 0;
      return target.days.reduce((acc, day) => acc + day.tokens, 0);
    };
    const last7dTokens = weeks.length > 0 ? sumWeek(weeks.length - 1) : 0;
    const prev7dTokens = weeks.length > 1 ? sumWeek(weeks.length - 2) : 0;
    const delta7dPct =
      prev7dTokens > 0 ? Math.round(((last7dTokens - prev7dTokens) / prev7dTokens) * 100) : null;

    const recentWeeks = weeks.slice(-4);
    let last30dTokens = 0;
    let activeDays30d = 0;
    for (const wk of recentWeeks) {
      for (const day of wk.days) {
        last30dTokens += day.tokens;
        if (day.tokens > 0) activeDays30d += 1;
      }
    }

    const totalBeforeSavings = billing
      ? billing.estimatedCostUsd + billing.estimatedSavingsUsd
      : 0;
    const cacheEfficiencyPct =
      billing && totalBeforeSavings > 0
        ? Math.round((billing.estimatedSavingsUsd / totalBeforeSavings) * 100)
        : null;

    return {
      last7dTokens,
      prev7dTokens,
      delta7dPct,
      last30dTokens,
      activeDays30d,
      cacheEfficiencyPct,
    };
  }, [heatmap.weeks, billing]);

  return (
    <div
      data-testid="usage-costs-view"
      className={`flex-1 flex flex-col min-h-0 overflow-y-auto bg-zv-canvas text-zv-primary select-none ${className}`}
    >
      <div className={`w-full max-w-[960px] mx-auto ${embedded ? 'px-1 py-1' : 'px-6 py-6'} text-[13px]`}>
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-zv-line/60">
          <div className="flex items-center gap-2.5 min-w-0">
            {onNavigateBack ? (
              <button
                type="button"
                onClick={onNavigateBack}
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
                title={t('action.back')}
                aria-label={t('action.back')}
              >
                <IconArrowLeft size={16} />
              </button>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-zv-primary tracking-tight truncate">
                {t('blocoC.usage.title')}
              </h2>
              <p className="text-[12px] text-zv-muted mt-0.5 truncate">
                {t('blocoC.usage.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="usage-export-csv-btn"
              onClick={() => {
                const csv = buildUsageReportCsv(dashboard);
                triggerFileDownload(`zavorth-usage-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
              }}
              className="h-8 px-3 rounded-full bg-zv-surface hover:bg-zv-hover border border-zv-line/60 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <IconDownload size={13} />
              <span>{t('blocoC.usage.exportCsv')}</span>
            </button>
            <button
              type="button"
              data-testid="usage-export-json-btn"
              onClick={() => {
                const payload = JSON.stringify(
                  {
                    exportedAt: new Date().toISOString(),
                    metrics: dashboard.activity.metrics,
                    billing: dashboard.billing,
                    actors: dashboard.actors,
                    topTools: dashboard.activity.topTools,
                  },
                  null,
                  2,
                );
                triggerFileDownload(`zavorth-usage-${new Date().toISOString().slice(0, 10)}.json`, payload, 'application/json;charset=utf-8');
              }}
              className="h-8 px-3 rounded-full bg-zv-surface hover:bg-zv-hover border border-zv-line/60 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <IconDownload size={13} />
              <span>{t('blocoC.usage.exportJson')}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadUsageAndCostsDashboard()}
              disabled={dashboard.loading}
              data-testid="usage-refresh-btn"
              className="h-8 px-3 rounded-full bg-zv-raised/70 hover:bg-zv-hover border border-zv-line/60 text-[12px] font-medium text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <IconRefresh size={13} className={dashboard.loading ? 'animate-spin' : ''} />
              <span>{t('blocoC.usage.refresh')}</span>
            </button>
          </div>
        </div>

        {/* Discreet Gateway Offline Notice */}
        {dashboard.error ? (
          <div
            data-testid="usage-offline-banner"
            className="mb-4 text-[11.5px] text-zv-muted"
          >
            {t('blocoC.usage.offlineNotice')}
          </div>
        ) : null}

        {/* Wave F: Real Machine & Host Telemetry */}
        <MachineTelemetrySection />

        {/* 5 Activity KPIs (skeleton while loading first fetch) */}
        {dashboard.loading && metrics.totalTokens === 0 && !dashboard.error ? (
          <div
            className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-5"
            data-testid="usage-kpi-skeleton"
          >
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5 flex flex-col items-center gap-2 motion-safe:animate-pulse"
              >
                <div className="h-5 w-14 rounded-md bg-zv-hover/70" />
                <div className="h-3 w-20 rounded bg-zv-hover/50" />
              </div>
            ))}
          </div>
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-5" data-testid="usage-kpi-grid">
          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5 text-center">
            <div className="text-[18px] font-semibold text-zv-primary tracking-tight mb-0.5 tabular-nums">
              {formatCompactNumber(metrics.totalTokens, locale)}
            </div>
            <div className="text-[11px] text-zv-muted">{t('blocoC.usage.metricTotalTokens')}</div>
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5 text-center">
            <div className="text-[18px] font-semibold text-zv-primary tracking-tight mb-0.5 tabular-nums">
              {formatCompactNumber(metrics.peakDailyTokens, locale)}
            </div>
            <div className="text-[11px] text-zv-muted">{t('blocoC.usage.metricPeakDaily')}</div>
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5 text-center">
            <div className="text-[18px] font-semibold text-zv-primary tracking-tight mb-0.5 tabular-nums">
              {metrics.longestSessionDuration || '0s'}
            </div>
            <div className="text-[11px] text-zv-muted">{t('blocoC.usage.metricLongestSession')}</div>
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5 text-center">
            <div className="text-[18px] font-semibold text-zv-primary tracking-tight mb-0.5 tabular-nums">
              {metrics.currentStreakDays}{' '}
              {metrics.currentStreakDays === 1 ? t('blocoC.usage.daySingular') : t('blocoC.usage.dayPlural')}
            </div>
            <div className="text-[11px] text-zv-muted">{t('blocoC.usage.metricCurrentStreak')}</div>
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5 text-center">
            <div className="text-[18px] font-semibold text-zv-primary tracking-tight mb-0.5 tabular-nums">
              {metrics.maxStreakDays}{' '}
              {metrics.maxStreakDays === 1 ? t('blocoC.usage.daySingular') : t('blocoC.usage.dayPlural')}
            </div>
            <div className="text-[11px] text-zv-muted">{t('blocoC.usage.metricMaxStreak')}</div>
          </div>
        </div>
        )}

        {/* Faithful GitHub-Style 53x7 Animated Activity Heatmap Card */}
        <div className="bg-zv-raised/40 border border-zv-line/50 rounded-2xl p-5 mb-5" data-testid="usage-heatmap-card">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="text-[13px] font-semibold text-zv-primary">
              {t('blocoC.usage.heatmapTitle')}
            </div>
            <div className="inline-flex items-center gap-0.5 rounded-full bg-zv-sunken/70 p-0.5 border border-zv-line/50 text-[11px] text-zv-muted">
              {(
                [
                  ['daily', 'blocoC.usage.filterDaily'],
                  ['weekly', 'blocoC.usage.filterWeekly'],
                  ['cumulative', 'blocoC.usage.filterCumulative'],
                ] as const
              ).map(([mode, labelKey]) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`heatmap-filter-${mode}`}
                  className={`px-2.5 py-0.5 rounded-full transition-colors cursor-pointer ${
                    filter === mode
                      ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                      : 'hover:text-zv-secondary'
                  }`}
                  onClick={() => setFilter(mode)}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="grid grid-cols-12 text-[10.5px] text-zv-muted mb-2 pl-7 min-w-[740px]">
              {monthLabels.map((month, idx) => (
                <div key={`${month}-${idx}`}>{month}</div>
              ))}
            </div>

            <div className="flex gap-2 min-w-[740px] items-stretch">
              <div className="flex flex-col justify-between text-[10px] text-zv-muted py-0.5 w-6 shrink-0">
                {dayLabels.map((day, idx) => (
                  <div key={`${day}-${idx}`}>{day}</div>
                ))}
              </div>

              <div className="zv-heatmap-matrix flex-1" data-testid="usage-heatmap-matrix">
                {displayedHeatmap.weeks.map((week, wIdx) => {
                  const monthIdx = Math.min(11, Math.floor(wIdx / 4.42));
                  const month = monthLabels[monthIdx] || '';
                  return week.days.map((cell: HeatmapDayCell, dIdx: number) => {
                    const dayName = dayNamesFull[dIdx] || '';
                    const title =
                      cell.tokens > 0
                        ? t('blocoC.usage.tokensTooltip', { count: formatCompactNumber(cell.tokens, locale) })
                        : t('blocoC.usage.noActivity');
                    const sub = `• ${dayName}, ${month} (${t('blocoC.usage.weekTooltip', { week: wIdx + 1 })})`;

                    return (
                      <div
                        key={`${wIdx}-${dIdx}`}
                        data-level={cell.level}
                        className={`zv-heatmap-cell ${getLevelClass(cell.level)}`}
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

          {/* Bottom-right Scale Legend */}
          <div className="flex items-center justify-end gap-1.5 text-[10.5px] text-zv-muted mt-3.5">
            <div className="flex gap-1">
              {legendTiers.map((tier) => (
                <div
                  key={tier.level}
                  className={`zv-heatmap-legend-cell ${getLevelClass(tier.level)}`}
                  onMouseEnter={(e) => showTooltip(tier.title, `• ${tier.desc}`, e)}
                  onMouseMove={moveTooltip}
                  onMouseLeave={hideTooltip}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Unified Cost & Spend Overview Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5" data-testid="usage-cost-kpis">
          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-zv-muted mb-1">
              <IconCoin size={13} />
              <span>{t('blocoC.usage.costEstimated')}</span>
            </div>
            <div
              className={`tracking-tight tabular-nums ${
                billing ? 'text-[17px] font-semibold text-zv-primary' : 'text-[13px] font-medium text-zv-muted'
              }`}
            >
              {billing ? formatUsd(billing.estimatedCostUsd, locale) : t('statusbar.state.unavailable')}
            </div>
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-zv-muted mb-1">
              <IconBolt size={13} />
              <span>{t('blocoC.usage.costSavings')}</span>
            </div>
            <div
              className={`tracking-tight tabular-nums ${
                billing ? 'text-[17px] font-semibold text-zv-success' : 'text-[13px] font-medium text-zv-muted'
              }`}
            >
              {billing ? formatUsd(billing.estimatedSavingsUsd, locale) : t('statusbar.state.unavailable')}
            </div>
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-zv-muted mb-1">
              <IconCpu size={13} />
              <span>{t('blocoC.usage.costCalls')}</span>
            </div>
            <div
              className={`tracking-tight tabular-nums ${
                billing ? 'text-[17px] font-semibold text-zv-primary' : 'text-[13px] font-medium text-zv-muted'
              }`}
            >
              {billing ? formatCompactNumber(billing.calls, locale) : t('statusbar.state.unavailable')}
            </div>
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-zv-muted mb-1">
              <IconRobot size={13} />
              <span>{t('blocoC.usage.costSessions')}</span>
            </div>
            <div
              className={`tracking-tight tabular-nums ${
                billing ? 'text-[17px] font-semibold text-zv-primary' : 'text-[13px] font-medium text-zv-muted'
              }`}
            >
              {billing ? billing.sessionsScanned : t('statusbar.state.unavailable')}
            </div>
          </div>
        </div>

        {/* 7d / 30d Window Comparison & Cache Efficiency Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5" data-testid="usage-window-comparison">
          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-zv-muted mb-1">
                {windowStats.delta7dPct !== null && windowStats.delta7dPct < 0 ? (
                  <IconTrendingDown size={13} className="text-zv-success" />
                ) : (
                  <IconTrendingUp size={13} />
                )}
                <span>{t('blocoC.usage.windowLast7d')}</span>
              </div>
              <div className="text-[16px] font-semibold text-zv-primary tracking-tight tabular-nums">
                {formatCompactNumber(windowStats.last7dTokens, locale)}
              </div>
              <div className="text-[10.5px] text-zv-muted mt-0.5 tabular-nums">
                {t('blocoC.usage.windowPrev7d', {
                  tokens: formatCompactNumber(windowStats.prev7dTokens, locale),
                })}
              </div>
            </div>
            {windowStats.delta7dPct !== null && (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                  windowStats.delta7dPct > 0
                    ? 'bg-amber-500/15 text-amber-400'
                    : 'bg-zv-success-soft text-zv-success'
                }`}
              >
                {windowStats.delta7dPct > 0 ? `+${windowStats.delta7dPct}%` : `${windowStats.delta7dPct}%`}
              </span>
            )}
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-zv-muted mb-1">
              <IconCalendarStats size={13} />
              <span>{t('blocoC.usage.windowLast30d')}</span>
            </div>
            <div className="text-[16px] font-semibold text-zv-primary tracking-tight tabular-nums">
              {formatCompactNumber(windowStats.last30dTokens, locale)}
            </div>
            <div className="text-[10.5px] text-zv-muted mt-0.5 tabular-nums">
              {t('blocoC.usage.windowActiveDays', { count: windowStats.activeDays30d })}
            </div>
          </div>

          <div className="bg-zv-raised/45 border border-zv-line/50 rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-zv-muted mb-1">
              <IconSparkles size={13} />
              <span>{t('blocoC.usage.cacheEfficiencyTitle')}</span>
            </div>
            <div className="text-[16px] font-semibold text-zv-primary tracking-tight tabular-nums">
              {windowStats.cacheEfficiencyPct !== null
                ? `${windowStats.cacheEfficiencyPct}%`
                : t('statusbar.state.unavailable')}
            </div>
            <div className="text-[10.5px] text-zv-muted mt-0.5 truncate">
              {billing
                ? t('blocoC.usage.cacheEfficiencySub', {
                    saved: formatUsd(billing.estimatedSavingsUsd, locale),
                  })
                : t('blocoC.usage.cacheEfficiencyEmpty')}
            </div>
          </div>
        </div>

        {/* Spend Breakdown: By Model & By Agent */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
          <div className="bg-zv-raised/40 border border-zv-line/50 rounded-2xl p-4">
            <div className="text-[13px] font-semibold text-zv-primary mb-3">
              {t('blocoC.usage.byModelTitle')}
            </div>
            {!billing || billing.byModel.length === 0 ? (
              <div className="text-[12px] text-zv-muted py-2">{t('blocoC.usage.byModelEmpty')}</div>
            ) : (
              <div className="flex flex-col gap-3">
                {billing.byModel.map((entry) => {
                  const pct = Math.max(4, Math.min(100, Math.round((entry.estimatedCostUsd / maxModelCost) * 100)));
                  return (
                    <div key={entry.modelKey} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-medium text-zv-primary truncate">{entry.modelKey}</span>
                        <span className="text-zv-secondary shrink-0 font-mono text-[11.5px]">
                          {formatUsd(entry.estimatedCostUsd, locale)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zv-sunken overflow-hidden">
                        <div className="h-full rounded-full zv-cost-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-[10.5px] text-zv-muted">
                        <span>{t('blocoC.usage.callsLabel', { count: entry.calls })}</span>
                        <span>
                          {formatCompactNumber(entry.inputTokens + entry.outputTokens, locale)} tok
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-zv-raised border border-zv-line rounded-lg p-4">
            <div className="text-[13px] font-semibold text-zv-primary mb-3">
              {t('blocoC.usage.byAgentTitle')}
            </div>
            {dashboard.actors.length === 0 ? (
              <div className="text-[12px] text-zv-muted py-2">{t('blocoC.usage.byAgentEmpty')}</div>
            ) : (
              <div className="flex flex-col gap-3">
                {dashboard.actors.map((entry, idx) => {
                  const label = entry.actor || t('blocoC.usage.unassignedAgent');
                  const pct = Math.max(4, Math.min(100, Math.round((entry.totalTokens / maxActorTokens) * 100)));
                  return (
                    <div key={`${label}-${entry.mode ?? 'default'}-${idx}`} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-medium text-zv-primary truncate">
                          {label}{entry.mode ? ` · ${entry.mode}` : ''}
                        </span>
                        <span className="text-zv-secondary shrink-0 font-mono text-[11.5px]">
                          {formatUsd(entry.costUsd, locale)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zv-sunken overflow-hidden">
                        <div className="h-full rounded-full zv-cost-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-[10.5px] text-zv-muted">
                        <span>{t('blocoC.usage.turnsLabel', { count: entry.turns })}</span>
                        <span>{formatCompactNumber(entry.totalTokens, locale)} tok</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Two Columns: Faithful Legacy Activity Insights & Top Tools */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex flex-col">
            <div className="text-[13px] font-semibold text-zv-primary mb-3">
              {t('blocoC.usage.insightsTitle')}
            </div>

            <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-zv-line">
              <span className="text-zv-muted">{t('blocoC.usage.insightsFastMode')}</span>
              <span className="text-zv-primary">
                {insights.fastModeUsed ? insights.fastModeSummary : t('blocoC.usage.insightsFastModeUnused')}
              </span>
            </div>

            <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-zv-line">
              <span className="text-zv-muted">{t('blocoC.usage.insightsReasoning')}</span>
              <span className="text-zv-primary">
                {insights.mostUsedReasoning || t('blocoC.usage.insightsNone')}
              </span>
            </div>

            <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-zv-line">
              <span className="text-zv-muted">{t('blocoC.usage.insightsSkillsExplored')}</span>
              <span className="text-zv-primary">{insights.skillsExplored}</span>
            </div>

            <div className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-zv-line">
              <span className="text-zv-muted">{t('blocoC.usage.insightsTotalSkills')}</span>
              <span className="text-zv-primary">{insights.totalSkillsUsed}</span>
            </div>

            <div className="flex items-center justify-between py-1.5 text-[12.5px]">
              <span className="text-zv-muted">{t('blocoC.usage.insightsTotalChats')}</span>
              <span className="text-zv-primary">{insights.totalChats}</span>
            </div>
          </div>

          <div className="flex flex-col">
            <div className="text-[13px] font-semibold text-zv-primary mb-3">
              {t('blocoC.usage.toolsTitle')}
            </div>

            {topTools.length === 0 ? (
              <div className="text-[12px] text-zv-muted py-2">{t('blocoC.usage.toolsEmpty')}</div>
            ) : (
              topTools.map((tool: ToolUsageStat, idx: number) => (
                <div
                  key={`${tool.name}-${idx}`}
                  className="flex items-center justify-between py-1.5 text-[12.5px] border-b border-zv-line last:border-b-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`zv-tool-badge ${getToolBadgeClass(tool.name)}`}>
                      {renderToolIcon(tool.name)}
                    </span>
                    <span className="text-zv-primary text-[12.5px] tracking-tight truncate">
                      {tool.name}
                    </span>
                  </div>
                  <span className="text-zv-muted text-[12.5px] shrink-0">
                    {tool.count}{' '}
                    {tool.count === 1 ? t('blocoC.usage.execSingular') : t('blocoC.usage.execPlural')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Floating Cursor-Following Tooltip */}
      {tooltip.visible ? (
        <div
          className="zv-heatmap-tooltip"
          style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
        >
          <strong className="zv-heatmap-tooltip-title">{tooltip.title}</strong>
          <span className="text-zv-muted text-[10.5px] ml-1.5">{tooltip.sub}</span>
        </div>
      ) : null}
    </div>
  );
};
