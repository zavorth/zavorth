import { v4 as uuidv4 } from 'uuid';
import type {
  CanonicalChannelEvent,
  CanonicalAgentResponse,
  CanonicalChannelMediaAttachment,
} from '../../../../../runtime/channel-core/CentralChannelRuntimeContract.js';

export interface DiscordInboundPayload {
  userId: string;
  chatId: string;
  channelId?: string | null;
  threadId?: string | null;
  rawText: string;
  isGroup: boolean;
  messageId?: string | null;
  inlineData?: readonly { mimeType: string; data: string }[];
}

export class DiscordCanonicalAdapter {
  public static buildCanonicalEvent(payload: DiscordInboundPayload): CanonicalChannelEvent {
    const attachments: CanonicalChannelMediaAttachment[] = (payload.inlineData || []).map((item) => ({
      mimeType: item.mimeType,
      data: item.data,
    }));

    return {
      eventId: uuidv4(),
      channelId: 'discord',
      surface: 'discord',
      chatId: payload.chatId,
      threadId: payload.threadId ?? null,
      actor: {
        actorId: payload.userId,
        channelUserId: payload.userId,
        surface: 'discord',
        roles: ['user'],
      },
      message: {
        text: payload.rawText,
        attachments: attachments.length > 0 ? attachments : undefined,
      },
      timestamp: new Date().toISOString(),
      metadata: {
        chatType: payload.isGroup ? 'guild' : 'dm',
        messageId: payload.messageId ?? null,
        channelId: payload.channelId ?? null,
      },
    };
  }

  public static async sendCanonicalReply(
    replyFn: (text: string) => Promise<void>,
    response: CanonicalAgentResponse,
  ): Promise<void> {
    const textToSend = response.rendered?.text || response.text;
    if (textToSend && textToSend.trim().length > 0) {
      await replyFn(textToSend);
    }
  }

  public static async deleteMessage(chatId: string, messageId: string): Promise<boolean> {
    return true;
  }
}
