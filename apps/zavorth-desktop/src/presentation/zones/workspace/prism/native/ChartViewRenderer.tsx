import React, { useId, useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconArrowsMaximize,
  IconChartBar,
  IconChartLine,
} from '@tabler/icons-react';
import { openWidgetInRail } from '@/core/prism/widgetsStore';
import { isRecord, parseChartData, parseChartMode } from '@/core/prism/specs';
import type { NativeRendererProps } from './types';

const SVG_WIDTH = 440;
const SVG_HEIGHT = 160;
const PAD_LEFT = 36;
const PAD_RIGHT = 16;
const PAD_TOP = 16;
const PAD_BOTTOM = 26;
const PLOT_WIDTH = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

function formatTick(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export const ChartViewRenderer: React.FC<NativeRendererProps> = ({ widget }) => {
  const t = useTranslator();
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const report = isRecord(widget.report) ? widget.report : {};
  const data = useMemo(() => parseChartData(report), [report]);
  const initialMode = parseChartMode(report);
  const [chartMode, setChartMode] = useState(initialMode);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const minValue = data.length > 0 ? Math.min(0, ...data.map((point) => point.value)) : 0;
  const maxValue = data.length > 0 ? Math.max(0, ...data.map((point) => point.value)) : 1;
  const valueSpan = Math.max(1, maxValue - minValue);

  const yOf = (value: number): number =>
    PAD_TOP + PLOT_HEIGHT - ((value - minValue) / valueSpan) * PLOT_HEIGHT;
  const baselineY = yOf(0);

  const points = useMemo(
    () =>
      data.map((point, index) => {
        const x =
          data.length === 1
            ? PAD_LEFT + PLOT_WIDTH / 2
            : chartMode === 'bar'
              ? PAD_LEFT + ((index + 0.5) / data.length) * PLOT_WIDTH
              : PAD_LEFT + (index / (data.length - 1)) * PLOT_WIDTH;
        return { x, y: yOf(point.value), label: point.label, value: point.value };
      }),
    [data, chartMode, minValue, maxValue],
  );

  const linePath = useMemo(
    () =>
      points
        .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
        .join(' '),
    [points],
  );

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const first = points[0];
    const last = points[points.length - 1];
    return `${linePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
  }, [linePath, points, baselineY]);

  const activeDatum = hoveredIndex !== null ? points[hoveredIndex] : null;
  const barWidth = data.length > 0 ? Math.min(38, (PLOT_WIDTH / data.length) * 0.56) : 24;

  return (
    <div className="flex flex-col gap-2.5 p-4" data-testid="native-prism-chart-view">
      <div className="flex items-center justify-between gap-2 pr-8">
        <div className="flex min-w-0 items-center gap-2">
          <div className="truncate text-[13px] font-semibold text-zv-primary">{widget.title}</div>
          {activeDatum && (
            <span className="shrink-0 rounded-full border border-zv-line-accent/40 bg-zv-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-medium text-zv-accent">
              {activeDatum.label}: {activeDatum.value}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="flex items-center gap-0.5 rounded-lg border border-zv-line-subtle bg-zv-sunken/40 p-0.5">
            <button
              type="button"
              data-testid="prism-chart-mode-bar"
              aria-label={t('prism.widget.chart.bar')}
              aria-pressed={chartMode === 'bar'}
              title={t('prism.widget.chart.bar')}
              onClick={() => setChartMode('bar')}
              className={`cursor-pointer rounded-md p-1 transition-colors ${
                chartMode === 'bar'
                  ? 'bg-zv-raised text-zv-primary shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconChartBar size={12} />
            </button>
            <button
              type="button"
              data-testid="prism-chart-mode-line"
              aria-label={t('prism.widget.chart.line')}
              aria-pressed={chartMode === 'line'}
              title={t('prism.widget.chart.line')}
              onClick={() => setChartMode('line')}
              className={`cursor-pointer rounded-md p-1 transition-colors ${
                chartMode === 'line'
                  ? 'bg-zv-raised text-zv-primary shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconChartLine size={12} />
            </button>
          </div>
          <button
            type="button"
            data-testid="prism-chart-expand"
            onClick={() => openWidgetInRail(widget.id)}
            title={t('prism.widget.openInSidePanel')}
            aria-label={t('prism.widget.openInSidePanel')}
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconArrowsMaximize size={13} />
          </button>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="py-6 text-center text-[12px] text-zv-muted">
          {t('prism.widget.empty.chart')}
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          role="img"
          aria-label={widget.title}
          onClick={() => openWidgetInRail(widget.id)}
          className="h-44 w-full cursor-pointer select-none overflow-visible"
        >
          <defs>
            <linearGradient id={`zvChartArea-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-zv-accent)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--color-zv-accent)" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={`zvChartBar-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-zv-accent)" stopOpacity="0.95" />
              <stop offset="100%" stopColor="var(--color-zv-accent)" stopOpacity="0.45" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((ratio) => {
            const value = minValue + ratio * valueSpan;
            const y = yOf(value);
            return (
              <g key={ratio}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={SVG_WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke="var(--color-zv-line)"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="var(--color-zv-muted)"
                  fontSize="9.5"
                  fontFamily="monospace"
                >
                  {formatTick(value)}
                </text>
              </g>
            );
          })}

          {chartMode === 'bar' ? (
            points.map((point, index) => {
              const isHovered = hoveredIndex === index;
              const barTop = Math.min(point.y, baselineY);
              const barHeight = Math.max(2, Math.abs(baselineY - point.y));
              return (
                <g
                  key={`${point.label}-${index}`}
                  onMouseEnter={() => setHoveredIndex(index)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={point.x - barWidth / 2}
                    y={barTop}
                    width={barWidth}
                    height={barHeight}
                    rx="5"
                    fill={`url(#zvChartBar-${gradientId})`}
                    opacity={hoveredIndex === null || isHovered ? 1 : 0.48}
                  />
                  <text
                    x={point.x}
                    y={Math.max(10, barTop - 5)}
                    textAnchor="middle"
                    fill={isHovered ? 'var(--color-zv-primary)' : 'var(--color-zv-muted)'}
                    fontSize="9.5"
                    fontFamily="monospace"
                    fontWeight={isHovered ? '700' : '500'}
                  >
                    {point.value}
                  </text>
                  <text
                    x={point.x}
                    y={SVG_HEIGHT - 6}
                    textAnchor="middle"
                    fill={isHovered ? 'var(--color-zv-primary)' : 'var(--color-zv-muted)'}
                    fontSize="10"
                  >
                    {point.label}
                  </text>
                </g>
              );
            })
          ) : (
            <g>
              <path d={areaPath} fill={`url(#zvChartArea-${gradientId})`} />
              <path
                d={linePath}
                fill="none"
                stroke="var(--color-zv-accent)"
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {points.map((point, index) => {
                const isHovered = hoveredIndex === index;
                return (
                  <g
                    key={`${point.label}-${index}`}
                    onMouseEnter={() => setHoveredIndex(index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={isHovered ? 5 : 3.5}
                      fill="var(--color-zv-canvas)"
                      stroke="var(--color-zv-accent)"
                      strokeWidth="2"
                    />
                    <text
                      x={point.x}
                      y={Math.max(10, point.y - 8)}
                      textAnchor="middle"
                      fill={isHovered ? 'var(--color-zv-primary)' : 'var(--color-zv-muted)'}
                      fontSize="9.5"
                      fontFamily="monospace"
                      fontWeight={isHovered ? '700' : '500'}
                    >
                      {point.value}
                    </text>
                    <text
                      x={point.x}
                      y={SVG_HEIGHT - 6}
                      textAnchor="middle"
                      fill={isHovered ? 'var(--color-zv-primary)' : 'var(--color-zv-muted)'}
                      fontSize="10"
                    >
                      {point.label}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
        </svg>
      )}
    </div>
  );
};
