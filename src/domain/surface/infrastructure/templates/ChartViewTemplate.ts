import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../application/contracts/IPrismTemplateRepository.js';
import {
  escapeHtml,
  getBasePrismStyles,
  resolveSizeHeight,
  safeJsonScript,
} from './templateUtils.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const chartDatasetSchema = z.object({
  label: z.string().trim().min(1, "Dataset label is required"),
  data: z.array(z.number()),
  color: z.string().optional(),
  backgroundColor: z.string().optional(),
  borderColor: z.string().optional(),
});

export const chartViewPropsSchema = z.object({
  chartType: z
    .enum(['line', 'bar', 'doughnut', 'pie', 'radar', 'area'])
    .optional()
    .default('bar'),
  labels: z.array(z.string()).min(1, "At least one label is required"),
  datasets: z.array(chartDatasetSchema).min(1, "At least one dataset is required"),
  subtitle: z.string().optional(),
  height: z.number().optional().default(260),
  showLegend: z.boolean().optional().default(true),
  yAxisLabel: z.string().optional(),
});

export type ChartViewProps = z.infer<typeof chartViewPropsSchema>;

export class ChartViewTemplate implements PrismTemplateDescriptor<ChartViewProps> {
  public readonly id = 'chart-view';
  public readonly name = 'Chart View';
  public readonly description =
    'Renders lightweight, high-performance Canvas 2D vector charts (bars, lines, doughnut, area) with responsive tooltips.';
  public readonly category = 'visualization' as const;
  public readonly schema = chartViewPropsSchema;
  public readonly supportedChannels = [
    'web',
    'desktop',
    'cli',
    CHANNEL_IDS.telegram,
    CHANNEL_IDS.discord,
    'whatsapp',
  ] as const;
  public readonly defaultSize: PrismWidgetSize = 'expanded';
  public readonly promptSignature =
    '{ chartType: "line"|"bar"|"doughnut"|"pie"|"radar"|"area", labels: string[], datasets: Array<{ label: string, data: number[], color?: string }>, subtitle?: string, showLegend?: boolean }';

  public expand(input: {
    readonly title: string;
    readonly size?: PrismWidgetSize;
    readonly props: ChartViewProps;
  }): PrismTemplateExpansionResult {
    const validated = this.schema.parse(input.props);
    const size = input.size ?? this.defaultSize;
    const initialHeight = resolveSizeHeight(size, 340);
    const canvasHeight = validated.height ?? 240;

    const legendHtml = validated.showLegend
      ? `<div class="prism-chart-legend" id="legend"></div>`
      : '';

    const subtitleHtml = validated.subtitle
      ? `<span class="prism-subtitle">${escapeHtml(validated.subtitle)}</span>`
      : '';

    const html = `
      <div class="prism-container prism-chart-container">
        <div class="prism-header">
          <div>
            <div class="prism-title">${escapeHtml(input.title || 'Chart Visualization')}</div>
            ${subtitleHtml}
          </div>
          <span class="prism-badge prism-badge-info">${escapeHtml(validated.chartType.toUpperCase())}</span>
        </div>
        <div class="prism-chart-canvas-wrap">
          <canvas id="prismCanvas"></canvas>
          <div id="chartTooltip" class="prism-chart-tooltip" style="display: none;"></div>
        </div>
        ${legendHtml}
      </div>
    `.trim();

    const css = `
      ${getBasePrismStyles()}

      .prism-chart-container {
        padding: 14px;
        gap: 12px;
      }

      .prism-chart-canvas-wrap {
        position: relative;
        width: 100%;
        height: ${canvasHeight}px;
      }

      #prismCanvas {
        width: 100%;
        height: 100%;
        display: block;
      }

      .prism-chart-tooltip {
        position: absolute;
        pointer-events: none;
        background: rgba(22, 29, 39, 0.95);
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 6px;
        padding: 5px 9px;
        font-size: 11px;
        color: var(--prism-text);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
        transform: translate(-50%, -120%);
        transition: opacity 0.1s ease;
        white-space: nowrap;
        z-index: 10;
      }

      .prism-chart-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        justify-content: center;
        padding-top: 4px;
        border-top: 1px solid var(--prism-border);
      }

      .prism-legend-item {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        color: var(--prism-text-muted);
      }

      .prism-legend-color {
        width: 10px;
        height: 10px;
        border-radius: 2px;
      }
    `.trim();

    const configData = {
      chartType: validated.chartType,
      labels: validated.labels,
      datasets: validated.datasets,
      palette: [
        '#388bfd',
        '#3fb950',
        '#d29922',
        '#f85149',
        '#a371f7',
        '#56d4dd',
        '#ff7b72',
      ],
    };

    const jsFunctions = `
      function initPrismChart(config) {
        const canvas = document.getElementById('prismCanvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const tooltip = document.getElementById('chartTooltip');
        const legend = document.getElementById('legend');

        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.scale(dpr, dpr);

        const width = rect.width;
        const height = rect.height;
        const padLeft = 45;
        const padRight = 15;
        const padTop = 15;
        const padBottom = 30;

        const chartW = width - padLeft - padRight;
        const chartH = height - padTop - padBottom;

        // Populate legend
        if (legend) {
          legend.innerHTML = config.datasets.map((ds, idx) => {
            const color = ds.color || ds.borderColor || config.palette[idx % config.palette.length];
            return '<div class="prism-legend-item"><span class="prism-legend-color" style="background:' + color + '"></span><span>' + ds.label + '</span></div>';
          }).join('');
        }

        // Calculate max value
        let maxVal = 0;
        config.datasets.forEach(ds => {
          ds.data.forEach(v => { if (v > maxVal) maxVal = v; });
        });
        if (maxVal === 0) maxVal = 1;

        if (config.chartType === 'bar') {
          const numBars = config.labels.length;
          const groupW = chartW / numBars;
          const barW = Math.max(4, (groupW * 0.7) / config.datasets.length);

          // Grid lines
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.lineWidth = 1;
          for (let step = 0; step <= 4; step++) {
            const y = padTop + chartH * (step / 4);
            ctx.beginPath();
            ctx.moveTo(padLeft, y);
            ctx.lineTo(width - padRight, y);
            ctx.stroke();

            ctx.fillStyle = '#8b949e';
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'right';
            const valLabel = Math.round(maxVal * (1 - step / 4));
            ctx.fillText(String(valLabel), padLeft - 6, y + 3);
          }

          // Draw bars
          config.labels.forEach((lbl, lIdx) => {
            config.datasets.forEach((ds, dIdx) => {
              const val = ds.data[lIdx] || 0;
              const barH = (val / maxVal) * chartH;
              const x = padLeft + lIdx * groupW + (groupW - barW * config.datasets.length) / 2 + dIdx * barW;
              const y = padTop + chartH - barH;
              const color = ds.color || ds.backgroundColor || config.palette[dIdx % config.palette.length];

              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.roundRect ? ctx.roundRect(x, y, barW, barH, [3, 3, 0, 0]) : ctx.rect(x, y, barW, barH);
              ctx.fill();
            });

            // Label
            ctx.fillStyle = '#8b949e';
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(lbl, padLeft + lIdx * groupW + groupW / 2, height - 10);
          });
        } else if (config.chartType === 'doughnut' || config.chartType === 'pie') {
          const cx = width / 2;
          const cy = height / 2;
          const radius = Math.min(width, height) / 2 - 20;
          const innerRadius = config.chartType === 'doughnut' ? radius * 0.55 : 0;

          const ds = config.datasets[0];
          const total = ds.data.reduce((a, b) => a + b, 0) || 1;
          let currentAngle = -Math.PI / 2;

          ds.data.forEach((val, idx) => {
            const sliceAngle = (val / total) * 2 * Math.PI;
            const color = config.palette[idx % config.palette.length];

            ctx.beginPath();
            ctx.arc(cx, cy, radius, currentAngle, currentAngle + sliceAngle);
            if (innerRadius > 0) {
              ctx.arc(cx, cy, innerRadius, currentAngle + sliceAngle, currentAngle, true);
            } else {
              ctx.lineTo(cx, cy);
            }
            ctx.closePath();
            ctx.fillStyle = color;
            ctx.fill();

            currentAngle += sliceAngle;
          });
        } else {
          // Line / Area fallback
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.lineWidth = 1;
          for (let step = 0; step <= 4; step++) {
            const y = padTop + chartH * (step / 4);
            ctx.beginPath();
            ctx.moveTo(padLeft, y);
            ctx.lineTo(width - padRight, y);
            ctx.stroke();

            ctx.fillStyle = '#8b949e';
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'right';
            const valLabel = Math.round(maxVal * (1 - step / 4));
            ctx.fillText(String(valLabel), padLeft - 6, y + 3);
          }

          const stepX = chartW / Math.max(1, config.labels.length - 1);
          config.datasets.forEach((ds, dIdx) => {
            const color = ds.color || ds.borderColor || config.palette[dIdx % config.palette.length];
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();

            ds.data.forEach((val, pIdx) => {
              const x = padLeft + pIdx * stepX;
              const y = padTop + chartH - (val / maxVal) * chartH;
              if (pIdx === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.stroke();

            // Points
            ctx.fillStyle = color;
            ds.data.forEach((val, pIdx) => {
              const x = padLeft + pIdx * stepX;
              const y = padTop + chartH - (val / maxVal) * chartH;
              ctx.beginPath();
              ctx.arc(x, y, 3, 0, Math.PI * 2);
              ctx.fill();
            });
          });

          // Labels
          ctx.fillStyle = '#8b949e';
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'center';
          config.labels.forEach((lbl, pIdx) => {
            const x = padLeft + pIdx * stepX;
            ctx.fillText(lbl, x, height - 10);
          });
        }
      }
    `.trim();

    const jsExpressions = [
      `initPrismChart(${safeJsonScript(configData)});`,
    ];

    return {
      templateId: this.id,
      title: input.title || 'Chart Visualization',
      size,
      html,
      css,
      jsFunctions,
      jsExpressions,
      externalScripts: [],
      initialHeight,
    };
  }

  public degradeToText(props: ChartViewProps, title?: string): string {
    const validated = this.schema.parse(props);
    const header = `[CHART: ${validated.chartType.toUpperCase()}] ${title || 'Chart'}`;
    const datasetLines = validated.datasets.map((ds) => {
      const dataPairs = validated.labels.map((lbl, idx) => `${lbl}: ${ds.data[idx] ?? 0}`).join(', ');
      return `  - ${ds.label}: [${dataPairs}]`;
    });
    return `${header}\n${datasetLines.join('\n')}`;
  }
}
