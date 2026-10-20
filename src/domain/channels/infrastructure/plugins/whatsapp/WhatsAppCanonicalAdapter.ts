import { v4 as uuidv4 } from 'uuid';
import type {
  CanonicalChannelEvent,
  CanonicalAgentResponse,
  CanonicalChannelMediaAttachment,
} from '../../../../../runtime/channel-core/CentralChannelRuntimeContract.js';

export interface WhatsAppInboundPayload {
  userId: string;
  chatId: string;
  rawText: string;
  isGroup: boolean;
  messageId: string | null;
  inlineData?: readonly { mimeType: string; data: string }[];
}

export class WhatsAppCanonicalAdapter {
  public static buildCanonicalEvent(payload: WhatsAppInboundPayload): CanonicalChannelEvent {
    const attachments: CanonicalChannelMediaAttachment[] = (payload.inlineData || []).map((item) => ({
      mimeType: item.mimeType,
      data: item.data,
    }));

    return {
      eventId: uuidv4(),
      channelId: 'whatsapp',
      surface: 'whatsapp',
      chatId: payload.chatId,
      threadId: null,
      actor: {
        actorId: payload.userId,
        channelUserId: payload.userId,
        surface: 'whatsapp',
        roles: ['user'],
      },
      message: {
        text: payload.rawText,
        attachments: attachments.length > 0 ? attachments : undefined,
      },
      timestamp: new Date().toISOString(),
      metadata: {
        chatType: payload.isGroup ? 'group' : 'private',
        messageId: payload.messageId,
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
}
