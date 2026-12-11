/**
 * Progressive widget painter — paints a generated surface while the model is
 * still writing it.
 *
 * The provider streams the tool call in fragments. This service accumulates
 * the fragments per tool call, and as soon as the call is known to be a
 * registered paint tool it announces the placeholder and then streams the
 * CSS, HTML, and script channels as they become readable. The tool's own
 * final emission stays authoritative and reconciles the preview.
 *
 * Design rules:
 *  - Only registered paint tools are painted; every other tool costs nothing.
 *  - A channel is emitted only when its content changed, so a burst of
 *    fragments does not become a burst of events.
 *  - Nothing here throws: a malformed fragment pauses painting and the final
 *    tool execution paints the complete surface.
 */

import { logger } from '../../../../logger.js';
import {
  decomposePartialWidgetMarkup,
  extractPartialStringField,
} from '../../../execution/infrastructure/agent/ProgressiveToolCallParser.js';
import {
  MOTION_TOKEN_POLICY,
  type MotionTokenName,
} from '../../../../contracts/surface/MotionContract.js';
import type { WidgetStreamPayload } from './ChatWidgetStreamingService.js';

/** Minimal bus surface required to publish progressive chunks. */
export interface ProgressiveWidgetBus {
  emit(event: string, payload: unknown): void | Promise<void>;
}

/** Surface context carried from the run into every painted chunk. */
export interface ProgressivePaintContext {
  readonly channel?: string | null;
  readonly sessionId?: string | null;
}

export type ProgressiveToolCallDelta = {
  readonly index: number;
  readonly id?: string;
  readonly name?: string;
  readonly argumentsDelta?: string;
};

/** Tool names whose streamed arguments are painted progressively. */
export const PROGRESSIVE_PAINT_TOOLS: ReadonlySet<string> = new Set([
  'zavorth_show_widget',
]);

/** Minimum new characters between channel emissions, to keep event volume sane. */
const CHANNEL_EMIT_THRESHOLD = 24;

type ProgressiveSession = {
  readonly widgetId: string;
  readonly toolName: string;
  accumulated: string;
  announced: boolean;
  lastEmitted: { css: number; html: number; js: number };
  lastChannels: { css: string; html: string; jsExpressions: string };
};

export class ProgressiveWidgetPainter {
  private readonly sessions = new Map<string, ProgressiveSession>();

  public constructor(private readonly bus: ProgressiveWidgetBus | null) {}

  /**
   * Observes one provider tool-call fragment. Returns true when the fragment
   * belonged to a paint tool (so callers can skip their own heavy handling).
   * Emission goes to the per-call bus when given, falling back to the bus
   * attached at construction. Emission never fails the observation. The
   * context (surface the run executes on) travels with every chunk, so the
   * render mile decides per surface instead of guessing.
   */
  public async observe(
    runId: string,
    delta: ProgressiveToolCallDelta,
    bus?: ProgressiveWidgetBus | null,
    context?: ProgressivePaintContext,
  ): Promise<boolean> {
    if (!delta || typeof delta.index !== 'number') return false;

    const key = `${runId}:${delta.index}`;
    let session = this.sessions.get(key);
    if (!session) {
      const toolName = String(delta.name ?? '').trim();
      if (!toolName || !PROGRESSIVE_PAINT_TOOLS.has(toolName)) return false;
      const widgetId = `live_${delta.id ?? `${runId}_${delta.index}`}`;
      session = {
        widgetId,
        toolName,
        accumulated: '',
        announced: false,
        lastEmitted: { css: 0, html: 0, js: 0 },
        lastChannels: { css: '', html: '', jsExpressions: '' },
      };
      this.sessions.set(key, session);
    }

    if (typeof delta.argumentsDelta === 'string') {
      session.accumulated += delta.argumentsDelta;
    }

    const target = bus ?? this.bus;
    if (!target) return true;
    await this.paintProgress(runId, session, target, context);
    return true;
  }

  /** Forgets the session for a finished tool call. */
  public finish(runId: string, index: number): void {
    this.sessions.delete(`${runId}:${index}`);
  }

  private async paintProgress(
    runId: string,
    session: ProgressiveSession,
    bus: ProgressiveWidgetBus,
    context?: ProgressivePaintContext,
  ): Promise<void> {

    try {
      const title = extractPartialStringField(session.accumulated, 'title');
      if (!session.announced && title) {
        session.announced = true;
        await this.emitChunk(bus, {
          widgetId: session.widgetId,
          motion: { token: 'none' },
          initialHeight: 320,
          placeholderMessages: ['Initializing widget environment...', 'Loading visual components...'],
        });
        logger.info?.('[ProgressiveWidgetPainter] Paint session announced', {
          runId,
          widgetId: session.widgetId,
          tool: session.toolName,
        });
      }

      const code = extractPartialStringField(session.accumulated, 'widget_code');
      if (!code || code.value.length === 0) return;

      const channels = decomposePartialWidgetMarkup(code.value);
      const motionToken = extractPartialStringField(session.accumulated, 'motion');
      const payload: {
        widgetId: string;
        initialHeight: number;
        motion?: Record<string, unknown>;
        css?: string;
        html?: string;
        jsExpressions?: string;
        placeholderMessages?: readonly string[];
      } = {
        widgetId: session.widgetId,
        initialHeight: 320,
      };

      const wantsCss =
        channels.css.length > 0 &&
        channels.css !== session.lastChannels.css &&
        channels.css.length - session.lastEmitted.css >= CHANNEL_EMIT_THRESHOLD;
      const wantsHtml =
        channels.html.length > 0 &&
        channels.html !== session.lastChannels.html &&
        channels.html.length - session.lastEmitted.html >= CHANNEL_EMIT_THRESHOLD;
      const wantsJs =
        channels.jsExpressions.length > 0 &&
        channels.jsExpressions !== session.lastChannels.jsExpressions &&
        channels.jsExpressions.length - session.lastEmitted.js >= CHANNEL_EMIT_THRESHOLD;

      const resolvedMotion: MotionTokenName = (motionToken?.value as MotionTokenName) ?? 'none';
      if (resolvedMotion !== 'none' && MOTION_TOKEN_POLICY[resolvedMotion]) {
        payload.motion = {
          token: resolvedMotion,
          durationMs: MOTION_TOKEN_POLICY[resolvedMotion].durationMs,
          easing: MOTION_TOKEN_POLICY[resolvedMotion].easing,
          staggerMs: MOTION_TOKEN_POLICY[resolvedMotion].staggerMs,
        };
      }
      if (wantsCss) {
        payload.css = channels.css;
        session.lastEmitted.css = channels.css.length;
        session.lastChannels.css = channels.css;
      }
      if (wantsHtml) {
        payload.html = channels.html;
        session.lastEmitted.html = channels.html.length;
        session.lastChannels.html = channels.html;
      }
      if (wantsJs) {
        payload.jsExpressions = channels.jsExpressions;
        session.lastEmitted.js = channels.jsExpressions.length;
        session.lastChannels.jsExpressions = channels.jsExpressions;
      }

      const hasChannel = wantsCss || wantsHtml || wantsJs;
      if (hasChannel) {
        await this.emitChunk(bus, payload, context);
      }
    } catch (error: unknown) {
      // Painting is best-effort: the final tool execution paints the complete
      // surface, so a malformed fragment only pauses the preview.
      logger.warn?.('[ProgressiveWidgetPainter] Progressive paint skipped', {
        runId,
        widgetId: session.widgetId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async emitChunk(
    bus: ProgressiveWidgetBus,
    payload: WidgetStreamPayload,
    context?: ProgressivePaintContext,
  ): Promise<void> {
    try {
      await bus.emit('agent.widget.stream', {
        widgetId: payload.widgetId,
        progressive: true,
        channel: context?.channel ?? null,
        sessionId: context?.sessionId ?? null,
        motion: payload.motion,
        initialHeight: payload.initialHeight,
        placeholderMessages: payload.placeholderMessages,
        css: payload.css,
        html: payload.html,
        jsExpressions: payload.jsExpressions,
      });
    } catch (error: unknown) {
      logger.warn?.('[ProgressiveWidgetPainter] Failed to emit progressive chunk', {
        widgetId: payload.widgetId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
