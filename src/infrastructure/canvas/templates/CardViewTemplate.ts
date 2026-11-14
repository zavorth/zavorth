import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../../domain/surface/contracts/TemplateDescriptor.js';
import { CHANNEL_IDS } from '../../../domain/channels/catalog/ChannelIdentifiers.js';

export const cardViewPropsSchema = z.object({
  title: z.string().trim().min(1, 'Title is required for card'),
  description: z.string().optional(),
  badge: z.string().optional(),
  status: z
    .enum(['success', 'warning', 'danger', 'info', 'neutral'])
    .optional()
    .default('neutral'),
  icon: z.string().optional(),
  content: z.string().default(''),
  footer: z.string().optional(),
});

export type CardViewProps = z.infer<typeof cardViewPropsSchema>;

export class CardViewTemplate implements PrismTemplateDescriptor<CardViewProps> {
  public readonly id = 'card';
  public readonly name = 'Card View';
  public readonly description =
    'Displays structured card information with an optional icon, badge, description, and footer.';
  public readonly category = 'card' as const;
  public readonly schema = cardViewPropsSchema;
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
    '{ title: string, description?: string, badge?: string, status?: "success"|"warning"|"danger"|"info"|"neutral", icon?: string, content: string, footer?: string }';

  public expand(input: {
    readonly title: string;
    readonly size?: PrismWidgetSize;
    readonly props: CardViewProps;
  }): PrismTemplateExpansionResult {
    const validated = this.schema.parse(input.props);
    const size = input.size ?? this.defaultSize;

    const badgeHtml = validated.badge
      ? `<span class="prism-badge prism-badge-${validated.status ?? 'neutral'}">${validated.badge}</span>`
      : '';
    const iconHtml = validated.icon ? `<span class="prism-card-icon">${validated.icon}</span>` : '';
    const descHtml = validated.description
      ? `<p class="prism-card-description">${validated.description}</p>`
      : '';
    const footerHtml = validated.footer
      ? `<div class="prism-card-footer">${validated.footer}</div>`
      : '';

    const html = `
      <div class="prism-container prism-card-container">
        <div class="prism-card-header">
          <div class="prism-card-title-group">
            ${iconHtml}
            <h3 class="prism-card-title">${validated.title}</h3>
          </div>
          ${badgeHtml}
        </div>
        ${descHtml}
        <div class="prism-card-body">
          ${validated.content}
        </div>
        ${footerHtml}
      </div>
    `.trim();

    const css = `
      :root {
        --prism-bg: rgba(255, 255, 255, 0.05);
        --prism-border: rgba(255, 255, 255, 0.1);
        --prism-text: #e2e8f0;
        --prism-muted: #94a3b8;
      }
      .prism-card-container {
        padding: 16px;
        background: var(--prism-bg);
        border: 1px solid var(--prism-border);
        border-radius: 12px;
        font-family: system-ui, -apple-system, sans-serif;
        color: var(--prism-text);
      }
      .prism-card-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 8px;
      }
      .prism-card-title-group {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .prism-card-title {
        margin: 0;
        font-size: 1.1rem;
        font-weight: 600;
      }
      .prism-card-description {
        margin: 0 0 12px 0;
        font-size: 0.875rem;
        color: var(--prism-muted);
      }
      .prism-card-body {
        margin-bottom: 8px;
        font-size: 0.95rem;
        line-height: 1.5;
      }
      .prism-card-footer {
        padding-top: 8px;
        border-top: 1px solid var(--prism-border);
        font-size: 0.8rem;
        color: var(--prism-muted);
      }
      .prism-badge {
        padding: 2px 8px;
        border-radius: 9999px;
        font-size: 0.75rem;
        font-weight: 600;
      }
      .prism-badge-success { background: rgba(34, 197, 94, 0.2); color: #4ade80; }
      .prism-badge-warning { background: rgba(234, 179, 8, 0.2); color: #facc15; }
      .prism-badge-danger { background: rgba(239, 68, 68, 0.2); color: #f87171; }
      .prism-badge-info { background: rgba(59, 130, 246, 0.2); color: #60a5fa; }
      .prism-badge-neutral { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; }
    `.trim();

    return {
      templateId: this.id,
      title: input.title,
      size,
      html,
      css,
      jsFunctions: '',
      jsExpressions: [],
      externalScripts: [],
      initialHeight: 180,
    };
  }

  public degradeToText(props: CardViewProps, title?: string): string {
    const lines = [`[CARD] ${title || props.title}`];
    if (props.description) lines.push(props.description);
    if (props.badge) lines.push(`[${props.badge}]`);
    if (props.content) lines.push(props.content);
    if (props.footer) lines.push(`-- ${props.footer}`);
    return lines.join('\n');
  }
}
