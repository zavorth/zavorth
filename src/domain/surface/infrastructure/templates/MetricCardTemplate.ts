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
} from './templateUtils.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const metricCardPropsSchema = z.object({
  label: z.string().trim().min(1, "Label is required for metric-card"),
  value: z.union([z.string(), z.number()]),
  trend: z.string().optional(),
  trendDirection: z.enum(['up', 'down', 'neutral']).optional(),
  subtitle: z.string().optional(),
  badge: z.string().optional(),
  status: z
    .enum(['success', 'warning', 'danger', 'info', 'neutral'])
    .optional()
    .default('neutral'),
  icon: z.string().optional(),
});

export type MetricCardProps = z.infer<typeof metricCardPropsSchema>;

export class MetricCardTemplate implements PrismTemplateDescriptor<MetricCardProps> {
  public readonly id = 'metric-card';
  public readonly name = 'Metric Card';
  public readonly description =
    'Displays a high-impact key metric value with optional trend indicator, badge, and descriptive context.';
  public readonly category = 'metric' as const;
  public readonly schema = metricCardPropsSchema;
  public readonly supportedChannels = [
    'web',
    'desktop',
    'cli',
    CHANNEL_IDS.telegram,
    CHANNEL_IDS.discord,
    'whatsapp',
  ] as const;
  public readonly defaultSize: PrismWidgetSize = 'compact';
  public readonly promptSignature =
    '{ label: string, value: string|number, trend?: string, trendDirection?: "up"|"down"|"neutral", status?: "success"|"warning"|"danger"|"info"|"neutral", subtitle?: string, badge?: string }';

  public expand(input: {
    readonly title: string;
    readonly size?: PrismWidgetSize;
    readonly props: MetricCardProps;
  }): PrismTemplateExpansionResult {
    const validated = this.schema.parse(input.props);
    const size = input.size ?? this.defaultSize;
    const initialHeight = resolveSizeHeight(size, 170);

    const statusClass = `prism-badge-${validated.status ?? 'neutral'}`;
    const badgeHtml = validated.badge
      ? `<span class="prism-badge ${statusClass}">${escapeHtml(validated.badge)}</span>`
      : '';

    let trendIcon = '';
    let trendClass = 'prism-trend-neutral';
    if (validated.trendDirection === 'up') {
      trendIcon = '↑';
      trendClass = 'prism-trend-up';
    } else if (validated.trendDirection === 'down') {
      trendIcon = '↓';
      trendClass = 'prism-trend-down';
    }

    const trendHtml = validated.trend
      ? `<div class="prism-metric-trend ${trendClass}">
           <span class="prism-trend-arrow">${trendIcon}</span>
           <span>${escapeHtml(validated.trend)}</span>
         </div>`
      : '';

    const subtitleHtml = validated.subtitle
      ? `<div class="prism-metric-subtitle">${escapeHtml(validated.subtitle)}</div>`
      : '';

    const html = `
      <div class="prism-container prism-metric-container">
        <div class="prism-metric-top">
          <span class="prism-metric-label">${escapeHtml(validated.label)}</span>
          ${badgeHtml}
        </div>
        <div class="prism-metric-value-row">
          <div class="prism-metric-value">${escapeHtml(validated.value)}</div>
          ${trendHtml}
        </div>
        ${subtitleHtml}
      </div>
    `.trim();

    const css = `
      ${getBasePrismStyles()}

      .prism-metric-container {
        padding: 16px;
        gap: 8px;
      }

      .prism-metric-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .prism-metric-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--prism-text-muted);
        text-transform: uppercase;
        letter-spacing: 0.5px;
      }

      .prism-metric-value-row {
        display: flex;
        align-items: baseline;
        gap: 12px;
        flex-wrap: wrap;
      }

      .prism-metric-value {
        font-size: 32px;
        font-weight: 700;
        letter-spacing: -1px;
        line-height: 1.1;
        font-variant-numeric: tabular-nums;
        color: var(--prism-text);
      }

      .prism-metric-trend {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        font-size: 12px;
        font-weight: 600;
      }

      .prism-trend-up {
        color: #3fb950;
      }

      .prism-trend-down {
        color: #f85149;
      }

      .prism-trend-neutral {
        color: var(--prism-text-muted);
      }

      .prism-metric-subtitle {
        font-size: 12px;
        color: var(--prism-text-muted);
        margin-top: 2px;
      }
    `.trim();

    return {
      templateId: this.id,
      title: input.title || validated.label,
      size,
      html,
      css,
      jsFunctions: '',
      jsExpressions: [],
      externalScripts: [],
      initialHeight,
    };
  }

  public degradeToText(props: MetricCardProps, title?: string): string {
    const validated = this.schema.parse(props);
    const trendPart = validated.trend ? ` (${validated.trend})` : '';
    const badgePart = validated.badge ? ` [${validated.badge}]` : '';
    const subtitlePart = validated.subtitle ? ` - ${validated.subtitle}` : '';
    return `[METRIC] ${title || validated.label}: ${validated.value}${trendPart}${badgePart}${subtitlePart}`;
  }
}
