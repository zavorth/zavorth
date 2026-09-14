/**
 * Surface Reaction Port Contract (F1 Affordance Loop).
 *
 * Decoupled channel ports for reaction-based controls.
 * Registered via channel registry pattern (Zero if-channel-is-telegram sprawl).
 * Fallback to text hints is deterministic via SurfaceProfile fallbackOrder.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import type { SurfaceProfile } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import { isSurfaceAffordanceEnabled } from '../../../../contracts/surface/SurfaceAffordanceContract.js';

export type SurfaceReactionMode = 'set' | 'add' | 'remove';

export interface ApplyReactionInput {
  readonly channel: string;
  readonly chatId: string;
  readonly messageId: string | number;
  readonly emoji: string;
  readonly mode?: SurfaceReactionMode;
}

export interface ApplyReactionResult {
  readonly success: boolean;
  readonly channel: string;
  readonly chatId: string;
  readonly messageId: string | number;
  readonly emoji: string;
  readonly degraded: boolean;
  readonly reason?: string;
}

export interface SurfaceReactionPort {
  readonly channel: string;
  applyReaction(input: ApplyReactionInput): Promise<ApplyReactionResult>;
  supports(profile?: SurfaceProfile | null): boolean;
}

export class SurfaceAffordancePortRegistry {
  private static instance: SurfaceAffordancePortRegistry | null = null;
  private readonly reactionPorts = new Map<string, SurfaceReactionPort>();

  public static getInstance(): SurfaceAffordancePortRegistry {
    if (!SurfaceAffordancePortRegistry.instance) {
      SurfaceAffordancePortRegistry.instance = new SurfaceAffordancePortRegistry();
    }
    return SurfaceAffordancePortRegistry.instance;
  }

  public registerReactionPort(port: SurfaceReactionPort): void {
    this.reactionPorts.set(port.channel.toLowerCase(), port);
  }

  public getReactionPort(channel: string): SurfaceReactionPort | null {
    return this.reactionPorts.get(channel.toLowerCase()) ?? null;
  }

  public async applyReaction(
    input: ApplyReactionInput,
    profile?: SurfaceProfile | null,
  ): Promise<ApplyReactionResult> {
    const port = this.getReactionPort(input.channel);
    if (!port || !port.supports(profile)) {
      return {
        success: false,
        channel: input.channel,
        chatId: input.chatId,
        messageId: input.messageId,
        emoji: input.emoji,
        degraded: true,
        reason: !port
          ? `No reaction port registered for channel '${input.channel}'.`
          : `Reactions are not enabled for channel '${input.channel}' in surface profile.`,
      };
    }

    try {
      return await port.applyReaction(input);
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        channel: input.channel,
        chatId: input.chatId,
        messageId: input.messageId,
        emoji: input.emoji,
        degraded: true,
        reason: `Reaction port execution failed: ${reason}`,
      };
    }
  }

  public clear(): void {
    this.reactionPorts.clear();
  }
}

export function isChannelReactionSupported(profile?: SurfaceProfile | null): boolean {
  if (!profile) return true;
  return isSurfaceAffordanceEnabled(profile, 'reactions');
}

