import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslator } from '@zavorth/ui';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCalendar,
  IconCheck,
  IconClock,
  IconHistory,
  IconList,
  IconNetwork,
  IconPlayerPlay,
  IconPlus,
  IconSearch,
  IconSparkles,
  IconTrash,
  IconWebhook,
  IconX,
} from '@tabler/icons-react';
import { ScheduleWorkflowCanvas } from './ScheduleWorkflowCanvas';
import { ScheduleCalendarView } from './ScheduleCalendarView';
import { ScheduleWebhooksPanel } from './ScheduleWebhooksPanel';
import { ScheduleHistoryPanel } from './ScheduleHistoryPanel';
import {
  listCronJobs,
  createCronJob,
  pauseCronJob,
  resumeCronJob,
  triggerCronJob,
  deleteCronJob,
} from '@/core/session/SessionBus';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import type { CronJob } from '../../../../electron/bridge/IpcContracts';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

interface CronSuggestionItem {
  readonly id: string;
  readonly title: string;
  readonly cronExpression: string;
  readonly prompt: string;
}

interface ScheduleCostEstimatePayload {
  readonly estimate?: {
    readonly modelId: string;
    readonly runsPerMonth: number;
    readonly estimatedCostPerRunUsd: number;
    readonly estimatedMonthlyCostUsd: number;
    readonly pricingSource: 'catalog' | 'default';
  };
}

export interface ScheduleViewProps {
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

type ScheduleFilter = 'all' | 'active' | 'paused';
type CadencePresetMode = 'weekdays' | 'daily' | 'weekly' | 'hourly' | 'custom';

function buildCronFromMode(mode: CadencePresetMode, timeValue: string, customExpr: string): string {
  const [rawH, rawM] = timeValue.split(':');
  const h = Number.isFinite(Number(rawH)) ? Number(rawH) : 9;
  const m = Number.isFinite(Number(rawM)) ? Number(rawM) : 0;

  switch (mode) {
    case 'hourly':
      return `${m} * * * *`;
    case 'daily':
      return `${m} ${h} * * *`;
    case 'weekdays':
      return `${m} ${h} * * 1-5`;
    case 'weekly':
      return `${m} ${h} * * 1`;
    case 'custom':
      return customExpr.trim() || '0 9 * * 1-5';
  }
}

function formatCadenceLabel(
  expr: string | null | undefined,
  t: ReturnType<typeof useTranslator>,
): string {
  const clean = (expr || '').trim();
  if (!clean) return t('schedule.preset.daily');

  const parts = clean.split(/\s+/);
  if (parts.length !== 5) return clean;
  const [minPart, hourPart, domPart, monPart, dowPart] = parts;

  if (hourPart === '*' && domPart === '*' && monPart === '*' && dowPart === '*') {
    return t('schedule.cadence.hourly');
  }

  const hNum = Number(hourPart);
  const mNum = Number(minPart);
  if (Number.isInteger(hNum) && Number.isInteger(mNum) && domPart === '*' && monPart === '*') {
    const timeStr = `${String(hNum).padStart(2, '0')}:${String(mNum).padStart(2, '0')}`;
    if (dowPart === '1-5') return t('schedule.cadence.weekdays', { time: timeStr });
    if (dowPart === '*') return t('schedule.cadence.daily', { time: timeStr });
    if (dowPart === '1') return t('schedule.cadence.weekly', { time: timeStr });
  }

  return clean;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  onNavigateBack,
  className,
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));
  const [jobs, setJobs] = useState<readonly CronJob[]>([]);
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'calendar' | 'webhooks' | 'history' | 'workflows'>('list');
  const [isCreating, setIsCreating] = useState(false);

  const [newName, setNewName] = useState('');
  const [cadenceMode, setCadenceMode] = useState<CadencePresetMode>('weekdays');
  const [cadenceTime, setCadenceTime] = useState('09:00');
  const [customCron, setCustomCron] = useState('0 9 * * 1-5');
  const [newPrompt, setNewPrompt] = useState('');
  const [cronSuggestions, setCronSuggestions] = useState<readonly CronSuggestionItem[]>([]);
  const [acceptedSuggestionIds, setAcceptedSuggestionIds] = useState<ReadonlySet<string>>(new Set());
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let active = true;
    void fetchGatewayHttpJson<{ readonly cronSuggestions?: readonly CronSuggestionItem[] }>(
      '/api/schedule/suggestions',
    ).then((res) => {
      if (!active) return;
      if (res.ok && Array.isArray(res.data?.cronSuggestions)) {
        setCronSuggestions(res.data.cronSuggestions);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(msg);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  const cancelDeleteConfirm = useCallback(() => {
    if (deleteTimerRef.current) {
      clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    setConfirmDeleteId(null);
  }, []);

  const armDeleteConfirm = useCallback((jobId: string) => {
    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    setConfirmDeleteId(jobId);
    deleteTimerRef.current = setTimeout(() => {
      setConfirmDeleteId((prev) => (prev === jobId ? null : prev));
      deleteTimerRef.current = null;
    }, 3000);
  }, []);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setConnectionError(null);
    try {
      const remote = await listCronJobs();
      setJobs(Array.isArray(remote) ? remote : []);
    } catch (err) {
      rendererLogger.error('[ScheduleView] Failed to fetch cron jobs:', err);
      setJobs([]);
      setConnectionError(t('schedule.error.unavailable'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const [costEstimate, setCostEstimate] = useState<ScheduleCostEstimatePayload['estimate'] | null>(null);
  const [costEstimateLoading, setCostEstimateLoading] = useState(false);

  useEffect(() => {
    if (!isCreateOpen) return;
    const [hhRaw, mmRaw] = cadenceTime.split(':');
    const hh = Number(hhRaw) || 9;
    const mm = Number(mmRaw) || 0;
    const activeCron =
      cadenceMode === 'custom'
        ? customCron.trim() || '0 9 * * *'
        : cadenceMode === 'hourly'
          ? '0 * * * *'
          : cadenceMode === 'daily'
            ? `${mm} ${hh} * * *`
            : cadenceMode === 'weekdays'
              ? `${mm} ${hh} * * 1-5`
              : `${mm} ${hh} * * 1`;

    let cancelled = false;
    setCostEstimateLoading(true);
    const timer = window.setTimeout(() => {
      void fetchGatewayHttpJson<ScheduleCostEstimatePayload>('/api/schedule/cost-estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cron: activeCron,
          prompt: newPrompt,
        }),
      })
        .then((res) => {
          if (!cancelled) {
            setCostEstimate(res.ok && res.data?.estimate ? res.data.estimate : null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setCostEstimate(null);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setCostEstimateLoading(false);
          }
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isCreateOpen, cadenceMode, cadenceTime, customCron, newPrompt]);

  useEffect(() => {
    if (!isCreateOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsCreateOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCreateOpen]);

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((job) => {
      if (filter === 'active' && !job.enabled) return false;
      if (filter === 'paused' && job.enabled) return false;
      if (!q) return true;
      return (
        (job.name || '').toLowerCase().includes(q) ||
        (job.prompt || '').toLowerCase().includes(q) ||
        (job.schedule || '').toLowerCase().includes(q)
      );
    });
  }, [jobs, filter, searchQuery]);

  const markBusy = (id: string, busy: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleTogglePause = async (job: CronJob) => {
    markBusy(job.id, true);
    try {
      const updated = job.enabled ? await pauseCronJob(job.id) : await resumeCronJob(job.id);
      setJobs((prev) => prev.map((j) => (j.id === job.id ? updated : j)));
    } catch (err) {
      rendererLogger.error('[ScheduleView] Failed to toggle cron job:', err);
      showToast(t('schedule.error.toggleFailed'));
    } finally {
      markBusy(job.id, false);
    }
  };

  const handleTrigger = async (job: CronJob) => {
    markBusy(job.id, true);
    try {
      const updated = await triggerCronJob(job.id);
      setJobs((prev) => prev.map((j) => (j.id === job.id ? updated : j)));
      showToast(t('schedule.toast.triggered'));
    } catch (err) {
      rendererLogger.error('[ScheduleView] Failed to trigger cron job:', err);
      showToast(t('schedule.error.triggerFailed'));
    } finally {
      markBusy(job.id, false);
    }
  };

  const handleDelete = async (job: CronJob) => {
    cancelDeleteConfirm();
    markBusy(job.id, true);
    try {
      const result = await deleteCronJob(job.id);
      if (result && result.ok === false) {
        showToast(t('schedule.error.deleteFailed'));
        return;
      }
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
      showToast(t('schedule.toast.deleted'));
    } catch (err) {
      rendererLogger.error('[ScheduleView] Failed to delete cron job:', err);
      showToast(t('schedule.error.deleteFailed'));
    } finally {
      markBusy(job.id, false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = newPrompt.trim();
    const schedule = buildCronFromMode(cadenceMode, cadenceTime, customCron);
    if (!prompt || !schedule || isCreating) return;

    setIsCreating(true);
    try {
      const created = await createCronJob({
        name: newName.trim() || undefined,
        schedule,
        prompt,
      });
      setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)]);
      setConnectionError(null);
      setNewName('');
      setNewPrompt('');
      setIsCreateOpen(false);
      showToast(t('schedule.toast.created'));
    } catch (err) {
      rendererLogger.error('[ScheduleView] Failed to create cron job:', err);
      showToast(t('schedule.error.createFailed'));
    } finally {
      setIsCreating(false);
    }
  };

  const modePills: ReadonlyArray<{ id: CadencePresetMode; label: string }> = [
    { id: 'weekdays', label: t('schedule.mode.weekdays') },
    { id: 'daily', label: t('schedule.mode.daily') },
    { id: 'weekly', label: t('schedule.mode.weekly') },
    { id: 'hourly', label: t('schedule.mode.hourly') },
    { id: 'custom', label: t('schedule.mode.custom') },
  ];

  return (
    <div className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none font-sans zv-animate-fade ${className || ''}`}>
      <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-7 scrollbar-thin">
        <div className={`${viewMode === 'workflows' || viewMode === 'calendar' ? 'max-w-6xl' : 'max-w-5xl'} mx-auto flex flex-col gap-6 transition-all duration-200`}>
          {/* Header Row */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {onNavigateBack && (
                <button
                  type="button"
                  onClick={onNavigateBack}
                  className="mt-1 p-1.5 rounded-lg hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                  title={t('action.back')}
                  aria-label={t('action.back')}
                >
                  <IconArrowLeft size={16} />
                </button>
              )}
              <div>
                <h1 className="text-xl font-bold tracking-tight text-zv-primary">
                  {t('schedule.title')}
                </h1>
                <p className="text-xs text-zv-secondary mt-0.5 leading-relaxed">
                  {t('schedule.subtitle')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              data-testid="schedule-new-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shrink-0"
            >
              <IconPlus size={13} />
              <span>{t('schedule.newTask')}</span>
            </button>
          </div>

          {/* Search & Minimal Segmented Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {viewMode !== 'webhooks' && viewMode !== 'history' ? (
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <IconSearch size={13} className="absolute left-3 top-2.5 text-zv-muted pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('schedule.searchPlaceholder')}
                  className="w-full h-8 pl-8 pr-3 rounded-xl bg-zv-surface/75 text-xs text-zv-primary placeholder-zv-muted outline-none focus:bg-zv-surface transition-colors"
                />
              </div>
            ) : (
              <div />
            )}

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {viewMode !== 'webhooks' && viewMode !== 'history' && (
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-zv-surface/75">
                  {(['all', 'active', 'paused'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFilter(tab)}
                      className={`px-3 py-1 rounded-full text-[11.5px] font-medium transition-all cursor-pointer ${
                        filter === tab
                          ? 'bg-zv-canvas text-zv-primary shadow-xs'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {tab === 'all'
                        ? t('schedule.filter.all')
                        : tab === 'active'
                        ? t('schedule.filter.active')
                        : t('schedule.filter.paused')}
                    </button>
                  ))}
                </div>
              )}

              <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-full bg-zv-surface/75">
                <button
                  type="button"
                  data-testid="schedule-view-list"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium transition-all cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-zv-canvas text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  <IconList size={13} />
                  <span>{t('schedule.view.list')}</span>
                </button>
                <button
                  type="button"
                  data-testid="schedule-view-calendar"
                  onClick={() => setViewMode('calendar')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium transition-all cursor-pointer ${
                    viewMode === 'calendar'
                      ? 'bg-zv-canvas text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  <IconCalendar size={13} />
                  <span>{t('schedule.view.calendar')}</span>
                </button>
                <button
                  type="button"
                  data-testid="schedule-view-webhooks"
                  onClick={() => setViewMode('webhooks')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium transition-all cursor-pointer ${
                    viewMode === 'webhooks'
                      ? 'bg-zv-canvas text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  <IconWebhook size={13} />
                  <span>{t('schedule.view.webhooks')}</span>
                </button>
                <button
                  type="button"
                  data-testid="schedule-view-history"
                  onClick={() => setViewMode('history')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium transition-all cursor-pointer ${
                    viewMode === 'history'
                      ? 'bg-zv-canvas text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  <IconHistory size={13} />
                  <span>{t('schedule.view.history')}</span>
                </button>
                <button
                  type="button"
                  data-testid="schedule-workflows-toggle"
                  onClick={() => setViewMode('workflows')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium transition-all cursor-pointer ${
                    viewMode === 'workflows'
                      ? 'bg-zv-canvas text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  <IconNetwork size={13} />
                  <span>{t('schedule.view.workflows')}</span>
                </button>
              </div>
            </div>
          </div>

          {viewMode === 'calendar' ? (
            <ScheduleCalendarView
              jobs={filteredJobs}
              onCreateAtSlot={(timeValue) => {
                setCadenceTime(timeValue);
                setCadenceMode('daily');
                setIsCreateOpen(true);
              }}
              onTriggerJob={(job) => void handleTrigger(job)}
            />
          ) : viewMode === 'webhooks' ? (
            <ScheduleWebhooksPanel onNotify={showToast} />
          ) : viewMode === 'history' ? (
            <ScheduleHistoryPanel
              jobs={filteredJobs}
              onTriggerJob={(job) => void handleTrigger(job)}
            />
          ) : viewMode === 'workflows' ? (
            <ScheduleWorkflowCanvas
              jobs={filteredJobs}
              totalJobsCount={jobs.length}
              busyIds={busyIds}
              formatCadence={(expr) => formatCadenceLabel(expr, t)}
              onTrigger={(job) => void handleTrigger(job)}
              onToggle={(job) => void handleTogglePause(job)}
              onCreateNew={() => setIsCreateOpen(true)}
              onClearFilters={() => {
                setSearchQuery('');
                setFilter('all');
              }}
            />
          ) : isLoading ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-14 rounded-2xl bg-zv-surface/40 zv-animate-skeleton"
                />
              ))}
            </div>
          ) : connectionError ? (
            <div
              data-testid="schedule-connection-error"
              className="flex flex-col items-center justify-center py-14 px-6 rounded-3xl bg-zv-surface/40 border border-zv-line text-center gap-3"
            >
              <div className="w-10 h-10 rounded-2xl bg-zv-surface border border-zv-line flex items-center justify-center text-zv-muted">
                <IconAlertCircle size={18} />
              </div>
              <span className="text-xs text-zv-secondary max-w-md leading-relaxed">
                {connectionError}
              </span>
              <button
                type="button"
                onClick={() => void refresh()}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer"
              >
                <span>{t('action.retry')}</span>
              </button>
            </div>
          ) : filteredJobs.length === 0 ? (
            jobs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 px-6 rounded-3xl bg-zv-surface/35 text-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-zv-surface flex items-center justify-center text-zv-muted">
                  <IconClock size={18} />
                </div>
                <span className="text-sm font-medium text-zv-primary mt-1">
                  {t('schedule.emptyTitle')}
                </span>
                <span className="text-xs text-zv-secondary max-w-sm leading-relaxed">
                  {t('schedule.emptyBody')}
                </span>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(true)}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer"
                >
                  <IconPlus size={13} />
                  <span>{t('schedule.newTask')}</span>
                </button>
              </div>
            ) : (
              <div
                data-testid="schedule-filtered-empty"
                className="flex flex-col items-center justify-center py-14 px-6 rounded-3xl bg-zv-surface/35 text-center gap-2.5"
              >
                <div className="w-10 h-10 rounded-2xl bg-zv-surface flex items-center justify-center text-zv-muted">
                  <IconSearch size={18} />
                </div>
                <span className="text-sm font-medium text-zv-primary mt-1">
                  {t('schedule.emptyTitle')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setFilter('all');
                  }}
                  data-testid="schedule-clear-filters"
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-zv-raised border border-zv-line text-zv-primary hover:bg-zv-hover text-xs font-medium transition-colors cursor-pointer"
                >
                  <span>{t('action.clearSearch')}</span>
                </button>
              </div>
            )
          ) : (
            <div className="rounded-2xl bg-zv-surface/40 divide-y divide-zv-line/15 overflow-hidden">
              {filteredJobs.map((job, idx) => {
                const busy = busyIds.has(job.id);
                const isArmed = confirmDeleteId === job.id;
                const cadenceText = formatCadenceLabel(job.schedule, t);
                return (
                  <div
                    key={job.id}
                    data-testid={`schedule-row-${job.id}`}
                    style={{ '--zv-stagger-index': Math.min(idx, 12) } as React.CSSProperties}
                    className="group flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-zv-hover/55 transition-colors zv-animate-card-stagger"
                  >
                    {/* Left: Title + Task instruction */}
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[13px] font-medium truncate ${
                            job.enabled ? 'text-zv-primary' : 'text-zv-muted'
                          }`}
                        >
                          {job.name || job.prompt || job.id}
                        </span>
                      </div>
                      {job.prompt && (
                        <p className="text-xs text-zv-secondary truncate">
                          {job.prompt}
                        </p>
                      )}
                    </div>

                    {/* Right: Readable Cadence + Hover Run + 2-Step Delete + Switch */}
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className="text-[11px] font-medium text-zv-muted hidden sm:inline"
                        title={job.schedule || undefined}
                      >
                        {cadenceText}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTrigger(job)}
                          title={t('schedule.runNow')}
                          className="opacity-70 group-hover:opacity-100 p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-canvas/80 transition-all cursor-pointer disabled:opacity-30"
                        >
                          <IconPlayerPlay size={13} />
                        </button>

                        {isArmed ? (
                          <div
                            data-testid={`schedule-delete-confirm-${job.id}`}
                            className="inline-flex items-center gap-1 rounded-full bg-zv-canvas border border-zv-line px-1.5 py-0.5"
                          >
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDelete(job)}
                              className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-zv-danger-soft text-zv-danger hover:bg-zv-danger-solid hover:text-zv-danger-contrast transition-colors cursor-pointer disabled:opacity-40"
                            >
                              {t('schedule.confirmDelete')}
                            </button>
                            <button
                              type="button"
                              onClick={cancelDeleteConfirm}
                              title={t('action.cancel')}
                              aria-label={t('action.cancel')}
                              className="p-0.5 rounded-full text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                            >
                              <IconX size={11} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => armDeleteConfirm(job.id)}
                            title={t('schedule.delete')}
                            aria-label={t('schedule.delete')}
                            data-testid={`schedule-delete-arm-${job.id}`}
                            className="opacity-60 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-zv-muted hover:text-zv-danger hover:bg-zv-danger-soft transition-all cursor-pointer disabled:opacity-30"
                          >
                            <IconTrash size={13} />
                          </button>
                        )}
                      </div>

                      {/* Clean Linear-style Enable Switch */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={job.enabled}
                        aria-label={job.enabled ? t('schedule.pause') : t('schedule.resume')}
                        disabled={busy}
                        onClick={() => void handleTogglePause(job)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                          job.enabled ? 'bg-zv-primary' : 'bg-zv-muted/30'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-zv-canvas shadow-xs transition-transform ${
                            job.enabled ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {viewMode === 'list' &&
            cronSuggestions.some((s) => !dismissedSuggestionIds.has(s.id)) && (
              <section
                data-testid="schedule-suggestions-section"
                className="mt-8 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <IconSparkles size={14} className="text-zv-accent shrink-0" />
                    <h3 className="m-0 text-xs font-semibold tracking-tight text-zv-primary">
                      {t('schedule.suggestions.title')}
                    </h3>
                    <span className="hidden sm:inline text-[11px] text-zv-muted truncate">
                      {t('schedule.suggestions.subtitle')}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {cronSuggestions
                    .filter((sug) => !dismissedSuggestionIds.has(sug.id))
                    .map((sug) => {
                      const accepted = acceptedSuggestionIds.has(sug.id);
                      const displayTitle =
                        sug.id === 'daily-repo-health'
                          ? t('schedule.suggestions.dailyHealth.title')
                          : sug.id === 'weekly-dependency-audit'
                          ? t('schedule.suggestions.weeklyAudit.title')
                          : sug.title;
                      const displayPrompt =
                        sug.id === 'daily-repo-health'
                          ? t('schedule.suggestions.dailyHealth.prompt')
                          : sug.id === 'weekly-dependency-audit'
                          ? t('schedule.suggestions.weeklyAudit.prompt')
                          : sug.prompt;
                      const readableCadence = formatCadenceLabel(sug.cronExpression, t);
                      return (
                        <div
                          key={sug.id}
                          data-testid={`schedule-suggestion-${sug.id}`}
                          className="group relative rounded-2xl border border-zv-line/60 bg-zv-surface/45 hover:border-zv-line hover:bg-zv-surface/75 p-4 flex flex-col justify-between gap-3.5 transition-all"
                        >
                          <div className="flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="inline-flex items-center gap-1.5 rounded-full bg-zv-sunken/80 border border-zv-line/50 px-2.5 py-0.5 text-[11px] font-medium text-zv-secondary"
                                title={sug.cronExpression}
                              >
                                <IconClock size={11} className="text-zv-muted shrink-0" />
                                <span>{readableCadence}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDismissedSuggestionIds((prev) => new Set([...prev, sug.id]))
                                }
                                title={t('schedule.suggestions.dismiss')}
                                aria-label={t('schedule.suggestions.dismiss')}
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-all cursor-pointer"
                              >
                                <IconX size={13} />
                              </button>
                            </div>
                            <div className="text-[13px] font-semibold text-zv-primary leading-snug">
                              {displayTitle}
                            </div>
                            <p className="m-0 text-xs text-zv-secondary leading-relaxed line-clamp-2">
                              {displayPrompt}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zv-line/35">
                            <span className="text-[11px] text-zv-muted">
                              {t('schedule.suggestions.badge')}
                            </span>
                            <button
                              type="button"
                              disabled={accepted}
                              onClick={async () => {
                                const created = await createCronJob({
                                  name: displayTitle,
                                  schedule: sug.cronExpression,
                                  prompt: displayPrompt,
                                });
                                if (created) {
                                  setJobs((prev) => [created, ...prev]);
                                  setAcceptedSuggestionIds((prev) => new Set([...prev, sug.id]));
                                  showToast(t('schedule.suggestions.activated'));
                                }
                              }}
                              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium transition-all cursor-pointer disabled:cursor-default ${
                                accepted
                                  ? 'bg-zv-success-soft/60 text-zv-success border border-zv-success/30'
                                  : 'bg-zv-primary text-zv-canvas hover:opacity-90'
                              }`}
                            >
                              {accepted ? <IconCheck size={12} /> : <IconPlus size={12} />}
                              <span>
                                {accepted
                                  ? t('schedule.suggestions.activated')
                                  : t('schedule.suggestions.accept')}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            )}
        </div>
      </div>

      {/* Redesigned Minimalist New Schedule Modal */}
      {isCreateOpen && (
        <div
          onClick={() => setIsCreateOpen(false)}
          className="fixed inset-0 z-50 bg-zv-scrim backdrop-blur-sm flex items-center justify-center p-4 zv-animate-modal-backdrop"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-zv-canvas border border-zv-line/60 shadow-2xl p-6 flex flex-col gap-5 zv-animate-modal-surface"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zv-primary">
                {t('schedule.modal.title')}
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                aria-label={t('action.close')}
              >
                <IconX size={16} />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreate(e)} className="flex flex-col gap-4 text-xs">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-zv-muted">
                  {t('schedule.modal.blueprintsLabel')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      {
                        id: 'git-summary',
                        labelKey: 'schedule.blueprint.gitSummary.label',
                        nameKey: 'schedule.blueprint.gitSummary.name',
                        promptKey: 'schedule.blueprint.gitSummary.prompt',
                        mode: 'weekdays',
                        time: '18:00',
                      },
                      {
                        id: 'health-check',
                        labelKey: 'schedule.blueprint.healthCheck.label',
                        nameKey: 'schedule.blueprint.healthCheck.name',
                        promptKey: 'schedule.blueprint.healthCheck.prompt',
                        mode: 'daily',
                        time: '08:30',
                      },
                      {
                        id: 'weekly-digest',
                        labelKey: 'schedule.blueprint.weeklyDigest.label',
                        nameKey: 'schedule.blueprint.weeklyDigest.name',
                        promptKey: 'schedule.blueprint.weeklyDigest.prompt',
                        mode: 'weekly',
                        time: '09:00',
                      },
                    ] as const
                  ).map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      data-testid={`schedule-blueprint-${bp.id}`}
                      onClick={() => {
                        setNewName(t(bp.nameKey));
                        setCadenceMode(bp.mode);
                        setCadenceTime(bp.time);
                        setNewPrompt(t(bp.promptKey));
                      }}
                      className="rounded-full bg-zv-surface/80 hover:bg-zv-hover border border-zv-line/60 px-2.5 py-1 text-[11px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                    >
                      {t(bp.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('schedule.modal.name')}
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t('schedule.modal.namePlaceholder')}
                  className="bg-zv-surface/75 focus:bg-zv-surface rounded-xl px-3.5 py-2.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('schedule.modal.cadence')}
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {modePills.map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setCadenceMode(pill.id)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                        cadenceMode === pill.id
                          ? 'bg-zv-primary text-zv-canvas shadow-xs'
                          : 'bg-zv-surface/75 text-zv-secondary hover:text-zv-primary hover:bg-zv-surface'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                {cadenceMode === 'custom' ? (
                  <input
                    type="text"
                    value={customCron}
                    onChange={(e) => setCustomCron(e.target.value)}
                    placeholder={t('schedule.modal.cadencePlaceholder')}
                    required
                    className="mt-0.5 bg-zv-surface/75 focus:bg-zv-surface rounded-xl px-3.5 py-2 text-xs font-mono text-zv-primary placeholder-zv-muted outline-none transition-colors"
                  />
                ) : cadenceMode !== 'hourly' ? (
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[11px] text-zv-muted">{t('schedule.modal.time')}</span>
                    <input
                      type="time"
                      value={cadenceTime}
                      onChange={(e) => setCadenceTime(e.target.value)}
                      className="bg-zv-surface/75 focus:bg-zv-surface rounded-lg px-2.5 py-1 text-xs text-zv-primary outline-none transition-colors"
                    />
                  </div>
                ) : null}

                <div
                  data-testid="schedule-estimated-cost"
                  className="mt-1 flex items-center justify-between rounded-lg border border-zv-line-subtle bg-zv-sunken/70 px-3 py-1.5 text-[11px] text-zv-muted"
                >
                  <span>{t('blocoC.usage.costEstimated')}</span>
                  <span className="font-mono text-zv-primary tabular-nums">
                    {costEstimateLoading
                      ? '...'
                      : costEstimate
                        ? `~$${costEstimate.estimatedCostPerRunUsd.toFixed(4)}/run · ~$${costEstimate.estimatedMonthlyCostUsd.toFixed(2)}/30d (${costEstimate.runsPerMonth}x)`
                        : '—'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('schedule.modal.prompt')}
                </label>
                <textarea
                  rows={3}
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                  placeholder={t('schedule.modal.promptPlaceholder')}
                  required
                  className="bg-zv-surface/75 focus:bg-zv-surface rounded-xl px-3.5 py-2.5 text-xs text-zv-primary placeholder-zv-muted outline-none resize-none transition-colors"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-3.5 py-2 rounded-full text-xs text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                >
                  {t('action.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {t('schedule.modal.create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2 rounded-full bg-zv-primary text-zv-canvas text-xs shadow-xl zv-animate-menu">
          {toast}
        </div>
      )}
    </div>
  );
};
