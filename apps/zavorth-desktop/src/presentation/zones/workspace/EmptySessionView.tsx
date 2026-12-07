import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useLocale, useTranslator } from '@zavorth/ui';
import { IconCheck, IconFolder, IconFolderPlus } from '@tabler/icons-react';
import {
  activeWorkspaceStore,
  projectsStore,
  promptOpenProjectFolder,
  sessionsStore,
  updateActiveWorkspace,
} from '../../../core/session/SessionBus';
import {
  $usageCostsDashboard,
  formatCompactNumber,
  loadUsageAndCostsDashboard,
  transformHeatmapForView,
  type HeatmapDayCell,
  type HeatmapLevel,
  type HeatmapViewFilter,
} from '../../../core/usage/UsageAnalyticsBus';
import { $userProfile } from '../../../core/profile/UserProfileStore';
import { openSurface } from '../../../core/shell/SurfaceBus';

export interface EmptySessionViewProps {
  readonly onSelectSuggestion?: (prompt: string) => void;
}

type HomeCardTab = 'overview' | 'models';

const LOTR_TOKENS = 580_000;

function cellToneClass(level: HeatmapLevel): string {
  switch (level) {
    case 4:
      return 'bg-zv-accent-solid';
    case 3:
      return 'bg-zv-accent-solid/75';
    case 2:
      return 'bg-zv-accent-solid/45';
    case 1:
      return 'bg-zv-accent-solid/22';
    case 0:
    default:
      return 'bg-zv-sunken/90';
  }
}

export const EmptySessionView: React.FC<EmptySessionViewProps> = ({
  onSelectSuggestion,
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));
  const activeWorkspace = useStore(activeWorkspaceStore);
  const projects = useStore(projectsStore);
  const sessions = useStore(sessionsStore);
  const dashboard = useStore($usageCostsDashboard);
  const profile = useStore($userProfile);

  const [tab, setTab] = useState<HomeCardTab>('overview');
  const [viewFilter, setViewFilter] = useState<HeatmapViewFilter>('daily');
  const [hoveredCell, setHoveredCell] = useState<{
    readonly cell: HeatmapDayCell;
    readonly x: number;
    readonly y: number;
  } | null>(null);

  useEffect(() => {
    void loadUsageAndCostsDashboard();
  }, []);

  const transformedHeatmap = useMemo(
    () => transformHeatmapForView(dashboard.activity.heatmap, viewFilter),
    [dashboard.activity.heatmap, viewFilter],
  );

  const visibleWeeks = useMemo(
    () => transformedHeatmap.weeks.slice(-28),
    [transformedHeatmap.weeks],
  );

  const activeDaysCount = useMemo(() => {
    let count = 0;
    for (const week of visibleWeeks) {
      for (const day of week.days) {
        if (day.tokens > 0) count += 1;
      }
    }
    return count;
  }, [visibleWeeks]);

  const metrics = dashboard.activity.metrics;
  const billing = dashboard.billing;
  const totalSessions = Math.max(
    sessions.length,
    dashboard.activity.insights.totalChats,
    billing?.sessionsScanned ?? 0,
  );
  const totalCalls = billing?.calls ?? 0;
  const favoriteModel = useMemo(() => {
    const sorted = [...(billing?.byModel ?? [])].sort((a, b) => b.calls - a.calls);
    const raw = sorted[0]?.modelKey;
    if (!raw) return 'Auto';
    return raw.split('/').pop() ?? raw;
  }, [billing?.byModel]);

  const lotrMultiple =
    metrics.totalTokens > 0 ? Math.max(1, Math.round(metrics.totalTokens / LOTR_TOKENS)) : 0;

  const firstName = profile.displayName.trim().split(/\s+/)[0] ?? '';
  const hasCustomName =
    firstName.length > 0 && profile.displayName.trim() !== 'Zavorth Operator';
  const greeting = hasCustomName
    ? t('chat.empty.greetingNamed', { name: firstName })
    : t('chat.empty.greeting');

  const subtlePrompts = [
    t('chat.empty.suggestion.audit'),
    t('chat.empty.suggestion.architecture'),
    t('chat.empty.suggestion.tests'),
  ];

  return (
    <div
      data-testid="empty-session-home"
      className="flex-1 flex flex-col items-center justify-center px-5 py-6 select-none min-h-full overflow-y-auto"
    >
      <div className="flex w-full max-w-[490px] flex-col gap-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="m-0 text-[19px] font-semibold tracking-tight text-zv-primary">
            {greeting}
          </h1>
          <button
            type="button"
            onClick={() => openSurface('profile')}
            className="text-[11px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
          >
            {t('chat.empty.fullProfile')}
          </button>
        </div>

        <section
          data-testid="home-activity-card"
          className="rounded-xl border border-zv-line/75 bg-zv-surface/80 p-3 shadow-zv-sm"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  tab === 'overview'
                    ? 'bg-zv-canvas text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('island.view.overview')}
              </button>
              <button
                type="button"
                onClick={() => setTab('models')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  tab === 'models'
                    ? 'bg-zv-canvas text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('chat.empty.modelsTab')}
              </button>
            </div>

            <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
              {(
                [
                  { id: 'daily', label: t('blocoC.usage.filterDaily') },
                  { id: 'weekly', label: t('blocoC.usage.filterWeekly') },
                  { id: 'cumulative', label: t('blocoC.usage.filterCumulative') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setViewFilter(opt.id)}
                  className={`rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    viewFilter === opt.id
                      ? 'bg-zv-canvas text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'overview' ? (
            <>
              <div className="mb-3 grid grid-cols-4 divide-x divide-y divide-zv-line/45 overflow-hidden rounded-lg border border-zv-line/55 bg-zv-canvas/55">
                {[
                  { label: t('chat.empty.metric.sessions'), value: formatCompactNumber(totalSessions) },
                  { label: t('chat.empty.metric.messages'), value: formatCompactNumber(totalCalls) },
                  { label: t('blocoC.usage.metricTotalTokens'), value: formatCompactNumber(metrics.totalTokens) },
                  { label: t('chat.empty.metric.activeDays'), value: String(activeDaysCount) },
                  { label: t('blocoC.usage.metricCurrentStreak'), value: `${metrics.currentStreakDays}d` },
                  { label: t('blocoC.usage.metricMaxStreak'), value: `${metrics.maxStreakDays}d` },
                  { label: t('chat.empty.metric.longest'), value: metrics.longestSessionDuration || '—' },
                  { label: t('chat.empty.metric.topModel'), value: favoriteModel },
                ].map((kpi) => (
                  <div key={kpi.label} className="px-2.5 py-1.5">
                    <div className="truncate text-[9.5px] text-zv-muted">{kpi.label}</div>
                    <div className="mt-0.5 truncate text-[12.5px] font-semibold tracking-tight text-zv-primary tabular-nums">
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="grid w-full gap-[2.5px]"
                style={{ gridTemplateColumns: `repeat(${Math.max(1, visibleWeeks.length)}, minmax(0, 1fr))` }}
              >
                {visibleWeeks.map((week) => (
                  <div key={week.weekIndex} className="flex flex-col gap-[2.5px]">
                    {week.days.map((cell, dayIdx) => (
                      <div
                        key={cell.date || `${week.weekIndex}-${dayIdx}`}
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHoveredCell({ cell, x: rect.left, y: rect.top });
                        }}
                        onMouseLeave={() => setHoveredCell(null)}
                        className={`aspect-square w-full rounded-[2px] transition-transform hover:scale-125 ${cellToneClass(
                          cell.level,
                        )}`}
                      />
                    ))}
                  </div>
                ))}
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[10.5px] text-zv-muted">
                <span>
                  {lotrMultiple > 0
                    ? t('chat.empty.lotrMultiple', { count: lotrMultiple })
                    : t('chat.empty.liveActivityHint')}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px]">
                  <span>{t('chat.empty.scaleLess')}</span>
                  {([0, 1, 2, 3, 4] as const).map((lvl) => (
                    <span key={lvl} className={`h-2.5 w-2.5 rounded-[2px] ${cellToneClass(lvl)}`} />
                  ))}
                  <span>{t('chat.empty.scaleMore')}</span>
                </span>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-1.5 py-1">
              {(billing?.byModel ?? []).length > 0 ? (
                billing!.byModel.slice(0, 6).map((m) => (
                  <div
                    key={m.modelKey}
                    className="flex items-center justify-between rounded-xl border border-zv-line/60 bg-zv-canvas/65 px-3 py-2 text-[12px]"
                  >
                    <span className="truncate font-mono text-zv-primary">{m.modelKey}</span>
                    <span className="shrink-0 font-mono text-[11px] text-zv-muted tabular-nums">
                      {formatCompactNumber(m.inputTokens + m.outputTokens)} {t('common.tokens')} ({t('blocoC.usage.callsLabel', { count: m.calls })})
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-6 text-center text-[12px] text-zv-muted">
                  {t('chat.empty.noModelsYet')}
                </div>
              )}
            </div>
          )}
        </section>

        {projects.length > 0 ? (
          <div data-testid="home-workspace-picker" className="flex flex-wrap items-center gap-1.5">
            {projects.slice(0, 4).map((project) => {
              const isSelected = project.id === activeWorkspace?.id;
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => void updateActiveWorkspace(project)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-zv-line-accent bg-zv-hover text-zv-primary font-medium'
                      : 'border-zv-line/70 bg-zv-surface/50 text-zv-secondary hover:bg-zv-hover/60 hover:text-zv-primary'
                  }`}
                >
                  <IconFolder size={12.5} stroke={1.6} className="text-zv-muted shrink-0" />
                  <span className="max-w-[140px] truncate">{project.name}</span>
                  {isSelected ? <IconCheck size={12} stroke={2} className="text-zv-accent shrink-0" /> : null}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => void promptOpenProjectFolder(t('sidebar.openProjectFolder'))}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-zv-line px-2.5 py-1 text-[11px] text-zv-muted hover:border-zv-line-strong hover:text-zv-primary transition-colors cursor-pointer"
            >
              <IconFolderPlus size={12} stroke={1.6} />
              <span>{t('composer.openAnotherFolder')}</span>
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {subtlePrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectSuggestion?.(prompt)}
              className="rounded-xl border border-zv-line/65 bg-zv-surface/50 px-2.5 py-2 text-left text-[11px] leading-snug text-zv-secondary hover:border-zv-line-strong hover:bg-zv-hover/70 hover:text-zv-primary transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {hoveredCell ? (
        <div
          className="pointer-events-none fixed z-50 rounded-lg border border-zv-line bg-zv-overlay px-2.5 py-1.5 text-[11px] shadow-zv-lg"
          style={{ left: Math.max(12, hoveredCell.x - 40), top: Math.max(12, hoveredCell.y - 46) }}
        >
          <div className="font-medium text-zv-primary">{hoveredCell.cell.date}</div>
          <div className="text-zv-muted tabular-nums">
            {formatCompactNumber(hoveredCell.cell.tokens)} {t('common.tokens')}
          </div>
        </div>
      ) : null}
    </div>
  );
};
