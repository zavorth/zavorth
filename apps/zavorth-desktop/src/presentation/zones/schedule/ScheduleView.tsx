import React, { useEffect, useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconArrowLeft,
  IconClock,
  IconPlayerPause,
  IconPlayerPlay,
  IconBolt,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  listCronJobs,
  createCronJob,
  pauseCronJob,
  resumeCronJob,
  triggerCronJob,
  deleteCronJob,
} from '@/core/session/SessionBus';
import type { CronJob } from '../../../../electron/bridge/IpcContracts';

export interface ScheduleViewProps {
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

type ScheduleFilter = 'all' | 'active' | 'paused';

const LOCAL_CRON_FALLBACK_KEY = 'zavorth:desktop:cron:fallback:v1';

function readFallbackJobs(): readonly CronJob[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CRON_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as readonly CronJob[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackJobs(jobs: readonly CronJob[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_CRON_FALLBACK_KEY, JSON.stringify(jobs));
  } catch {
    // Ignore storage quota errors
  }
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  onNavigateBack,
  className,
}) => {
  const t = useTranslator();
  const [jobs, setJobs] = useState<readonly CronJob[]>([]);
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCadence, setNewCadence] = useState('0 9 * * 1-5');
  const [newPrompt, setNewPrompt] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const refresh = async () => {
    setIsLoading(true);
    try {
      const remote = await listCronJobs();
      if (Array.isArray(remote) && remote.length > 0) {
        setJobs(remote);
        writeFallbackJobs(remote);
      } else {
        setJobs(readFallbackJobs());
      }
    } catch {
      setJobs(readFallbackJobs());
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!isCreateOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsCreateOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCreateOpen]);

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (filter === 'active') return job.enabled;
      if (filter === 'paused') return !job.enabled;
      return true;
    });
  }, [jobs, filter]);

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
      setJobs((prev) => {
        const next = prev.map((j) => (j.id === job.id ? updated : j));
        writeFallbackJobs(next);
        return next;
      });
    } catch {
      setJobs((prev) => {
        const next = prev.map((j) => (j.id === job.id ? { ...j, enabled: !j.enabled } : j));
        writeFallbackJobs(next);
        return next;
      });
    } finally {
      markBusy(job.id, false);
    }
  };

  const handleTrigger = async (job: CronJob) => {
    markBusy(job.id, true);
    try {
      const updated = await triggerCronJob(job.id);
      setJobs((prev) => prev.map((j) => (j.id === job.id ? updated : j)));
    } catch {
      const nowIso = new Date().toISOString();
      setJobs((prev) => {
        const next = prev.map((j) => (j.id === job.id ? { ...j, last_run_at: nowIso } : j));
        writeFallbackJobs(next);
        return next;
      });
    } finally {
      markBusy(job.id, false);
      showToast(t('schedule.toast.triggered'));
    }
  };

  const handleDelete = async (job: CronJob) => {
    markBusy(job.id, true);
    try {
      await deleteCronJob(job.id);
    } catch {
      // Remove locally when offline
    } finally {
      setJobs((prev) => {
        const next = prev.filter((j) => j.id !== job.id);
        writeFallbackJobs(next);
        return next;
      });
      markBusy(job.id, false);
      showToast(t('schedule.toast.deleted'));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = newPrompt.trim();
    const schedule = newCadence.trim();
    if (!prompt || !schedule) return;

    let created: CronJob;
    try {
      created = await createCronJob({
        name: newName.trim() || undefined,
        schedule,
        prompt,
      });
    } catch {
      created = {
        id: `cron_${Date.now()}`,
        name: newName.trim() || prompt.slice(0, 48),
        schedule,
        prompt,
        enabled: true,
        state: 'scheduled',
        deliver: 'app',
      };
    }

    setJobs((prev) => {
      const next = [created, ...prev.filter((j) => j.id !== created.id)];
      writeFallbackJobs(next);
      return next;
    });
    setNewName('');
    setNewPrompt('');
    setIsCreateOpen(false);
    showToast(t('schedule.toast.created'));
  };

  return (
    <div className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none font-sans zv-animate-fade ${className || ''}`}>
      {/* Header */}
      <header className="px-8 pt-8 pb-4 flex flex-col gap-4 bg-zv-canvas shrink-0">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="p-1.5 rounded-lg hover:bg-zv-hover text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                title={t('marketplace.backToWorkspace')}
              >
                <IconArrowLeft size={16} />
              </button>
            )}
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-zv-primary">
                {t('schedule.title')}
              </h1>
              <p className="text-xs text-zv-secondary mt-0.5">
                {t('schedule.subtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            data-testid="schedule-new-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-xs shrink-0"
          >
            <IconPlus size={14} />
            <span>{t('schedule.newTask')}</span>
          </button>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-2">
          {(['all', 'active', 'paused'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                filter === tab
                  ? 'bg-zv-primary text-zv-canvas font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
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
      </header>

      {/* Body */}
      <main className="flex-1 overflow-y-auto px-8 py-4 scrollbar-thin">
        <div className="max-w-4xl mx-auto flex flex-col gap-3">
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-28 rounded-2xl border border-zv-line/25 zv-animate-skeleton"
                />
              ))}
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-6 rounded-3xl border border-dashed border-zv-line/60 bg-zv-surface/30 text-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-zv-surface border border-zv-line/40 flex items-center justify-center text-zv-muted">
                <IconClock size={20} />
              </div>
              <div className="flex flex-col gap-1 max-w-sm">
                <span className="text-sm font-semibold text-zv-primary">
                  {t('schedule.emptyTitle')}
                </span>
                <span className="text-xs text-zv-secondary leading-relaxed">
                  {t('schedule.emptyBody')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer"
              >
                <IconPlus size={13} />
                <span>{t('schedule.newTask')}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredJobs.map((job, idx) => {
                const busy = busyIds.has(job.id);
                return (
                  <div
                    key={job.id}
                    style={{ '--zv-stagger-index': Math.min(idx, 12) } as React.CSSProperties}
                    className="group flex flex-col justify-between p-5 rounded-2xl bg-zv-surface hover:bg-zv-hover border border-zv-line/35 hover:border-zv-line/65 transition-all duration-200 zv-card-elevated zv-animate-card-stagger gap-4"
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              job.enabled ? 'bg-emerald-500 zv-animate-pulse-soft' : 'bg-zv-muted/40'
                            }`}
                          />
                          <span className="font-semibold text-sm text-zv-primary truncate">
                            {job.name || job.prompt || job.id}
                          </span>
                        </div>
                        <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-zv-canvas/80 text-zv-secondary border border-zv-line/35 shrink-0">
                          {job.schedule || '* * * * *'}
                        </span>
                      </div>

                      {job.prompt && (
                        <p className="text-xs text-zv-secondary line-clamp-2 leading-relaxed">
                          {job.prompt}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-zv-line/20 gap-2">
                      <span className="text-[11px] text-zv-muted">
                        {job.enabled ? t('schedule.status.active') : t('schedule.status.paused')}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTrigger(job)}
                          title={t('schedule.runNow')}
                          className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-canvas transition-colors cursor-pointer disabled:opacity-40"
                        >
                          <IconBolt size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTogglePause(job)}
                          title={job.enabled ? t('schedule.pause') : t('schedule.resume')}
                          className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-canvas transition-colors cursor-pointer disabled:opacity-40"
                        >
                          {job.enabled ? <IconPlayerPause size={14} /> : <IconPlayerPlay size={14} />}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(job)}
                          title={t('schedule.delete')}
                          className="p-1.5 rounded-lg text-zv-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-40"
                        >
                          <IconTrash size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* New Schedule Modal */}
      {isCreateOpen && (
        <div
          onClick={() => setIsCreateOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 zv-animate-modal-backdrop"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-zv-canvas border border-zv-line shadow-2xl p-6 flex flex-col gap-4 zv-animate-modal-surface"
          >
            <div className="flex items-center justify-between pb-2 border-b border-zv-line/30">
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

            <form onSubmit={(e) => void handleCreate(e)} className="flex flex-col gap-3.5 text-xs">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('schedule.modal.name')}
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t('schedule.modal.namePlaceholder')}
                  className="bg-zv-surface border border-zv-line focus:border-zv-primary/45 rounded-xl px-3 py-2 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('schedule.modal.cadence')} *
                </label>
                <input
                  type="text"
                  value={newCadence}
                  onChange={(e) => setNewCadence(e.target.value)}
                  placeholder={t('schedule.modal.cadencePlaceholder')}
                  required
                  className="bg-zv-surface border border-zv-line focus:border-zv-primary/45 rounded-xl px-3 py-2 text-xs font-mono text-zv-primary placeholder-zv-muted outline-none transition-colors"
                />
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  {[
                    { expr: '0 9 * * 1-5', label: t('schedule.preset.daily') },
                    { expr: '0 * * * *', label: t('schedule.preset.hourly') },
                    { expr: '0 9 * * 1', label: t('schedule.preset.weekly') },
                  ].map((preset) => (
                    <button
                      key={preset.expr}
                      type="button"
                      onClick={() => setNewCadence(preset.expr)}
                      className="px-2 py-0.5 rounded-md bg-zv-surface hover:bg-zv-hover border border-zv-line/35 text-[10.5px] text-zv-secondary cursor-pointer transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('schedule.modal.prompt')} *
                </label>
                <textarea
                  rows={3}
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                  placeholder={t('schedule.modal.promptPlaceholder')}
                  required
                  className="bg-zv-surface border border-zv-line focus:border-zv-primary/45 rounded-xl px-3 py-2 text-xs text-zv-primary placeholder-zv-muted outline-none resize-none transition-colors"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zv-line/30">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl text-xs text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                >
                  {t('action.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-xs"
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
