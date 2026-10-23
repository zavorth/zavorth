import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../contracts/IPrismTemplateRepository.js';
import { escapeHtml, getBasePrismStyles, resolveSizeHeight } from '../templates/templateUtils.js';

const metricCardSchema = z.object({
  items: z.array(z.object({
    label: z.string().min(1),
    value: z.string(),
    trend: z.string().optional(),
    trendDirection: z.enum(['up', 'down', 'neutral']).optional(),
    badge: z.string().optional(),
    subtitle: z.string().optional(),
  })).min(1),
});

type MetricCardProps = z.infer<typeof metricCardSchema>;

function renderHtml(title: string, props: MetricCardProps, size: PrismWidgetSize): string {
  const cards = props.items.map((item) => {
    const trendColor = item.trendDirection === 'up' ? 'var(--success)' : item.trendDirection === 'down' ? 'var(--danger)' : 'var(--text-secondary)';
    const trendIcon = item.trendDirection === 'up' ? '↑' : item.trendDirection === 'down' ? '↓' : '';
    return `
    <div class="metric-card">
      ${item.badge ? `<span class="metric-badge badge-${escapeHtml(item.badge)}">${escapeHtml(item.badge)}</span>` : ''}
      <div class="metric-label">${escapeHtml(item.label)}</div>
      <div class="metric-value">${escapeHtml(item.value)}${item.trend ? `<span class="metric-trend" style="color:${trendColor}">${trendIcon} ${escapeHtml(item.trend)}</span>` : ''}</div>
      ${item.subtitle ? `<div class="metric-subtitle">${escapeHtml(item.subtitle)}</div>` : ''}
    </div>`;
  }).join('\n');

  const cols = props.items.length === 1 ? '1fr' : props.items.length === 2 ? '1fr 1fr' : props.items.length <= 4 ? 'repeat(auto-fill, minmax(140px, 1fr))' : 'repeat(auto-fill, minmax(180px, 1fr))';

  return `
  <style>
    ${getBasePrismStyles()}
    .metric-grid { display: grid; grid-template-columns: ${cols}; gap: 12px; }
    .metric-card { background: var(--bg-raised); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 4px; position: relative; }
    .metric-label { font-size: 12px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.4px; }
    .metric-value { font-size: 28px; font-weight: 700; color: var(--text-primary); font-variant-numeric: tabular-nums; display: flex; align-items: baseline; gap: 8px; }
    .metric-trend { font-size: 14px; font-weight: 500; }
    .metric-subtitle { font-size: 11px; color: var(--text-muted); }
    .metric-badge { position: absolute; top: 8px; right: 8px; font-size: 10px; font-weight: 600; padding: 2px 8px; border-radius: 10px; text-transform: uppercase; }
    .badge-success { background: rgba(63,185,80,0.15); color: var(--success); }
    .badge-warning { background: rgba(210,153,34,0.15); color: var(--warning); }
    .badge-danger { background: rgba(248,81,73,0.15); color: var(--danger); }
    .badge-info { background: var(--accent-bg); color: var(--accent-color); }
  </style>
  <div class="prism-container">
    <div class="prism-header">${escapeHtml(title)}</div>
    <div class="metric-grid">${cards}</div>
  </div>`;
}

function degrade(props: MetricCardProps, title?: string): string {
  const header = title ? `[${title}]` : '';
  return props.items.map((item) => {
    const trend = item.trend ? ` (${item.trendDirection === 'down' ? '↓' : item.trendDirection === 'up' ? '↑' : '→'}${item.trend})` : '';
    const badge = item.badge ? ` [${item.badge}]` : '';
    return `${header} ${item.label}: ${item.value}${trend}${badge}`;
  }).join('\n');
}

export const MetricCardTemplate: PrismTemplateDescriptor<MetricCardProps> = {
  id: 'metric-card',
  name: 'Metric Card',
  description: 'Displays one or more key metrics with optional trend indicator, badge, and descriptive context.',
  category: 'metric',
  schema: metricCardSchema as z.ZodType<MetricCardProps>,
  supportedChannels: ['web', 'desktop', 'cli', 'telegram', 'discord', 'whatsapp'],
  defaultSize: 'compact',
  promptSignature: 'metric-card: { items: [{ label, value, trend?, trendDirection? "up"|"down"|"neutral", badge? "success"|"warning"|"danger"|"info"|"neutral", subtitle? }] }',
  expand(input) {
    const parsed = metricCardSchema.safeParse(input.props);
    if (!parsed.success) {
      throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
    const size = input.size ?? this.defaultSize;
    return {
      templateId: this.id,
      title: input.title,
      size,
      html: renderHtml(input.title, parsed.data, size),
      css: getBasePrismStyles(),
      jsFunctions: '',
      jsExpressions: [],
      externalScripts: [],
      initialHeight: resolveSizeHeight(size),
    };
  },
  degradeToText(props, title) {
    const parsed = metricCardSchema.safeParse(props);
    if (!parsed.success) return title ?? '[metric-card]';
    return degrade(parsed.data, title);
  },
};
