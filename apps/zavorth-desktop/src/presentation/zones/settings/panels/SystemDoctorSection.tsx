import React, { useState } from 'react';
import { IconActivityHeartbeat, IconAlertTriangle, IconCheck, IconRefresh } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface DoctorCheckItem {
  readonly id: string;
  readonly category: string;
  readonly status: 'healthy' | 'degraded' | 'unhealthy';
  readonly summary: string;
  readonly recommendedAction?: string;
}

export interface SystemDoctorReportPayload {
  readonly checkedAt: string;
  readonly overallStatus: 'healthy' | 'degraded' | 'unhealthy';
  readonly checks: readonly DoctorCheckItem[];
}

export const SystemDoctorSection: React.FC = () => {
  const t = useTranslator();
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<SystemDoctorReportPayload | null>(null);

  const runDoctorCheck = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/system/doctor');
      if (res.ok) {
        const json = (await res.json()) as { readonly report?: SystemDoctorReportPayload };
        if (json.report) {
          setReport(json.report);
        }
      }
    } catch {
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-testid="system-doctor-section"
      className="mt-4 rounded-2xl border border-zv-line/70 bg-zv-surface/70 p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[13px] font-medium text-zv-primary">
            <IconActivityHeartbeat size={15} className="text-zv-accent shrink-0" />
            <span>{t('settings.doctor.title')}</span>
          </div>
          <p className="mt-0.5 text-[11.5px] text-zv-muted leading-snug">
            {t('settings.doctor.subtitle')}
          </p>
        </div>

        <button
          type="button"
          data-testid="system-doctor-run-btn"
          disabled={loading}
          onClick={() => void runDoctorCheck()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-zv-raised hover:bg-zv-hover border border-zv-line px-3 py-1.5 text-[11.5px] font-medium text-zv-primary transition-colors cursor-pointer shrink-0 disabled:opacity-50"
        >
          <IconRefresh size={13} className={loading ? 'animate-spin' : ''} />
          <span>{loading ? t('settings.doctor.running') : t('settings.doctor.run')}</span>
        </button>
      </div>

      {report && (
        <div className="space-y-2 pt-1">
          {report.checks.map((item) => {
            const isHealthy = item.status === 'healthy';
            return (
              <div
                key={item.id}
                className="rounded-xl border border-zv-line/50 bg-zv-canvas/60 px-3 py-2 flex items-start justify-between gap-2 text-[11.5px]"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-zv-primary">{item.id}</div>
                  <div className="text-zv-muted mt-0.5 leading-snug">{item.summary}</div>
                  {item.recommendedAction && (
                    <div className="text-zv-warning mt-0.5">{item.recommendedAction}</div>
                  )}
                </div>
                <span
                  className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                    isHealthy
                      ? 'bg-zv-success-soft text-zv-success'
                      : 'bg-zv-warning-soft text-zv-warning'
                  }`}
                >
                  {isHealthy ? <IconCheck size={11} /> : <IconAlertTriangle size={11} />}
                  {isHealthy
                    ? t('settings.doctor.healthy')
                    : item.status === 'degraded'
                      ? t('settings.doctor.degraded')
                      : t('settings.doctor.unhealthy')}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
