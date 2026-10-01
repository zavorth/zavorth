import type { Context } from 'grammy';
import type {
  SurfaceRenderOptions,
  SurfaceResponse,
} from '../../../../surface/application/surface-response/index.js';
import {
  resolveSurfaceProfileForChannel,
  SurfaceAffordancePortRegistry,
} from '../../../../surface/application/surface-affordance/index.js';
import {
  explainSurfaceProjection,
  projectResponseForChannel,
  recordSurfaceProjectionTelemetry,
  registerPendingSurfaceApproval,
} from '../../../../surface/application/surface-projection/index.js';
import { TelegramSurfaceReactionAdapter } from '../../../../../infrastructure/channels/telegram/TelegramSurfaceReactionAdapter.js';
import { ChannelCapabilityEvidenceStore } from '../../../../../channels/capabilities/ChannelCapabilityEvidenceStore.js';
import { TaskLifecycleAffordanceService } from '../../../../surface/application/surface-affordance/TaskLifecycleAffordanceService.js';
import { ChannelPiiRedactionService } from '../../../../../channels/security/ChannelPiiRedactionService.js';
import { adaptMarkdownTables } from '../../../../../channels/format/ChannelTableFormatAdapter.js';
import { splitIntoSemanticChunks } from '../../../../../channels/format/ChannelSemanticChunker.js';

export type TelegramSurfaceReplyOptions = SurfaceRenderOptions & {
  /** When set, register message for reaction/voice resolution. */
  trackApprovalId?: string | null;
  /** When set, register message as anchor for task lifecycle affordances (⏳→✅). */
  trackTaskId?: string | null;
  highRisk?: boolean;
  /** When true, automatically applies the default lifecycle or first suggested reaction. */
  autoReact?: boolean;
  /** Explicit list of emoji to apply after sending. */
  applyReactions?: string[];
  streamingOptions?: import('../../../../../gateways/channels/telegram/TelegramOutputHandler.js').TelegramStreamingOptions;
  measureLatency?: boolean;
};

export type TelegramSurfaceReplyResult = {
  messageId: number | null;
  chatId: string | null;
  text: string;
  usedNativeButtons: boolean;
  suggestedReactions?: string[];
  voiceReplyEnabled?: boolean;
  reactionApplied?: boolean;
  reactionDegraded?: boolean;
  degradationReason?: string;
  capabilityEvidence?: string;
  capabilityDecision?: string;
  firstPaintLatencyMs?: number;
  totalLatencyMs?: number;
};

export async function replyWithTelegramSurfaceResponse(
  ctx: Context,
  response: SurfaceResponse,
  options: TelegramSurfaceReplyOptions = {},
): Promise<TelegramSurfaceReplyResult> {
  const profile = resolveSurfaceProfileForChannel('telegram');
  const output = projectResponseForChannel('telegram', response, options, { profile });

  const explain = explainSurfaceProjection({
    channel: 'telegram',
    profile,
    projectorOutput: output,
  });
  recordSurfaceProjectionTelemetry({
    channel: 'telegram',
    profileId: profile.id,
    usedNativeButtons: output.usedNativeButtons,
    intent: response.intent,
    responseId: response.id,
    reasons: explain.reasons,
  });

  const rawReplyOpts = (output.replyOptions || {}) as Record<string, unknown>;
  const suggestedReactions: string[] = Array.isArray(rawReplyOpts.suggestedReactions)
    ? (rawReplyOpts.suggestedReactions as string[])
    : [];
  const voiceReplyEnabled = Boolean(rawReplyOpts.voiceReplyEnabled);

  const outboundText = ChannelPiiRedactionService.redactForChannel(
    adaptMarkdownTables(output.text, 'telegram'),
  );
  const maxChunkLength = profile.limits?.maxTextLength ?? 4000;
  const textChunks = splitIntoSemanticChunks(outboundText, { maxChunkLength });

  const sendStartTime = Date.now();
  let firstPaintLatencyMs = 0;
  let sent: { message_id?: number } | null = null;
  for (let index = 0; index < textChunks.length; index++) {
    const chunk = textChunks[index];
    const isFirstChunk = index === 0;
    if (isFirstChunk && output.replyOptions && Object.keys(output.replyOptions).length > 0) {
      // Only pass Telegram-native keys to grammy; keep metadata client-side via track index.
      const { reply_markup } = output.replyOptions as { reply_markup?: unknown };
      const replyOpts = reply_markup ? { reply_markup } : undefined;
      sent = replyOpts
        ? ((await ctx.reply(chunk, replyOpts as never)) as { message_id?: number })
        : ((await ctx.reply(chunk)) as { message_id?: number });
      firstPaintLatencyMs = Date.now() - sendStartTime;
    } else {
      const chunkSent = (await ctx.reply(chunk)) as { message_id?: number };
      if (!sent) {
        sent = chunkSent;
        firstPaintLatencyMs = Date.now() - sendStartTime;
      }
    }
  }

  const chatId = ctx.chat?.id != null ? String(ctx.chat.id) : null;
  const messageId = sent?.message_id != null ? Number(sent.message_id) : null;
  const trackId = String(options.trackApprovalId || response.metadata?.approvalId || '').trim();
  const trackTaskId = String(options.trackTaskId || response.metadata?.taskId || response.metadata?.task_id || '').trim();

  if (trackId && chatId && messageId != null) {
    registerPendingSurfaceApproval({
      approvalId: trackId,
      surface: 'telegram',
      chatId,
      messageId,
      highRisk: Boolean(options.highRisk || response.metadata?.highRisk),
      numberedOptions: (response.actions || []).map((a) => a.id),
    });
  }

  if (trackTaskId && chatId && messageId != null) {
    TaskLifecycleAffordanceService.getInstance().registerAnchor({
      taskId: trackTaskId,
      channelId: 'telegram',
      chatId,
      anchorMessageId: String(messageId),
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

  if (reactionsToApply.length > 0 && chatId && messageId != null) {
    const registry = SurfaceAffordancePortRegistry.getInstance();
    if (!registry.getReactionPort('telegram') && ctx.api && typeof ctx.api.setMessageReaction === 'function') {
      registry.registerReactionPort(
        new TelegramSurfaceReactionAdapter(async (targetChatId, targetMsgId, reaction) => {
          await ctx.api.setMessageReaction(targetChatId, targetMsgId, [{ type: 'emoji', emoji: reaction as never }]);
        }),
      );
    }

    // Register the read-only capability probe once: getMe proves the bot
    // identity is reachable; getMyCommands proves the slash surface that
    // this bot actually exposes. The captured api client is stable for the
    // bot lifetime. Nothing here sends messages or mutates chats. Other
    // affordances (reactions, buttons) stay declared and are corrected by
    // observed evidence on real sends/failures.
    const capabilityStore = ChannelCapabilityEvidenceStore.getInstance();
    if (!capabilityStore.hasCapabilityProbe('telegram')
      && ctx.api
      && typeof ctx.api.getMe === 'function'
      && typeof ctx.api.getMyCommands === 'function') {
      const api = ctx.api;
      capabilityStore.registerCapabilityProbe('telegram', async () => {
        await api.getMe();
        const commands = await api.getMyCommands();
        const commandList = Array.isArray(commands) ? commands : [];
        return [{
          affordanceId: 'slash_commands',
          available: commandList.length > 0,
          reason: commandList.length > 0
            ? `bot exposes ${commandList.length} registered command(s)`
            : 'bot has no registered commands',
          confidence: 0.9,
        }];
      });
    }

    try {
      for (const emoji of reactionsToApply) {
        const reactionRes = await registry.applyReaction({
          channel: 'telegram',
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
  const reactionEvidence = evidenceStore.resolveAffordance('telegram', 'reactions');
  const capabilityEvidence = reactionEvidence.source;
  let capabilityDecision = 'not_requested';

  if (reactionApplied) {
    capabilityDecision = 'granted';
    evidenceStore.recordEvidence({
      channelId: 'telegram',
      affordanceId: 'reactions',
      source: 'observed',
      available: true,
    });
  } else if (reactionDegraded) {
    capabilityDecision = `degraded:${degradationReason || 'unknown'}`;
    evidenceStore.recordEvidence({
      channelId: 'telegram',
      affordanceId: 'reactions',
      source: 'observed',
      available: false,
      reason: degradationReason,
    });
  }

  const totalLatencyMs = Date.now() - sendStartTime;

  return {
    messageId,
    chatId,
    text: outboundText,
    usedNativeButtons: output.usedNativeButtons,
    suggestedReactions,
    voiceReplyEnabled,
    reactionApplied,
    reactionDegraded,
    degradationReason,
    capabilityEvidence,
    capabilityDecision,
    firstPaintLatencyMs,
    totalLatencyMs,
  };
}
