import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from '@zavorth/ui';
import {
  IconAlertCircle,
  IconCheck,
  IconClock,
  IconHistory,
  IconPlayerPlay,
  IconRefresh,
} from '@tabler/icons-react';
import { listCronJobRuns, type CronRunHistoryEntry } from '@/core/session/SessionBus';
import type { CronJob } from '../../../../electron/bridge/IpcContracts';

export interface HydratedRunRecord {
  readonly id: string;
  readonly job: CronJob;
  readonly status: string;
  readonly startedAt: number | null;
  readonly durationMs: number | null;
  readonly outputPreview: string | null;
  readonly error: string | null;
}

export interface ScheduleHistoryPanelProps {
  readonly jobs: readonly CronJob[];
  readonly onTriggerJob: (job: CronJob) => void;
}

function formatDuration(ms: number | null | undefined): string {
  if (!Number.isFinite(ms) || ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export const ScheduleHistoryPanel: React.FC<ScheduleHistoryPanelProps> = ({
  jobs,
  onTriggerJob,
}) => {
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));

  const [runs, setRuns] = useState<readonly HydratedRunRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'error'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadRuns = useCallback(async () => {
    if (jobs.length === 0) {
      setRuns([]);
      return;
    }
    setIsLoading(true);
    try {
      const fetched = await Promise.all(
        jobs.slice(0, 12).map(async (job): Promise<readonly HydratedRunRecord[]> => {
          try {
            const entries: readonly CronRunHistoryEntry[] = await listCronJobRuns(job.id, 10);
            if (entries.length > 0) {
              return entries.map((entry) => ({
                id: entry.run_id,
                job,
                status: entry.run_status || 'completed',
                startedAt: entry.started_at ?? null,
                durationMs: entry.duration_ms ?? null,
                outputPreview: entry.output_preview ?? null,
                error: entry.error ?? null,
              }));
            }
          } catch {
            // Fall through to real last_run_at metadata on the job itself
          }
          if (job.last_run_at) {
            const parsedTs = Date.parse(job.last_run_at);
            return [
              {
                id: `${job.id}-last`,
                job,
                status: job.last_error ? 'error' : job.state || 'completed',
                startedAt: Number.isFinite(parsedTs) ? parsedTs : null,
                durationMs: null,
                outputPreview: null,
                error: job.last_error ?? null,
              },
            ];
          }
          return [];
        }),
      );

      const merged = fetched
        .flat()
        .sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0));
      setRuns(merged);
    } finally {
      setIsLoading(false);
    }
  }, [jobs]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const filteredRuns = useMemo(() => {
    return runs.filter((run) => {
      const isErr = Boolean(run.error) || run.status.toLowerCase().includes('fail') || run.status.toLowerCase().includes('err');
      if (statusFilter === 'ok') return !isErr;
      if (statusFilter === 'error') return isErr;
      return true;
    });
  }, [runs, statusFilter]);

  return (
    <div data-testid="schedule-history-panel" className="flex flex-col gap-4 zv-animate-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[14px] font-semibold text-zv-primary">
            {isPt ? 'Histórico de Execuções' : 'Execution History'}
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
            {isPt
              ? 'Registro real de execuções, duração, status e saída das suas rotinas agendadas.'
              : 'Live log of runs, durations, statuses, and output previews from your scheduled routines.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
            {(
              [
                { id: 'all', labelPt: 'Todas', labelEn: 'All' },
                { id: 'ok', labelPt: 'Sucesso', labelEn: 'Success' },
                { id: 'error', labelPt: 'Erros', labelEn: 'Errors' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  statusFilter === opt.id
                    ? 'bg-zv-canvas text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {isPt ? opt.labelPt : opt.labelEn}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadRuns()}
            className="p-2 rounded-full border border-zv-line/70 text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            title={isPt ? 'Atualizar histórico' : 'Refresh history'}
          >
            <IconRefresh size={13} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-14 rounded-2xl bg-zv-surface/40 zv-animate-skeleton" />
          ))}
        </div>
      ) : filteredRuns.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-zv-line/60 bg-zv-surface/35 px-6 py-12 text-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-zv-surface text-zv-muted">
            <IconHistory size={18} />
          </div>
          <span className="text-sm font-medium text-zv-primary">
            {isPt ? 'Nenhuma execução registrada ainda' : 'No executions recorded yet'}
          </span>
          <span className="max-w-md text-xs leading-relaxed text-zv-secondary">
            {isPt
              ? 'Assim que uma rotina agendada ou disparada manualmente rodar no Zavorth Host, o log real aparecerá aqui com duração e resumo.'
              : 'As soon as a scheduled or manually triggered routine runs on Zavorth Host, its live log will appear here with duration and summary.'}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {filteredRuns.map((run) => {
            const isErr =
              Boolean(run.error) ||
              run.status.toLowerCase().includes('fail') ||
              run.status.toLowerCase().includes('err');
            const isExpanded = expandedId === run.id;
            const timeStr = run.startedAt
              ? new Date(run.startedAt).toLocaleString(isPt ? 'pt-BR' : 'en-US', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '—';

            return (
              <div
                key={run.id}
                className="rounded-2xl border border-zv-line/65 bg-zv-surface/55 transition-colors hover:bg-zv-surface/85"
              >
                <div
                  onClick={() => setExpandedId(isExpanded ? null : run.id)}
                  className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full shrink-0 ${
                        isErr
                          ? 'bg-zv-danger-soft text-zv-danger'
                          : 'bg-zv-success-soft text-zv-success'
                      }`}
                    >
                      {isErr ? <IconAlertCircle size={13} /> : <IconCheck size={13} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <strong className="truncate text-[13px] font-semibold text-zv-primary">
                          {run.job.name || run.job.prompt || run.job.id}
                        </strong>
                        <span className="rounded-md bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px] text-zv-muted">
                          {run.status}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-3 text-[11px] text-zv-muted">
                        <span className="inline-flex items-center gap-1">
                          <IconClock size={11} />
                          {timeStr}
                        </span>
                        <span className="font-mono">{formatDuration(run.durationMs)}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTriggerJob(run.job);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-zv-line/70 bg-zv-canvas px-2.5 py-1 text-[11px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
                  >
                    <IconPlayerPlay size={11} />
                    <span>{isPt ? 'Reexecutar' : 'Re-run'}</span>
                  </button>
                </div>

                {isExpanded && (run.outputPreview || run.error) && (
                  <div className="border-t border-zv-line/40 px-4 py-3 text-[11.5px] font-mono leading-relaxed text-zv-secondary whitespace-pre-wrap">
                    {run.error ? run.error : run.outputPreview}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
