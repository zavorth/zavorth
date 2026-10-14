import type { GatewayChannelAdapter } from '../../../channels/infrastructure/gateway/GatewayChannelAdapter.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export interface PendingSecretSlot {
  readonly id: string;
  readonly channelId: string;
  readonly userId?: string;
  readonly sessionId?: string;
  readonly targetSubsystem: string;
  readonly targetKey: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly onSecretReceived?: (secret: string) => Promise<void> | void;
}

export interface CreateSlotOptions {
  readonly channelId: string;
  readonly userId?: string;
  readonly sessionId?: string;
  readonly targetSubsystem: string;
  readonly targetKey: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly ttlMs?: number;
  readonly onSecretReceived?: (secret: string) => Promise<void> | void;
}

export interface HandshakeInterceptInput {
  readonly channelId: string;
  readonly userId?: string;
  readonly sessionId?: string;
  readonly text: string;
  readonly messageId?: string;
  readonly chatId?: string;
  readonly adapter?: GatewayChannelAdapter;
}

export interface HandshakeInterceptResult {
  readonly intercepted: boolean;
  readonly slotId?: string;
  readonly targetSubsystem?: string;
  readonly targetKey?: string;
  readonly acknowledgementText?: string;
  readonly redactedNotice?: string;
  readonly sanitizedText?: string;
}

export class SecretHandshakeCoordinator {
  private static instance: SecretHandshakeCoordinator | null = null;
  private readonly slots = new Map<string, PendingSecretSlot>();

  public static getInstance(): SecretHandshakeCoordinator {
    if (!SecretHandshakeCoordinator.instance) {
      SecretHandshakeCoordinator.instance = new SecretHandshakeCoordinator();
    }
    return SecretHandshakeCoordinator.instance;
  }

  public static setInstanceForTesting(inst: SecretHandshakeCoordinator | null): void {
    SecretHandshakeCoordinator.instance = inst;
  }

  public createSlot(options: CreateSlotOptions): PendingSecretSlot {
    const id = `shk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const ttlMs = options.ttlMs ?? 5 * 60 * 1000; // 5 min default
    const now = Date.now();

    const slot: PendingSecretSlot = {
      id,
      channelId: options.channelId,
      userId: options.userId,
      sessionId: options.sessionId,
      targetSubsystem: options.targetSubsystem,
      targetKey: options.targetKey,
      metadata: options.metadata,
      createdAt: now,
      expiresAt: now + ttlMs,
      onSecretReceived: options.onSecretReceived,
    };

    this.slots.set(id, slot);
    return slot;
  }

  public cancelSlot(slotId: string): boolean {
    return this.slots.delete(slotId);
  }

  public getPendingSlot(channelId: string, userId?: string, sessionId?: string): PendingSecretSlot | null {
    const now = Date.now();
    for (const [id, slot] of this.slots.entries()) {
      if (slot.expiresAt < now) {
        this.slots.delete(id);
        continue;
      }
      if (slot.channelId === channelId) {
        if (slot.sessionId && sessionId && slot.sessionId !== sessionId) {
          continue;
        }
        if (!slot.userId || !userId || slot.userId === userId) {
          return slot;
        }
      }
    }
    return null;
  }

  public async checkAndIntercept(
    input: HandshakeInterceptInput,
  ): Promise<HandshakeInterceptResult> {
    const slot = this.getPendingSlot(input.channelId, input.userId, input.sessionId);
    if (!slot) {
      return { intercepted: false };
    }

    const secretValue = input.text.trim();
    if (!secretValue) {
      return { intercepted: false };
    }

    // 1. Eradicate remote trace if platform supports deleteMessage
    if (input.adapter?.deleteMessage && input.chatId && input.messageId) {
      try {
        await input.adapter.deleteMessage(input.chatId, input.messageId);
      } catch (err: unknown) {
        logger.warn('[SecretHandshakeCoordinator] Remote message deletion degraded', {
          error: asErrorLike(err).message,
          channel: input.channelId,
        });
      }
    }

    // 2. Deliver secret securely to slot handler
    try {
      if (slot.onSecretReceived) {
        await slot.onSecretReceived(secretValue);
      }
    } catch (err: unknown) {
      logger.error('[SecretHandshakeCoordinator] Secret delivery failed', {
        error: asErrorLike(err).message,
        subsystem: slot.targetSubsystem,
      });
      return {
        intercepted: true,
        slotId: slot.id,
        targetSubsystem: slot.targetSubsystem,
        targetKey: slot.targetKey,
        acknowledgementText: `Failed to store secret for ${slot.targetSubsystem}: ${asErrorLike(err).message}`,
        redactedNotice: `[SECRET_ERROR: target=${slot.targetSubsystem}.${slot.targetKey}]`,
        sanitizedText: '[SECURE_SECRET_HANDSHAKE_APPLIED]',
      };
    } finally {
      this.slots.delete(slot.id);
    }

    return {
      intercepted: true,
      slotId: slot.id,
      targetSubsystem: slot.targetSubsystem,
      targetKey: slot.targetKey,
      acknowledgementText: `Credential for ${slot.targetSubsystem} (${slot.targetKey}) securely ingested and stored without log leakage.`,
      redactedNotice: '[SECURE_SECRET_HANDSHAKE_APPLIED]',
      sanitizedText: '[SECURE_SECRET_HANDSHAKE_APPLIED]',
    };
  }
}
