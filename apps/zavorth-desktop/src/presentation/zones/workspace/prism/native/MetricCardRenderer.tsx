import React, { useMemo } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconArrowDownRight, IconArrowUpRight, IconMinus } from '@tabler/icons-react';
import { isRecord, asNumberArray, asRecordArray, asTrimmedString } from '@/core/prism/specs';
import type { NativeRendererProps } from './types';

interface MetricEntry {
  readonly label: string;
  readonly value: string;
  readonly delta?: string;
  readonly trend?: string;
}

function readMetricEntries(report: Record<string, unknown>): MetricEntry[] {
  const rawList = Array.isArray(report.metrics)
    ? report.metrics
    : Array.isArray(report.items)
      ? report.items
      : null;
  if (!rawList) return [];

  const entries: MetricEntry[] = [];
  for (const item of asRecordArray(rawList)) {
    const rawValue = item.value ?? item.metric;
    if (typeof rawValue !== 'string' && typeof rawValue !== 'number') continue;
    const label = asTrimmedString(item.label) ?? asTrimmedString(item.title) ?? '';
    const delta = asTrimmedString(item.delta);
    const trend = asTrimmedString(item.trend);
    entries.push({
      label,
      value: String(rawValue),
      ...(delta ? { delta } : {}),
      ...(trend ? { trend: trend.toLowerCase() } : {}),
    });
  }
  return entries;
}

export const MetricCardRenderer: React.FC<NativeRendererProps> = ({ widget }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const entries = useMemo(() => readMetricEntries(report), [report]);

  if (entries.length > 0) {
    return (
      <div className="flex flex-col gap-3 p-4" data-testid="native-prism-metric-grid">
        <div className="pr-24 text-[13px] font-semibold text-zv-primary">{widget.title}</div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {entries.map((entry, index) => {
            const isDown =
              entry.trend === 'down' || (entry.delta ? entry.delta.trim().startsWith('-') : false);
            const isFlat = entry.trend === 'flat';
            return (
              <div
                key={`${entry.label}-${index}`}
                className="flex flex-col gap-1 rounded-xl border border-zv-line-subtle bg-zv-sunken/50 px-3.5 py-3"
              >
                {entry.label && (
                  <span className="truncate text-[11px] text-zv-muted">{entry.label}</span>
                )}
                <span className="font-mono text-xl font-bold text-zv-primary">{entry.value}</span>
                {entry.delta && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zv-secondary">
                    {isFlat ? (
                      <IconMinus size={12} className="text-zv-muted" />
                    ) : isDown ? (
                      <IconArrowDownRight size={12} className="text-zv-warning" />
                    ) : (
                      <IconArrowUpRight size={12} className="text-zv-success" />
                    )}
                    <span>{entry.delta}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const rawValue = report.value ?? report.metric;
  if (typeof rawValue !== 'string' && typeof rawValue !== 'number') {
    return (
      <div className="flex flex-col gap-2 p-4" data-testid="native-prism-metric-card">
        <div className="pr-24 text-[13px] font-semibold text-zv-primary">{widget.title}</div>
        <div className="py-4 text-center text-[12px] text-zv-muted">{t('common.empty')}</div>
      </div>
    );
  }

  const value = String(rawValue);
  const label = asTrimmedString(report.label) ?? asTrimmedString(report.subtitle);
  const delta = asTrimmedString(report.delta);
  const trend = asTrimmedString(report.trend)?.toLowerCase();
  const sparkline = asNumberArray(report.sparkline);
  const isDown = trend === 'down' || (delta ? delta.trim().startsWith('-') : false);
  const isFlat = trend === 'flat';

  const sparkPath = useMemo(() => {
    if (sparkline.length < 2) return '';
    const min = Math.min(...sparkline);
    const max = Math.max(...sparkline);
    const span = Math.max(1, max - min);
    return sparkline
      .map((point, index) => {
        const x = (index / (sparkline.length - 1)) * 120;
        const y = 26 - ((point - min) / span) * 22;
        return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [sparkline]);

  return (
    <div
      className="flex flex-col items-center justify-center gap-1.5 px-5 py-6 text-center"
      data-testid="native-prism-metric-card"
    >
      <div className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
        {widget.title}
      </div>
      <div className="font-mono text-3xl font-bold tracking-tight text-zv-primary">{value}</div>
      {sparkPath && (
        <svg viewBox="0 0 120 28" className="my-0.5 h-7 w-32 overflow-visible" aria-hidden="true">
          <path
            d={sparkPath}
            fill="none"
            stroke="var(--color-zv-accent)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {delta && (
        <div className="inline-flex items-center gap-1 rounded-full border border-zv-line-subtle bg-zv-overlay px-2.5 py-0.5 text-[11px] font-medium text-zv-secondary">
          {isFlat ? (
            <IconMinus size={12} className="text-zv-muted" />
          ) : isDown ? (
            <IconArrowDownRight size={12} className="text-zv-warning" />
          ) : (
            <IconArrowUpRight size={12} className="text-zv-success" />
          )}
          <span>{delta}</span>
        </div>
      )}
      {label && <div className="text-[12px] text-zv-muted">{label}</div>}
    </div>
  );
};
