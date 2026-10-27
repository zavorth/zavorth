/**
 * Widget render channel translator — turns the render mile's decision into
 * the response vocabulary channels already speak.
 *
 * The render mile decides what a surface should receive. Channels render
 * either through their own interactive path (where the sandboxed frame
 * mounts) or through the shared response vocabulary. This translator owns
 * the second half: a generated surface becomes a standard SurfaceResponse
 * (text plus a receipt carrying the reason), so every channel — present or
 * future — delivers it through the projector registry it already uses.
 *
 * Nothing here names a channel: the caller passes what the surface can do.
 */

import type {
  SurfaceReceiptStatus,
  SurfaceResponse,
} from '../../../../contracts/surface/SurfaceResponseContract.js';
import { PrismUIChannelDegradationService } from './PrismUIChannelDegradationService.js';
import { resolveSurfaceAnimationCapability } from '../surface-affordance/animationCapability.js';

export type WidgetRenderTranslationInput = {
  readonly widgetId: string;
  readonly title: string;
  /** Text form already produced by the render mile, when the surface cannot render. */
  readonly text?: string;
  readonly reason?: string;
  /** Generated markup, used to degrade when no text form was produced. */
  readonly html?: string;
  readonly final: boolean;
  /** Channel the response is delivered on. */
  readonly channel?: string | null;
};

export type WidgetRenderTranslation =
  | { readonly deliver: false; readonly reason: string }
  | { readonly deliver: true; readonly response: SurfaceResponse };

/** Channels that render interactive surfaces deliver the frame on their own path. */
function rendersInteractively(channel: string): boolean {
  return PrismUIChannelDegradationService.getInstance().supportsInteractive(channel);
}

/**
 * Translates a render payload into a channel response. Returns `deliver:
 * false` when the surface paints the frame itself, or when the channel is
 * unknown (never guessing a channel from a name it does not have).
 */
export function translateWidgetRenderForChannel(
  input: WidgetRenderTranslationInput,
): WidgetRenderTranslation {
  const channel = String(input.channel ?? '').trim();
  if (!channel) {
    return { deliver: false, reason: 'The channel is unknown, so nothing is guessed.' };
  }
  if (rendersInteractively(channel)) {
    return { deliver: false, reason: `Channel "${channel}" renders the frame on its own path.` };
  }

  const degradation = PrismUIChannelDegradationService.getInstance();
  const degradedText = input.text && input.text.trim().length > 0
    ? input.text
    : input.html
      ? degradation.degradeWidget(channel, {
          title: input.title,
          widgetId: input.widgetId,
          widget_code: input.html,
        }).text
      : '';

  const animation = resolveSurfaceAnimationCapability(channel);
  const receiptStatus: SurfaceReceiptStatus = input.final ? 'done' : 'allowed';
  const reasonLine = input.reason
    ?? (animation.animatedEntrance
      ? 'Generated surface delivered on this channel.'
      : `This channel does not render interactive surfaces${input.reason ? `: ${input.reason}` : ''}.`);

  const response: SurfaceResponse = {
    version: 'surface-response/v1',
    id: `widget-${input.widgetId}`,
    intent: 'generic',
    title: input.title,
    tone: 'neutral',
    blocks: [
      {
        kind: 'text',
        text: degradedText || `[${input.title}] The generated surface is unavailable on this channel.`,
      },
      {
        kind: 'receipt',
        id: `widget-${input.widgetId}`,
        receipt: {
          id: `widget-${input.widgetId}`,
          title: input.title,
          status: receiptStatus,
          reason: reasonLine,
        },
      },
    ],
  };

  return { deliver: true, response };
}
