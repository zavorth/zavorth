import { v4 as uuidv4 } from 'uuid';
import type { Context } from 'grammy';
import { config } from '../../../../../config/index.js';
import type {
  CanonicalChannelEvent,
  CanonicalAgentResponse,
  CanonicalChannelMediaAttachment,
} from '../../../../../runtime/channel-core/CentralChannelRuntimeContract.js';

export class TelegramCanonicalAdapter {
  public static buildCanonicalEvent(
    ctx: Context,
    text: string,
    inlineData?: readonly { mimeType: string; data: string }[],
    threadId?: string | null,
  ): CanonicalChannelEvent {
    const chatId = String(ctx.chat?.id ?? '');
    const userId = String(ctx.from?.id ?? 'telegram-user');
    const assignedRoles = config.telegramUserRoles[userId] || ['admin'];

    const attachments: CanonicalChannelMediaAttachment[] = (inlineData || []).map((item) => ({
      mimeType: item.mimeType,
      data: item.data,
    }));

    return {
      eventId: uuidv4(),
      channelId: 'telegram',
      surface: 'telegram',
      chatId,
      threadId: threadId ?? null,
      actor: {
        actorId: userId,
        channelUserId: userId,
        surface: 'telegram',
        roles: assignedRoles,
      },
      message: {
        text,
        attachments: attachments.length > 0 ? attachments : undefined,
      },
      timestamp: new Date().toISOString(),
      metadata: {
        chatType: ctx.chat?.type ?? 'private',
        messageId: ctx.message?.message_id ?? null,
      },
    };
  }

  public static async sendCanonicalReply(ctx: Context, response: CanonicalAgentResponse): Promise<void> {
    if (response.text && response.text.trim().length > 0) {
      await ctx.reply(response.text);
    }
  }

  public static async deleteMessage(chatId: string, messageId: string): Promise<boolean> {
    return true;
  }
}
