import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useLocale, useTranslator } from '@zavorth/ui';
import { IconCheck, IconFolder, IconFolderPlus, IconSparkles } from '@tabler/icons-react';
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
  type HeatmapDayCell,
  type HeatmapLevel,
} from '../../../core/usage/UsageAnalyticsBus';
import { $userProfile } from '../../../core/profile/UserProfileStore';
import { openSurface } from '../../../core/shell/SurfaceBus';

export interface EmptySessionViewProps {
  readonly onSelectSuggestion?: (prompt: string) => void;
}

type HomeCardTab = 'overview' | 'models';
type HomeRangeFilter = 'all' | '30d' | '7d';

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
      return 'bg-zv-sunken/85 border border-zv-line/40';
  }
}

export const EmptySessionView: React.FC<EmptySessionViewProps> = ({
  onSelectSuggestion,
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const isPt = locale.toLowerCase().startsWith('pt');
  const activeWorkspace = useStore(activeWorkspaceStore);
  const projects = useStore(projectsStore);
  const sessions = useStore(sessionsStore);
  const dashboard = useStore($usageCostsDashboard);
  const profile = useStore($userProfile);

  const [tab, setTab] = useState<HomeCardTab>('overview');
  const [range, setRange] = useState<HomeRangeFilter>('all');
  const [hoveredCell, setHoveredCell] = useState<{
    readonly cell: HeatmapDayCell;
    readonly x: number;
    readonly y: number;
  } | null>(null);

  useEffect(() => {
    void loadUsageAndCostsDashboard();
  }, []);

  const visibleWeeks = useMemo(() => {
    const weeks = dashboard.activity.heatmap.weeks;
    if (range === '7d') return weeks.slice(-2);
    if (range === '30d') return weeks.slice(-6);
    return weeks.slice(-20);
  }, [dashboard.activity.heatmap.weeks, range]);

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
    if (!raw) return isPt ? 'Automático' : 'Auto';
    return raw.split('/').pop() ?? raw;
  }, [billing?.byModel, isPt]);

  const lotrMultiple = metrics.totalTokens > 0 ? Math.max(1, Math.round(metrics.totalTokens / LOTR_TOKENS)) : 0;

  const firstName = profile.displayName.trim().split(/\s+/)[0] ?? '';
  const hasCustomName =
    firstName.length > 0 && profile.displayName.trim() !== 'Zavorth Operator';
  const greeting = hasCustomName
    ? isPt
      ? `O que vamos construir, ${firstName}?`
      : `What's up next, ${firstName}?`
    : isPt
      ? 'O que vamos construir agora?'
      : "What's up next?";

  const subtlePrompts = [
    t('chat.empty.suggestion.audit'),
    t('chat.empty.suggestion.architecture'),
    t('chat.empty.suggestion.tests'),
  ];

  return (
    <div
      data-testid="empty-session-home"
      className="flex-1 flex flex-col items-center justify-center px-6 py-8 select-none min-h-full overflow-y-auto"
    >
      <div className="flex w-full max-w-[600px] flex-col gap-5">
        {/* Clean Greeting (zero redundant Z logo) */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="m-0 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-zv-primary">
            <IconSparkles size={19} stroke={1.8} className="text-zv-accent shrink-0" aria-hidden="true" />
            <span>{greeting}</span>
          </h1>
          <button
            type="button"
            onClick={() => openSurface('profile')}
            className="text-[11.5px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
          >
            {isPt ? 'Ver perfil completo →' : 'Full profile →'}
          </button>
        </div>

        {/* Live Claude-Desktop-Style Activity & Usage Card (100% wired to UsageAnalyticsBus) */}
        <section
          data-testid="home-activity-card"
          className="rounded-2xl border border-zv-line/80 bg-zv-surface/80 p-4 shadow-zv-sm"
        >
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg bg-zv-sunken/70 p-0.5 text-[11.5px]">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  tab === 'overview'
                    ? 'bg-zv-canvas text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {isPt ? 'Visão geral' : 'Overview'}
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
                {isPt ? 'Modelos' : 'Models'}
              </button>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg bg-zv-sunken/70 p-0.5 text-[11px]">
              {(
                [
                  { id: 'all', label: isPt ? 'Tudo' : 'All' },
                  { id: '30d', label: '30d' },
                  { id: '7d', label: '7d' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    range === opt.id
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
              <div className="mb-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: isPt ? 'Sessões' : 'Sessions', value: formatCompactNumber(totalSessions, isPt ? 'pt-BR' : 'en-US') },
                  { label: isPt ? 'Chamadas' : 'Messages', value: formatCompactNumber(totalCalls, isPt ? 'pt-BR' : 'en-US') },
                  { label: isPt ? 'Total de tokens' : 'Total tokens', value: formatCompactNumber(metrics.totalTokens, isPt ? 'pt-BR' : 'en-US') },
                  { label: isPt ? 'Dias ativos' : 'Active days', value: String(activeDaysCount) },
                  { label: isPt ? 'Sequência atual' : 'Current streak', value: `${metrics.currentStreakDays}d` },
                  { label: isPt ? 'Maior sequência' : 'Longest streak', value: `${metrics.maxStreakDays}d` },
                  { label: isPt ? 'Tarefa mais longa' : 'Longest task', value: metrics.longestSessionDuration || '—' },
                  { label: isPt ? 'Modelo favorito' : 'Favorite model', value: favoriteModel },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-zv-line/60 bg-zv-canvas/65 px-2.5 py-2"
                  >
                    <div className="truncate text-[10.5px] text-zv-muted">{kpi.label}</div>
                    <div className="mt-0.5 truncate text-[13.5px] font-semibold tracking-tight text-zv-primary tabular-nums">
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* GitHub-style Contribution Grid */}
              <div className="overflow-x-auto pb-1">
                <div className="flex gap-[3px]">
                  {visibleWeeks.map((week) => (
                    <div key={week.weekIndex} className="flex flex-col gap-[3px]">
                      {week.days.map((cell) => (
                        <div
                          key={cell.date}
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredCell({ cell, x: rect.left, y: rect.top });
                          }}
                          onMouseLeave={() => setHoveredCell(null)}
                          className={`h-[13px] w-[13px] rounded-[3px] transition-transform hover:scale-125 ${cellToneClass(
                            cell.level,
                          )}`}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-zv-muted">
                <span>
                  {lotrMultiple > 0
                    ? isPt
                      ? `Você já processou ~${lotrMultiple}× mais tokens que O Senhor dos Anéis.`
                      : `You've used ~${lotrMultiple}× more tokens than The Lord of the Rings.`
                    : isPt
                      ? 'Sua atividade real de tokens e sessões aparece aqui conforme você trabalha.'
                      : 'Your live token and session activity lights up here as you build.'}
                </span>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2 py-1">
              {(billing?.byModel ?? []).length > 0 ? (
                billing!.byModel.slice(0, 6).map((m) => (
                  <div
                    key={m.modelKey}
                    className="flex items-center justify-between rounded-xl border border-zv-line/60 bg-zv-canvas/65 px-3 py-2 text-[12px]"
                  >
                    <span className="truncate font-mono text-zv-primary">{m.modelKey}</span>
                    <span className="shrink-0 font-mono text-[11px] text-zv-muted tabular-nums">
                      {formatCompactNumber(m.inputTokens + m.outputTokens, isPt ? 'pt-BR' : 'en-US')} tokens · {m.calls}×
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-6 text-center text-[12px] text-zv-muted">
                  {isPt
                    ? 'Nenhum modelo contabilizado ainda nesta instância.'
                    : 'No model usage recorded on this instance yet.'}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Compact Workspace Picker & Subtle Prompt Pills */}
        {projects.length > 0 ? (
          <div
            data-testid="home-workspace-picker"
            className="flex flex-wrap items-center gap-1.5"
          >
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

        <div className="flex flex-wrap gap-1.5">
          {subtlePrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectSuggestion?.(prompt)}
              className="rounded-full border border-zv-line/70 bg-zv-surface/55 px-3 py-1.5 text-[11.5px] text-zv-secondary hover:border-zv-line-strong hover:bg-zv-hover/70 hover:text-zv-primary transition-colors cursor-pointer"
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
            {formatCompactNumber(hoveredCell.cell.tokens, isPt ? 'pt-BR' : 'en-US')} tokens
          </div>
        </div>
      ) : null}
    </div>
  );
};
