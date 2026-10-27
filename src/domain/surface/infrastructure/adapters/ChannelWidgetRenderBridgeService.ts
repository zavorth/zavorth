/**
 * Channel widget render bridge — delivers generated surfaces to every
 * channel through the central delivery system.
 *
 * The render mile publishes `agent.widget.render` with the surface decision.
 * This bridge consumes those events and, for surfaces that do not paint the
 * frame themselves, translates the decision into the response vocabulary and
 * hands it to the shared delivery port (the same projector registry and
 * channel reply path the shared surface command packs use).
 *
 * Rules:
 *  - A surface that renders interactively is skipped: it paints the frame on
 *    its own path, and a duplicate text copy would be noise.
 *  - An unknown channel is skipped: the bridge never guesses a surface.
 *  - A surface that cannot render receives the text form with the reason.
 * A future channel inherits all of this by registering a profile.
 */

import { logger } from '../../../../logger.js';
import type { AgentRunRuntimeEventBus, AgentRunRuntimeEventType } from '../../../../runtime/agent/index.js';
import {
  translateWidgetRenderForChannel,
  type WidgetRenderTranslationInput,
} from '../../application/services/WidgetRenderChannelTranslator.js';
import type { SurfaceResponse } from '../../../../contracts/surface/SurfaceResponseContract.js';
import { projectSharedSurfaceResponse } from '../../../../infrastructure/gateway/src/gateways/SharedSurfaceResponseSender.js';

/** Delivery port, bound by the composition root to the run reply path. */
export interface ChannelWidgetRenderDeliveryPort {
  deliver(input: {
    channel: string;
    runId: string;
    sessionId: string | null;
    response: SurfaceResponse;
  }): Promise<void>;
}

export type ChannelWidgetRenderBridgeOptions = {
  deliveryPort: ChannelWidgetRenderDeliveryPort;
  /** Run id the render events belong to, when the envelope carries none. */
  readonly runId?: string;
};

/** Payload shape published by the widget render mile. */
type WidgetRenderEnvelope = {
  widgetId?: string;
  channel?: string | null;
  sessionId?: string | null;
  final?: boolean;
  payload?: {
    mode?: 'interactive' | 'text';
    title?: string;
    text?: string;
    reason?: string;
    sandbox?: { html?: string };
  };
};

export class ChannelWidgetRenderBridgeService {
  private readonly deliveryPort: ChannelWidgetRenderDeliveryPort;
  private readonly runId: string | null;

  public constructor(options: ChannelWidgetRenderBridgeOptions) {
    this.deliveryPort = options.deliveryPort;
    this.runId = options.runId ? String(options.runId) : null;
  }

  /** Handles one render event. Returns true when something was delivered. */
  public async handleEvent(
    type: AgentRunRuntimeEventType,
    envelope: WidgetRenderEnvelope | null,
  ): Promise<boolean> {
    if (type !== 'agent.widget.render' || !envelope?.payload) return false;

    const input: WidgetRenderTranslationInput = {
      widgetId: String(envelope.widgetId ?? envelope.payload.title ?? 'widget'),
      title: String(envelope.payload.title ?? 'Generated surface'),
      text: envelope.payload.text,
      reason: envelope.payload.reason,
      html: envelope.payload.sandbox?.html,
      final: envelope.final === true,
      channel: envelope.channel,
    };

    const translation = translateWidgetRenderForChannel(input);
    if (!translation.deliver) return false;

    const channel = String(envelope.channel ?? '').trim();
    const runId = this.runId ?? String(envelope.widgetId ?? '');
    try {
      await this.deliveryPort.deliver({
        channel,
        runId,
        sessionId: envelope.sessionId ? String(envelope.sessionId) : null,
        response: translation.response,
      });
      return true;
    } catch (error: unknown) {
      logger.warn('[ChannelWidgetRenderBridge] Delivery failed', {
        channel,
        widgetId: input.widgetId,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }
}

/**
 * Attaches the bridge to a runtime event bus. Returns the unsubscribe
 * function, so the composition root owns the lifecycle.
 */
export function attachChannelWidgetRenderBridge(
  bus: AgentRunRuntimeEventBus,
  bridge: ChannelWidgetRenderBridgeService,
): () => void {
  const unsubscribe = bus.subscribe?.(async (type, payload) => {
    const envelope = (payload ?? null) as WidgetRenderEnvelope | null;
    await bridge.handleEvent(type, envelope);
  });
  return () => {
    if (typeof unsubscribe === 'function') {
      unsubscribe();
    }
  };
}

/**
 * Projects a response into the text a channel renders, through the central
 * projector registry. A projector that cannot shape this response degrades
 * to the response's own text blocks instead of failing the delivery.
 */
export function projectResponseText(channel: string, response: SurfaceResponse): string {
  try {
    return projectSharedSurfaceResponse(channel, response).text;
  } catch {
    const texts = response.blocks
      .filter((block): block is { kind: 'text'; text: string } => block.kind === 'text')
      .map((block) => block.text);
    return texts.join('\n');
  }
}
