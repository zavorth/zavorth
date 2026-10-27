/**
 * Widget stream render service — the last engine mile between a streamed
 * widget and a surface that can paint it.
 *
 * The producers (`zavorth_show_widget`, the progressive painter) emit ordered
 * chunks. This service assembles them into a finished, renderable payload and
 * makes the channel decision through the central capability system:
 *
 *  - On a surface that renders, it emits `agent.widget.render` carrying the
 *    complete sandbox payload (html, css, scripts, height, motion policy, CSP).
 *    A client only mounts what it is handed.
 *  - On a surface that cannot, it degrades to text through the channel
 *    degradation engine and carries that instead. A plain surface never
 *    receives markup it cannot show.
 *
 * Reconciliation: progressive chunks build a live preview; the tool's own
 * final emission is authoritative and replaces it.
 *
 * Nothing here re-emits `agent.widget.stream`, so there is no feedback loop.
 */

import { logger } from '../../../../logger.js';
import type { WidgetSpecification, WidgetCspPolicy } from '../../contracts/DynamicWidgetContract.js';
import type { PrismChannelTarget } from '../contracts/IPrismTemplateRepository.js';
import { PrismUIChannelDegradationService } from './PrismUIChannelDegradationService.js';
import { resolveSurfaceAnimationCapability } from '../surface-affordance/animationCapability.js';

export type WidgetStreamChunk = {
  widgetId: string;
  progressive?: boolean;
  title?: string;
  template?: string;
  motion?: Record<string, unknown>;
  initialHeight?: number;
  placeholderMessages?: readonly string[];
  css?: string;
  html?: string;
  jsFunctions?: string;
  jsExpressions?: string;
  externalScripts?: readonly string[];
  netOrigins?: readonly string[];
  pin?: boolean;
  report?: Record<string, unknown>;
};

export type WidgetRenderPayload =
  | {
      readonly mode: 'interactive';
      readonly widgetId: string;
      readonly title: string;
      readonly spec: WidgetSpecification;
      readonly sandbox: {
        readonly html: string;
        readonly css: string;
        readonly jsFunctions: string;
        readonly jsExpressions: string;
        readonly initialHeight: number;
        readonly motion: {
          token: string;
          durationMs: number;
          easing: string;
          staggerMs?: number;
          reason?: string;
        };
      };
      readonly csp: WidgetCspPolicy;
      readonly externalScripts: readonly string[];
      readonly pin: boolean;
    }
  | {
      readonly mode: 'text';
      readonly widgetId: string;
      readonly title: string;
      readonly text: string;
      readonly reason: string;
    };

/** Emit-only bus contract, structurally matching the agent run event bus. */
export interface WidgetRenderBus {
  emit(type: string, payload?: Record<string, unknown>): void | Promise<void>;
}

const DEFAULT_HEIGHT = 320;

export class WidgetStreamRenderService {
  /** widgetId -> latest renderable state. */
  private readonly pending = new Map<string, WidgetStreamChunk>();
  private readonly rendered = new Set<string>();

  public constructor(private readonly bus: WidgetRenderBus | null) {}

  /** Observes one streamed chunk. Returns true when it belongs to a widget. */
  public observe(chunk: WidgetStreamChunk): boolean {
    if (!chunk || typeof chunk.widgetId !== 'string' || !chunk.widgetId) return false;
    const previous = this.pending.get(chunk.widgetId);
    this.pending.set(chunk.widgetId, mergeChunk(previous, chunk));
    return true;
  }

  /**
   * Produces the renderable payload for a widget. Progressive (preview) chunks
   * publish as previews; the tool's authoritative emission publishes once and
   * closes the widget.
   */
  public async render(
    widgetId: string,
    channel?: PrismChannelTarget | string | null,
    sessionId?: string | null,
  ): Promise<WidgetRenderPayload | null> {
    const chunk = this.pending.get(widgetId);
    if (!chunk) return null;

    const title = chunk.title || 'Widget';
    const final = chunk.progressive !== true;
    const alreadyFinal = this.rendered.has(widgetId);
    if (final && alreadyFinal) return null;

    const payload = this.buildPayload(chunk, title, channel);
    if (final) {
      this.rendered.add(widgetId);
      this.pending.delete(widgetId);
    }
    await this.publish(widgetId, payload, channel, final, sessionId);
    return payload;
  }

  /** Renders every pending widget for a channel and returns the payloads. */
  public async renderAll(channel?: PrismChannelTarget | string | null): Promise<WidgetRenderPayload[]> {
    const payloads: WidgetRenderPayload[] = [];
    for (const widgetId of Array.from(this.pending.keys())) {
      const payload = await this.render(widgetId, channel);
      if (payload) payloads.push(payload);
    }
    return payloads;
  }

  /**
   * Degrades a renderable payload into what a concrete channel can show,
   * through the central channel degradation engine. Returns the payload
   * unchanged when the channel renders interactively.
   */
  public degradeForChannel(
    payload: WidgetRenderPayload,
    channel: string,
  ): WidgetRenderPayload {
    if (payload.mode !== 'interactive') return payload;
    const degradation = PrismUIChannelDegradationService.getInstance();
    if (degradation.supportsInteractive(channel)) return payload;

    const degraded = degradation.degradeWidget(channel, {
      title: payload.title,
      widgetId: payload.widgetId,
      widget_code: payload.sandbox.html,
    });
    return {
      mode: 'text',
      widgetId: payload.widgetId,
      title: payload.title,
      text: degraded.text,
      reason: `Channel "${channel}" renders text only; the widget was degraded to its text form.`,
    };
  }

  private buildPayload(
    chunk: WidgetStreamChunk,
    title: string,
    channel?: PrismChannelTarget | string | null,
  ): WidgetRenderPayload {
    const animation = resolveSurfaceAnimationCapability(channel ?? null);
    const motionToken = typeof chunk.motion?.token === 'string' ? chunk.motion.token : 'none';
    const durationMs = typeof chunk.motion?.durationMs === 'number' ? chunk.motion.durationMs : 0;
    const easing = typeof chunk.motion?.easing === 'string' ? chunk.motion.easing : 'standard';
    const staggerMs = typeof chunk.motion?.staggerMs === 'number' ? chunk.motion.staggerMs : undefined;
    const animated = animation.animatedEntrance && motionToken !== 'none';

    const sandbox = {
      html: chunk.html ?? '',
      css: chunk.css ?? '',
      jsFunctions: chunk.jsFunctions ?? '',
      jsExpressions: chunk.jsExpressions ?? '',
      initialHeight: chunk.initialHeight ?? DEFAULT_HEIGHT,
      motion: animated
        ? { token: motionToken, durationMs, easing, staggerMs }
        : {
            token: 'none',
            durationMs: 0,
            easing,
            reason: animation.animatedEntrance
              ? 'No motion requested.'
              : 'The surface does not declare the animated entrance affordance; the entrance is static.',
          },
    };

    const spec: WidgetSpecification = {
      template: (chunk.template as WidgetSpecification['template']) || 'html5-micro',
      code: sandbox.html,
      title,
      size: 'md',
      pinToDashboard: chunk.pin === true,
    };

    return {
      mode: 'interactive',
      widgetId: chunk.widgetId,
      title,
      spec,
      sandbox,
      csp: buildCsp(chunk),
      externalScripts: [...(chunk.externalScripts ?? [])],
      pin: chunk.pin === true,
    };
  }

  private async publish(
    widgetId: string,
    payload: WidgetRenderPayload,
    channel: PrismChannelTarget | string | null | undefined,
    final: boolean = false,
    sessionId?: string | null,
  ): Promise<void> {
    if (!this.bus) return;
    try {
      await this.bus.emit('agent.widget.render', {
        widgetId,
        payload,
        channel: channel ?? null,
        final,
        sessionId: sessionId ?? null,
      });
    } catch (error: unknown) {
      logger.warn('[WidgetStreamRenderService] Failed to publish render payload', {
        widgetId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

function mergeChunk(previous: WidgetStreamChunk | undefined, next: WidgetStreamChunk): WidgetStreamChunk {
  if (!previous) return { ...next };
  return {
    ...previous,
    ...next,
    // Channels accumulate: a later chunk that omits a channel keeps the earlier content.
    css: next.css ?? previous.css,
    html: next.html ?? previous.html,
    jsFunctions: next.jsFunctions ?? previous.jsFunctions,
    jsExpressions: next.jsExpressions ?? previous.jsExpressions,
    externalScripts: next.externalScripts ?? previous.externalScripts,
    netOrigins: next.netOrigins ?? previous.netOrigins,
    title: next.title ?? previous.title,
    template: next.template ?? previous.template,
    pin: next.pin ?? previous.pin,
    initialHeight: next.initialHeight ?? previous.initialHeight,
    // A chunk that does not declare itself progressive is the authoritative one.
    progressive: next.progressive ?? previous.progressive,
  };
}

function buildCsp(chunk: WidgetStreamChunk): WidgetCspPolicy {
  return {
    connectOrigins: [...(chunk.netOrigins ?? [])],
    allowedCdns: [...(chunk.externalScripts ?? [])],
    allowInlineScripts: true,
  };
}
