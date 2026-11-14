/**
 * Discord Surface Reaction Adapter.
 *
 * Implements SurfaceReactionPort for Discord using message.react API.
 * Keeps outgoing payload Discord API-safe while delegating reactions to the port.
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

export type DiscordReactionExecutor = (
  chatId: string,
  messageId: string,
  reaction: string,
) => Promise<void>;

export class DiscordSurfaceReactionAdapter implements SurfaceReactionPort {
  public readonly channel = CHANNEL_IDS.discord;
  private executor?: DiscordReactionExecutor;

  constructor(executor?: DiscordReactionExecutor) {
    this.executor = executor;
  }

  public setExecutor(executor: DiscordReactionExecutor): void {
    this.executor = executor;
  }

  public supports(profile?: SurfaceProfile | null): boolean {
    return isChannelReactionSupported(profile);
  }

  public async applyReaction(input: ApplyReactionInput): Promise<ApplyReactionResult> {
    const messageIdStr = String(input.messageId || '').trim();
    if (!messageIdStr) {
      return {
        success: false,
        channel: this.channel,
        chatId: input.chatId,
        messageId: input.messageId,
        emoji: input.emoji,
        degraded: true,
        reason: 'Empty Discord messageId provided for reaction.',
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
        reason: 'Discord reaction executor is not configured on this instance.',
      };
    }

    try {
      await this.executor(input.chatId, messageIdStr, input.emoji);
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
        reason: `Discord reaction API error: ${reason}`,
      };
    }
  }
}
