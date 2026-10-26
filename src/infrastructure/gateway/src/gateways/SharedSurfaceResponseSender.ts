import type { IMessageContext } from '../../../../contracts/core/IMessageBroker.js';
import type {
  SurfaceRenderedResponse,
  SurfaceRenderOptions,
  SurfaceRenderTarget,
  SurfaceResponse,
} from '../../../../contracts/surface/SurfaceResponseContract.js';
import { resolveSurfaceProfileForChannel } from '../../../../domain/surface/application/surface-affordance/index.js';
import { projectResponseForChannel } from '../../../../domain/surface/application/surface-projection/projectors/SurfaceProjectorRegistry.js';
import type { SurfaceProjectorOutput } from '../../../../domain/surface/application/surface-projection/projectors/SurfaceProjectorContract.js';
import { registerPendingSurfaceApproval } from '../../../../domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.js';
import { normalizeChannelId } from '../../../../domain/channels/domain/normalizeChannelId.js';
import { ToolHookPipelineService } from '../../../../domain/workspace/application/ToolHookPipelineService.js';

export function resolveSharedSurfaceRenderTarget(platform: unknown): SurfaceRenderTarget {
  const normalized = normalizeChannelId(String(platform || '')) || 'plain';
  // Channel-agnostic: the surface profile declares the render target; the
  // sender never names a channel.
  return resolveSurfaceProfileForChannel(normalized).renderTarget;
}

export function resolveSharedSurfaceChannel(platform: unknown): string {
  return normalizeChannelId(String(platform || '')) || 'plain';
}

/**
 * Project a SurfaceResponse through the F3 projector registry for this platform.
 */
export function projectSharedSurfaceResponse(
  platform: unknown,
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
): SurfaceProjectorOutput {
  const channel = resolveSharedSurfaceChannel(platform);
  const profile = resolveSurfaceProfileForChannel(channel);
  return projectResponseForChannel(channel, response, options, { profile });
}

export async function replyWithSharedSurfaceResponse(
  ctx: IMessageContext,
  response: SurfaceResponse,
  options: SurfaceRenderOptions & {
    trackApprovalId?: string | null;
    highRisk?: boolean;
  } = {},
): Promise<SurfaceRenderedResponse> {
  const channel = resolveSharedSurfaceChannel(ctx.platform);
  const output = projectSharedSurfaceResponse(ctx.platform, response, options);

  const pipeline = ToolHookPipelineService.getDefaultPipeline();
  const beforeSend = await pipeline.run({
    event: 'channel.before_send',
    context: {
      channel,
      platform: ctx.platform,
      userId: ctx.userId,
      text: output.text,
    },
  });
  if (!beforeSend.ok) {
    throw new Error(`Outbound message to channel "${channel}" was blocked by channel.before_send hook.`);
  }

  const finalText = typeof beforeSend.context?.text === 'string' ? beforeSend.context.text : output.text;

  // Messaging APIs often ignore non-native replyOptions; always send text.
  // Telegram/Discord gateways that understand reply_markup/components still get them.
  const transportOptions = filterTransportReplyOptions(output.replyOptions);

  if (transportOptions && Object.keys(transportOptions).length > 0) {
    await ctx.reply(finalText, transportOptions);
  } else {
    await ctx.reply(finalText);
  }

  await pipeline.run({
    event: 'channel.after_send',
    context: {
      channel,
      platform: ctx.platform,
      userId: ctx.userId,
      textLength: finalText.length,
    },
  });

  // Track pending approvals so numbered replies / reactions can resolve task id.
  const trackId = String(
    options.trackApprovalId || response.metadata?.approvalId || '',
  ).trim();
  const chatId = String(ctx.chatId || '').trim();
  if (trackId && chatId && (response.intent === 'approval' || trackId)) {
    const replyMeta = (output.replyOptions || {}) as Record<string, unknown>;
    registerPendingSurfaceApproval({
      approvalId: trackId,
      surface: channel,
      chatId,
      messageId: String(ctx.messageId || Date.now()),
      highRisk: Boolean(options.highRisk || response.metadata?.highRisk),
      numberedOptions: Array.isArray(replyMeta.numberedOptions)
        ? (replyMeta.numberedOptions as string[])
        : (response.actions || []).map((a) => a.id),
    });
  }

  return output.rendered;
}

function filterTransportReplyOptions(
  replyOptions: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!replyOptions) return null;
  // Shape-driven, channel-agnostic: the projector already produced the native
  // payload variant this transport carries. Pass exactly that shape through;
  // anything else is text-only on the wire.
  if (replyOptions.reply_markup) {
    return { reply_markup: replyOptions.reply_markup };
  }
  if (Array.isArray(replyOptions.components)) {
    const out: Record<string, unknown> = {};
    if (replyOptions.allowedMentions) out.allowedMentions = replyOptions.allowedMentions;
    if (replyOptions.components.length > 0) out.components = replyOptions.components;
    return Object.keys(out).length ? out : null;
  }
  return null;
}

/**
 * @deprecated Prefer projectSharedSurfaceResponse / getSurfaceProjector.
 * Kept for callers that only need reply option shaping from a pre-rendered native blob.
 */
export function buildSharedSurfaceReplyOptions(
  _target: SurfaceRenderTarget,
  native: unknown,
): Record<string, unknown> | null {
  // Shape-driven, channel-agnostic: the native payload's own shape selects the
  // wire fields (inline-keyboard markup vs action-row components). No channel
  // names are consulted.
  const blob = native as { replyMarkup?: unknown; allowedMentions?: unknown; components?: unknown[] } | null;
  if (!blob) return null;
  if (blob.replyMarkup) {
    return { reply_markup: blob.replyMarkup };
  }
  const hasComponents = Array.isArray(blob.components) && blob.components.length > 0;
  if (blob.allowedMentions || hasComponents) {
    return {
      ...(blob.allowedMentions ? { allowedMentions: blob.allowedMentions } : {}),
      ...(hasComponents ? { components: blob.components } : {}),
    };
  }
  return null;
}
