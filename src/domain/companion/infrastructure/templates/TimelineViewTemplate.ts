import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../contracts/IPrismTemplateRepository.js';
import { escapeHtml, getBasePrismStyles, resolveSizeHeight } from '../templates/templateUtils.js';

const timelineSchema = z.object({
  steps: z.array(z.object({
    title: z.string().min(1),
    description: z.string().optional(),
    status: z.enum(['completed', 'in_progress', 'pending', 'failed']).optional(),
    timestamp: z.string().optional(),
  })).min(1),
});

type TimelineProps = z.infer<typeof timelineSchema>;

function renderHtml(title: string, props: TimelineProps, size: PrismWidgetSize): string {
  const steps = props.steps.map((step, i) => {
    const status = step.status ?? 'pending';
    const icon = status === 'completed' ? '✓' : status === 'in_progress' ? '●' : status === 'failed' ? '✗' : '○';
    const statusClass = `tl-${status}`;
    return `
    <div class="timeline-step ${statusClass}" data-step="${i}">
      <div class="timeline-rail"><span class="timeline-icon">${icon}</span></div>
      <div class="timeline-content">
        <div class="timeline-title">${escapeHtml(step.title)}</div>
        ${step.description ? `<div class="timeline-desc">${escapeHtml(step.description)}</div>` : ''}
        ${step.timestamp ? `<div class="timeline-time">${escapeHtml(step.timestamp)}</div>` : ''}
      </div>
    </div>`;
  }).join('\n');

  return `
  <style>
    ${getBasePrismStyles()}
    .timeline { display: flex; flex-direction: column; gap: 0; }
    .timeline-step { display: flex; gap: 12px; align-items: flex-start; position: relative; padding-bottom: 16px; }
    .timeline-step:last-child { padding-bottom: 0; }
    .timeline-step:not(:last-child) .timeline-rail::after { content: ''; position: absolute; left: 12px; top: 26px; bottom: 0; width: 1px; background: var(--border-subtle); }
    .timeline-rail { width: 24px; height: 24px; min-width: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; z-index: 1; }
    .tl-completed .timeline-rail { background: rgba(63,185,80,0.15); color: var(--success); }
    .tl-in_progress .timeline-rail { background: var(--accent-bg); color: var(--accent-color); animation: tl-pulse 2s ease-in-out infinite; }
    .tl-pending .timeline-rail { background: var(--bg-raised); color: var(--text-muted); }
    .tl-failed .timeline-rail { background: rgba(248,81,73,0.15); color: var(--danger); }
    @keyframes tl-pulse { 0%,100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.1); opacity: 0.7; } }
    .timeline-title { font-size: 13px; font-weight: 500; color: var(--text-primary); }
    .timeline-desc { font-size: 12px; color: var(--text-secondary); margin-top: 2px; }
    .timeline-time { font-size: 10px; color: var(--text-muted); margin-top: 2px; }
  </style>
  <div class="prism-container">
    <div class="prism-header">${escapeHtml(title)}</div>
    <div class="timeline">${steps}</div>
  </div>`;
}

function degrade(props: TimelineProps, title?: string): string {
  const header = title ? `[${title}]` : '';
  return props.steps.map((step) => {
    const icon = step.status === 'completed' ? '[✓]' : step.status === 'in_progress' ? '[●]' : step.status === 'failed' ? '[✗]' : '[○]';
    const desc = step.description ? ` — ${step.description}` : '';
    const time = step.timestamp ? ` (${step.timestamp})` : '';
    return `  ${icon} ${step.title}${desc}${time}`;
  }).join('\n').replace(/^/, `${header}\n`);
}

export const TimelineViewTemplate: PrismTemplateDescriptor<TimelineProps> = {
  id: 'timeline-view',
  name: 'Timeline View',
  description: 'Sequential timeline with status indicators, animated pulse for active steps, and optional timestamps.',
  category: 'temporal',
  schema: timelineSchema as z.ZodType<TimelineProps>,
  supportedChannels: ['web', 'desktop', 'cli', 'telegram', 'discord', 'whatsapp'],
  defaultSize: 'expanded',
  promptSignature: 'timeline-view: { steps: [{ title, description?, status? "completed"|"in_progress"|"pending"|"failed", timestamp? }] }',
  expand(input) {
    const parsed = timelineSchema.safeParse(input.props);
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
    const parsed = timelineSchema.safeParse(props);
    if (!parsed.success) return title ?? '[timeline-view]';
    return degrade(parsed.data, title);
  },
};
