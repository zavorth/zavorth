import type { IPrismTemplateRepository } from '../contracts/IPrismTemplateRepository.js';
import { PrismTemplateCatalog } from '../../infrastructure/templates/PrismTemplateCatalog.js';
import { isRichAppSurface } from '../surface-affordance/SurfaceCapabilityPredicates.js';
import { resolveSurfaceProfileForChannel } from '../surface-affordance/index.js';
import { resolveSurfaceAnimationCapability } from '../surface-affordance/animationCapability.js';
import { isPrismUiEnabled } from './SurfacePreferencesStore.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';
import { logger } from '../../../../logger.js';

export type DegradationKind = 'inline' | 'ascii_text' | 'image_preview' | 'concise_text';

export interface WidgetDegradationSpec {
  readonly title: string;
  readonly template?: string;
  readonly props?: unknown;
  readonly widget_code?: string;
  readonly report?: Record<string, unknown>;
  readonly widgetId?: string;
  readonly size?: string;
}

export interface ImagePreviewDirective {
  readonly captureTargetId: string;
  readonly placeholderAlt: string;
  readonly caption: string;
}

export interface DegradedChannelPayload {
  readonly kind: DegradationKind;
  readonly channel: string;
  readonly title: string;
  readonly text: string;
  readonly imageUrl?: string;
  readonly imageDirective?: ImagePreviewDirective;
  readonly rawSpec?: WidgetDegradationSpec;
}

export class PrismUIChannelDegradationService {
  private static instance: PrismUIChannelDegradationService | null = null;

  public constructor(
    private readonly templateRepository: IPrismTemplateRepository = PrismTemplateCatalog.getInstance(),
  ) {}

  public static getInstance(repository?: IPrismTemplateRepository): PrismUIChannelDegradationService {
    if (!PrismUIChannelDegradationService.instance) {
      PrismUIChannelDegradationService.instance = new PrismUIChannelDegradationService(
        repository ?? PrismTemplateCatalog.getInstance(),
      );
    }
    return PrismUIChannelDegradationService.instance;
  }

  public static resetInstance(): void {
    PrismUIChannelDegradationService.instance = null;
  }

  /**
   * Identifies whether a given channel renders native interactive HTML/JS widgets.
   * The answer comes from the central surface capability registry (rich app
   * affordances), never from a channel name list, so any surface — present or
   * future — is answered by what it declares it can do.
   */
  public supportsInteractive(channel: string): boolean {
    if (!isPrismUiEnabled()) {
      return false;
    }
    const profile = resolveSurfaceProfileForChannel(channel);
    return isRichAppSurface(profile);
  }

  /** Whether the surface declares entrance motion, from the central registry. */
  public supportsAnimatedEntrance(channel: string): boolean {
    return resolveSurfaceAnimationCapability(channel).animatedEntrance;
  }

  /**
   * Degrades a widget specification into an optimal channel-specific payload.
   */
  public degradeWidget(channel: string, spec: WidgetDegradationSpec): DegradedChannelPayload {
    const normalizedChannel = String(channel || 'web').toLowerCase().trim();
    const title = spec.title || 'Dynamic Widget';
    const widgetId = spec.widgetId || `widget_${Date.now()}`;

    // 1. Web & Desktop: Native full interactive rendering without degradation
    if (this.supportsInteractive(normalizedChannel)) {
      return {
        kind: 'inline',
        channel: normalizedChannel,
        title,
        text: '',
        rawSpec: spec,
      };
    }

    // 2. Resolve textual representation using templates or fallback extraction
    const textRepresentation = this.resolveTextRepresentation(spec);

    // 3. CLI: Full ASCII / Markdown text tables and metric indicators
    if (normalizedChannel === 'cli') {
      return {
        kind: 'ascii_text',
        channel: 'cli',
        title,
        text: textRepresentation,
      };
    }

    // 4. Telegram / Discord / Slack: Rich preview directive + screenshot metadata
    if (
      normalizedChannel === CHANNEL_IDS.telegram ||
      normalizedChannel === CHANNEL_IDS.discord ||
      normalizedChannel === 'slack'
    ) {
      return {
        kind: 'image_preview',
        channel: normalizedChannel,
        title,
        text: textRepresentation,
        imageDirective: {
          captureTargetId: widgetId,
          placeholderAlt: `${title} preview`,
          caption: `[${title}] Preview generated for ${normalizedChannel.toUpperCase()}`,
        },
      };
    }

    // 5. WhatsApp: Concise summary text with image preview directive
    if (normalizedChannel === 'whatsapp') {
      const conciseText =
        textRepresentation.length > 300
          ? `${textRepresentation.slice(0, 300)}...\n[View in Web for full interactive experience]`
          : textRepresentation;

      return {
        kind: 'concise_text',
        channel: 'whatsapp',
        title,
        text: conciseText,
        imageDirective: {
          captureTargetId: widgetId,
          placeholderAlt: `${title} preview`,
          caption: `[${title}]`,
        },
      };
    }

    // 6. Generic Fallback: Textual degradation
    return {
      kind: 'ascii_text',
      channel: normalizedChannel,
      title,
      text: textRepresentation,
    };
  }

  /**
   * Degrades a runtime event (e.g. agent.widget.stream or agent.widget.state_changed) for a channel.
   */
  public degradeEvent(
    channel: string,
    event: { type: string; payload?: Record<string, unknown> },
  ): DegradedChannelPayload | null {
    if (!event.payload) return null;

    if (
      event.type === 'agent.widget.stream' ||
      event.type === 'agent.widget.rendered' ||
      event.type === 'agent.widget.state_changed'
    ) {
      const p = event.payload;
      const spec: WidgetDegradationSpec = {
        title: typeof p.title === 'string' ? p.title : 'Dynamic Widget',
        template: typeof p.template === 'string' ? p.template : undefined,
        props: p.props,
        widget_code: typeof p.widgetCode === 'string' ? p.widgetCode : undefined,
        report: typeof p.report === 'object' && p.report !== null ? (p.report as Record<string, unknown>) : undefined,
        widgetId: typeof p.widgetId === 'string' ? p.widgetId : undefined,
      };

      return this.degradeWidget(channel, spec);
    }

    return null;
  }

  private resolveTextRepresentation(spec: WidgetDegradationSpec): string {
    const title = spec.title || 'Dynamic Widget';

    if (spec.template && this.templateRepository.hasTemplate(spec.template)) {
      try {
        return this.templateRepository.degradeToText(spec.template, spec.props, title);
      } catch (error) { logger.debug('Fallback to generic summary below', error); }
    }

    if (spec.report && Object.keys(spec.report).length > 0) {
      const lines = [`[REPORT] ${title}`];
      for (const [key, value] of Object.entries(spec.report)) {
        lines.push(`- ${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`);
      }
      return lines.join('\n');
    }

    if (spec.widget_code) {
      const stripped = spec.widget_code
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (stripped.length > 0) {
        return `[WIDGET] ${title}\n${stripped.slice(0, 500)}`;
      }
    }

    return `[WIDGET] ${title} (Interactive visual content)`;
  }
}
