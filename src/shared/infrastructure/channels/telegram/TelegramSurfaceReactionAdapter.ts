/**
 * Telegram Surface Reaction Adapter.
 *
 * Implements SurfaceReactionPort for Telegram using Grammy Bot API setMessageReaction.
 * Decoupled from direct channel framework via executor hook.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import type {
  ApplyReactionInput,
  ApplyReactionResult,
  SurfaceReactionPort,
} from '../../../../domain/surface/application/surface-affordance/SurfaceReactionPort.js';
import { isChannelReactionSupported } from '../../../../domain/surface/application/surface-affordance/SurfaceReactionPort.js';
import type { SurfaceProfile } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import { CHANNEL_IDS } from '../../../../domain/channels/catalog/ChannelIdentifiers.js';

export type TelegramReactionExecutor = (
  chatId: string | number,
  messageId: number,
  reaction: string,
) => Promise<void>;

export class TelegramSurfaceReactionAdapter implements SurfaceReactionPort {
  public readonly channel = CHANNEL_IDS.telegram;
  private executor?: TelegramReactionExecutor;

  constructor(executor?: TelegramReactionExecutor) {
    this.executor = executor;
  }

  public setExecutor(executor: TelegramReactionExecutor): void {
    this.executor = executor;
  }

  public supports(profile?: SurfaceProfile | null): boolean {
    return isChannelReactionSupported(profile);
  }

  public async applyReaction(input: ApplyReactionInput): Promise<ApplyReactionResult> {
    const messageIdNum = Number(input.messageId);
    if (Number.isNaN(messageIdNum)) {
      return {
        success: false,
        channel: this.channel,
        chatId: input.chatId,
        messageId: input.messageId,
        emoji: input.emoji,
        degraded: true,
        reason: `Invalid non-numeric Telegram messageId: ${input.messageId}`,
      };
    }

    if (!this.executor) {
      return {
        success: false,
        channel: this.channel,
        chatId: input.chatId,
        messageId: input.messageId,
        emoji: input.emoji,
        degraded: true,
        reason: 'Telegram reaction executor is not configured on this instance.',
      };
    }

    try {
      await this.executor(input.chatId, messageIdNum, input.emoji);
      return {
        success: true,
        channel: this.channel,
        chatId: input.chatId,
        messageId: input.messageId,
        emoji: input.emoji,
        degraded: false,
      };
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        channel: this.channel,
        chatId: input.chatId,
        messageId: input.messageId,
        emoji: input.emoji,
        degraded: true,
        reason: `Telegram reaction API error: ${reason}`,
      };
    }
  }
}
