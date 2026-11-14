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

export const timelineItemSchema = z.object({
  id: z.string().trim().min(1, "Timeline item ID is required"),
  title: z.string().trim().min(1, "Timeline item title is required"),
  description: z.string().optional(),
  timestamp: z.string().optional(),
  status: z
    .enum(['completed', 'in_progress', 'pending', 'failed'])
    .optional()
    .default('pending'),
  tags: z.array(z.string()).optional(),
  actor: z.string().optional(),
});

export const timelineViewPropsSchema = z.object({
  items: z.array(timelineItemSchema).min(1, "At least one timeline item is required"),
  dense: z.boolean().optional().default(false),
});

export type TimelineViewProps = z.infer<typeof timelineViewPropsSchema>;

export class TimelineViewTemplate
  implements PrismTemplateDescriptor<TimelineViewProps> {
  public readonly id = 'timeline-view';
  public readonly name = 'Timeline View';
  public readonly description =
    'Displays an ordered sequence of events, tasks, or milestones with status indicators and temporal progress.';
  public readonly category = 'temporal' as const;
  public readonly schema = timelineViewPropsSchema;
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
    '{ items: Array<{ id: string, title: string, status?: "completed"|"in_progress"|"pending"|"failed", timestamp?: string, description?: string, tags?: string[] }>, dense?: boolean }';

  public expand(input: {
    readonly title: string;
    readonly size?: PrismWidgetSize;
    readonly props: TimelineViewProps;
  }): PrismTemplateExpansionResult {
    const validated = this.schema.parse(input.props);
    const size = input.size ?? this.defaultSize;
    const initialHeight = resolveSizeHeight(size, 340);

    const itemsHtml = validated.items
      .map((item, idx) => {
        let statusIcon = '○';
        let statusClass = 'prism-status-pending';
        let statusBadgeClass = 'prism-badge-neutral';

        if (item.status === 'completed') {
          statusIcon = '✓';
          statusClass = 'prism-status-completed';
          statusBadgeClass = 'prism-badge-success';
        } else if (item.status === 'in_progress') {
          statusIcon = '●';
          statusClass = 'prism-status-in-progress';
          statusBadgeClass = 'prism-badge-info';
        } else if (item.status === 'failed') {
          statusIcon = '✕';
          statusClass = 'prism-status-failed';
          statusBadgeClass = 'prism-badge-danger';
        }

        const tagsHtml = (item.tags || [])
          .map((t) => `<span class="prism-timeline-tag">${escapeHtml(t)}</span>`)
          .join('');

        const descHtml = item.description
          ? `<div class="prism-timeline-desc">${escapeHtml(item.description)}</div>`
          : '';

        const timeHtml = item.timestamp
          ? `<span class="prism-timeline-time">${escapeHtml(item.timestamp)}</span>`
          : '';

        const isLast = idx === validated.items.length - 1;

        return `
          <div class="prism-timeline-item ${isLast ? 'prism-timeline-last' : ''}">
            <div class="prism-timeline-rail">
              <div class="prism-timeline-node ${statusClass}">
                ${statusIcon}
              </div>
              ${!isLast ? '<div class="prism-timeline-line"></div>' : ''}
            </div>
            <div class="prism-timeline-content">
              <div class="prism-timeline-header">
                <span class="prism-timeline-title">${escapeHtml(item.title)}</span>
                <div class="prism-timeline-meta">
                  ${timeHtml}
                  <span class="prism-badge ${statusBadgeClass}">${escapeHtml((item.status || 'pending').toUpperCase())}</span>
                </div>
              </div>
              ${descHtml}
              ${tagsHtml ? `<div class="prism-timeline-tags">${tagsHtml}</div>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    const html = `
      <div class="prism-container prism-timeline-container">
        <div class="prism-header">
          <div class="prism-title">${escapeHtml(input.title || 'Timeline')}</div>
          <span class="prism-badge prism-badge-neutral">${validated.items.length} steps</span>
        </div>
        <div class="prism-timeline-track">
          ${itemsHtml}
        </div>
      </div>
    `.trim();

    const css = `
      ${getBasePrismStyles()}

      .prism-timeline-container {
        padding: 14px;
        gap: 12px;
      }

      .prism-timeline-track {
        display: flex;
        flex-direction: column;
        position: relative;
      }

      .prism-timeline-item {
        display: flex;
        gap: 12px;
        position: relative;
        padding-bottom: 16px;
      }

      .prism-timeline-last {
        padding-bottom: 0;
      }

      .prism-timeline-rail {
        display: flex;
        flex-direction: column;
        align-items: center;
        width: 22px;
        flex-shrink: 0;
      }

      .prism-timeline-node {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 11px;
        font-weight: 700;
        z-index: 2;
        border: 2px solid var(--prism-border);
        background: var(--prism-surface);
      }

      .prism-status-completed {
        background: #238636;
        color: #ffffff;
        border-color: #2ea043;
      }

      .prism-status-in-progress {
        background: #1f6feb;
        color: #ffffff;
        border-color: #388bfd;
        animation: prismPulse 1.8s infinite;
      }

      .prism-status-failed {
        background: #da3633;
        color: #ffffff;
        border-color: #f85149;
      }

      .prism-status-pending {
        background: var(--prism-surface);
        color: var(--prism-text-muted);
        border-color: var(--prism-border);
      }

      @keyframes prismPulse {
        0% { box-shadow: 0 0 0 0 rgba(56, 139, 253, 0.6); }
        70% { box-shadow: 0 0 0 6px rgba(56, 139, 253, 0); }
        100% { box-shadow: 0 0 0 0 rgba(56, 139, 253, 0); }
      }

      .prism-timeline-line {
        width: 2px;
        flex-grow: 1;
        background: var(--prism-border);
        margin-top: 2px;
        margin-bottom: -2px;
      }

      .prism-timeline-content {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding-top: 1px;
      }

      .prism-timeline-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .prism-timeline-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--prism-text);
      }

      .prism-timeline-meta {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .prism-timeline-time {
        font-size: 11px;
        color: var(--prism-text-muted);
      }

      .prism-timeline-desc {
        font-size: 12px;
        color: var(--prism-text-muted);
        line-height: 1.4;
      }

      .prism-timeline-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-top: 4px;
      }

      .prism-timeline-tag {
        font-size: 10px;
        padding: 1px 6px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.05);
        color: var(--prism-text-muted);
        border: 1px solid var(--prism-border);
      }
    `.trim();

    return {
      templateId: this.id,
      title: input.title || 'Timeline',
      size,
      html,
      css,
      jsFunctions: '',
      jsExpressions: [],
      externalScripts: [],
      initialHeight,
    };
  }

  public degradeToText(props: TimelineViewProps, title?: string): string {
    const validated = this.schema.parse(props);
    const header = `[TIMELINE] ${title || 'Pipeline Timeline'}`;
    const itemLines = validated.items.map((item) => {
      const time = item.timestamp ? ` [${item.timestamp}]` : '';
      const statusMark = item.status === 'completed' ? '[✓]' : item.status === 'in_progress' ? '[●]' : item.status === 'failed' ? '[✕]' : '[○]';
      return `  ${statusMark} ${item.title}${time} - ${item.status}`;
    });
    return `${header}\n${itemLines.join('\n')}`;
  }
}
