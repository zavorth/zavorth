/**
 * Discord surface response sender — projects SurfaceResponse for Discord,
 * strips non-API keys, optionally replies, and registers pending approvals.
 */

import type {
  SurfaceRenderOptions,
  SurfaceResponse,
} from '../../../../../contracts/surface/SurfaceResponseContract.js';
import type { ChannelSurfaceProjectorOutput } from '../../../application/surface-ports/ChannelSurfaceOpsPort.js';
import { resolveChannelSurfaceOps } from '../../../application/surface-ports/ChannelSurfaceOpsResolver.js';
import { DiscordSurfaceReactionAdapter } from '../../../../../infrastructure/channels/discord/DiscordSurfaceReactionAdapter.js';
import { ChannelCapabilityEvidenceStore } from '../../../../../domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import { ChannelPiiRedactionService } from '../../../../../domain/channels/infrastructure/domain/security/ChannelPiiRedactionService.js';
import { adaptMarkdownTables } from '../../../../../domain/channels/application/format/ChannelTableFormatAdapter.js';
import { splitIntoSemanticChunks } from '../../../../../domain/channels/application/format/ChannelSemanticChunker.js';

/** Discord API-safe reply keys only (no suggestedReactions / selectMenu flags). */
export type DiscordSurfaceApiReplyOptions = {
  components?: unknown[];
  allowedMentions?: { parse: string[] };
};

export type DiscordSurfaceProjectResult = {
  text: string;
  replyOptions: DiscordSurfaceApiReplyOptions | null;
  output: ChannelSurfaceProjectorOutput;
  usedNativeButtons: boolean;
};

export type DiscordSurfaceReplyContext = {
  /**
   * When provided, send the projected text + API-safe options.
   * May return a message id for pending-approval registration.
   */
  reply?: (
    text: string,
    options?: DiscordSurfaceApiReplyOptions,
  ) => Promise<{ messageId?: string | number | null } | void>;
  react?: (chatId: string, messageId: string, emoji: string) => Promise<void>;
  chatId?: string | null;
  messageId?: string | number | null;
};

export type DiscordSurfaceReplyOptions = SurfaceRenderOptions & {
  trackApprovalId?: string | null;
  trackTaskId?: string | null;
  highRisk?: boolean;
  autoReact?: boolean;
  applyReactions?: string[];
};

export type DiscordSurfaceReplyResult = {
  text: string;
  replyOptions: DiscordSurfaceApiReplyOptions | null;
  messageId: string | null;
  chatId: string | null;
  tracked: boolean;
  usedNativeButtons: boolean;
  suggestedReactions?: string[];
  voiceReplyEnabled?: boolean;
  reactionApplied?: boolean;
  reactionDegraded?: boolean;
  degradationReason?: string;
  capabilityEvidence?: string;
  capabilityDecision?: string;
};

/**
 * Keep only keys Discord.js / REST accept on message create/edit.
 * Drops suggestedReactions, selectMenu, numberedOptions, etc.
 */
export function extractDiscordApiSafeReplyOptions(
  output: ChannelSurfaceProjectorOutput,
): DiscordSurfaceApiReplyOptions | null {
  const opts = (output.replyOptions || {}) as Record<string, unknown>;
  if (!opts || typeof opts !== 'object') {
    return null;
  }

  const components = Array.isArray(opts.components) ? (opts.components as unknown[]) : [];
  const allowedMentions =
    opts.allowedMentions && typeof opts.allowedMentions === 'object'
      ? (opts.allowedMentions as { parse: string[] })
      : undefined;

  if (components.length === 0 && !allowedMentions) {
    return null;
  }

  return {
    allowedMentions: allowedMentions || { parse: [] },
    ...(components.length > 0 ? { components } : {}),
  };
}

/**
 * Project a SurfaceResponse for Discord and record F7 telemetry.
 * Does not send; returns text + API-safe replyOptions.
 */
export function projectDiscordSurfaceResponse(
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
): DiscordSurfaceProjectResult {
  const ops = resolveChannelSurfaceOps();
  const profile = ops.resolveProfileForChannel('discord');
  const output = ops.projectForChannel('discord', response, options, { profile });

  const explain = ops.explainProjection({
    channel: 'discord',
    profile,
    projectorOutput: output,
  });
  ops.recordProjectionTelemetry({
    channel: 'discord',
    profileId: profile.id,
    usedNativeButtons: output.usedNativeButtons,
    intent: response.intent,
    responseId: response.id,
    reasons: explain.reasons.slice(0, 4),
  });

  return {
    text: output.text,
    replyOptions: extractDiscordApiSafeReplyOptions(output),
    output,
    usedNativeButtons: output.usedNativeButtons,
  };
}

/**
 * Project + optionally reply on Discord. Registers pending surface approval
 * when trackApprovalId (or response.metadata.approvalId), chatId, and messageId are present.
 */
export async function replyWithDiscordSurfaceResponse(
  ctx: DiscordSurfaceReplyContext,
  response: SurfaceResponse,
  options: DiscordSurfaceReplyOptions = {},
): Promise<DiscordSurfaceReplyResult> {
  const ops = resolveChannelSurfaceOps();
  const projected = projectDiscordSurfaceResponse(response, options);

  const rawReplyOpts = (projected.output.replyOptions || {}) as Record<string, unknown>;
  const suggestedReactions: string[] = Array.isArray(rawReplyOpts.suggestedReactions)
    ? (rawReplyOpts.suggestedReactions as string[])
    : [];
  const voiceReplyEnabled = Boolean(rawReplyOpts.voiceReplyEnabled);

  let messageId: string | null =
    ctx.messageId != null && String(ctx.messageId).trim()
      ? String(ctx.messageId).trim()
      : null;

  if (ctx.reply) {
    const outboundText = ChannelPiiRedactionService.redactForChannel(
      adaptMarkdownTables(projected.text, 'discord'),
    );
    const profile = ops.resolveProfileForChannel('discord');
    const maxChunkLength = profile.limits?.maxTextLength ?? 2000;
    const textChunks = splitIntoSemanticChunks(outboundText, { maxChunkLength });

    for (let index = 0; index < textChunks.length; index++) {
      const chunk = textChunks[index];
      const isFirstChunk = index === 0;
      const sent = await ctx.reply(
        chunk,
        isFirstChunk ? projected.replyOptions || undefined : undefined,
      );
      if (sent && typeof sent === 'object' && sent.messageId != null) {
        messageId = String(sent.messageId).trim() || messageId;
      }
    }
  }

  const chatId = ctx.chatId != null ? String(ctx.chatId).trim() || null : null;
  const trackId = String(
    options.trackApprovalId || response.metadata?.approvalId || '',
  ).trim();
  const trackTaskId = String(
    options.trackTaskId || response.metadata?.taskId || response.metadata?.task_id || '',
  ).trim();

  let tracked = false;
  if (trackId && chatId && messageId) {
    ops.registerPendingApproval({
      approvalId: trackId,
      surface: 'discord',
      chatId,
      messageId,
      highRisk: Boolean(options.highRisk || response.metadata?.highRisk),
      numberedOptions: (response.actions || []).map((a) => a.id),
    });
    tracked = true;
  }

  if (trackTaskId && chatId && messageId) {
    ops.registerTaskLifecycleAnchor({
      taskId: trackTaskId,
      channelId: 'discord',
      chatId,
      anchorMessageId: messageId,
      highRisk: Boolean(options.highRisk || response.metadata?.highRisk),
      requiresConfirmation: Boolean(response.metadata?.requiresConfirmation),
    });
  }

  let reactionApplied = false;
  let reactionDegraded = false;
  let degradationReason: string | undefined;

  const reactionsToApply: string[] = options.applyReactions && options.applyReactions.length > 0
    ? options.applyReactions
    : options.autoReact && suggestedReactions.length > 0
      ? [suggestedReactions[0]]
      : [];

  if (reactionsToApply.length > 0 && chatId && messageId) {
    ops.ensureReactionPort({
      channel: 'discord',
      canRegister: Boolean(ctx.react && typeof ctx.react === 'function'),
      createPort: () =>
        new DiscordSurfaceReactionAdapter(async (targetChatId, targetMsgId, reaction) => {
          await ctx.react!(targetChatId, targetMsgId, reaction);
        }),
    });

    const profile = ops.resolveProfileForChannel('discord');
    try {
      for (const emoji of reactionsToApply) {
        const reactionRes = await ops.applyReaction({
          channel: 'discord',
          chatId,
          messageId,
          emoji,
        }, profile);
        if (reactionRes.success) {
          reactionApplied = true;
        } else {
          reactionDegraded = true;
          degradationReason = reactionRes.reason;
        }
      }
    } catch (err: unknown) {
      reactionDegraded = true;
      degradationReason = err instanceof Error ? err.message : String(err);
    }
  }

  const evidenceStore = ChannelCapabilityEvidenceStore.getInstance();
  const reactionEvidence = evidenceStore.resolveAffordance('discord', 'reactions');
  const capabilityEvidence = reactionEvidence.source;
  let capabilityDecision = 'not_requested';

  if (reactionApplied) {
    capabilityDecision = 'granted';
    evidenceStore.recordEvidence({
      channelId: 'discord',
      affordanceId: 'reactions',
      source: 'observed',
      available: true,
    });
  } else if (reactionDegraded) {
    capabilityDecision = `degraded:${degradationReason || 'unknown'}`;
    evidenceStore.recordEvidence({
      channelId: 'discord',
      affordanceId: 'reactions',
      source: 'observed',
      available: false,
      reason: degradationReason,
    });
  }

  return {
    text: projected.text,
    replyOptions: projected.replyOptions,
    messageId,
    chatId,
    tracked,
    usedNativeButtons: projected.usedNativeButtons,
    suggestedReactions,
    voiceReplyEnabled,
    reactionApplied,
    reactionDegraded,
    degradationReason,
    capabilityEvidence,
    capabilityDecision,
  };
}
