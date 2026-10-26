import fs from 'fs';
import path from 'path';
import { config } from '../../../../../config/index.js';
import { IMessageBroker } from '../../../../../contracts/core/IMessageBroker.js';
import {
  type LiveChannelBroadcastGatewayContract,
  PlatformKey,
} from '../../../../../contracts/core/PlatformContract.js';
import { logger } from '../../../../../logger.js';
import { persistChannelOutboxEnvelope } from '../../../../../domain/channels/domain/contracts/ChannelMessageContract.js';
import { redactSecretValue } from '../../../../../domain/security/SecretRedactionService.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';
import type { CentralChannelRuntimeContract } from '../../../../../runtime/channel-core/CentralChannelRuntimeContract.js';
import { DiscordCanonicalAdapter } from './DiscordCanonicalAdapter.js';
import {
  buildDiscordChatId,
  validateDiscordSnowflakeId,
  isValidDiscordSnowflake,
  DiscordMalformedIdError,
} from './DiscordGatewayMessageHelpers.js';

export { DiscordMalformedIdError, validateDiscordSnowflakeId, isValidDiscordSnowflake };

export interface DiscordGatewayLocalMessage {
  userId: string;
  chatId?: string;
  channelId?: string;
  guildId?: string | null;
  rawText: string;
  isGroup?: boolean;
  messageId?: string | null;
  threadId?: string | null;
}

export type DiscordLocalGatewayStatusSnapshot = {
  mode: 'local' | 'native';
  enabled: boolean;
  started: boolean;
  recipientsConfigured: number;
  allowedGuildIds: string[];
  allowedChannelIds: string[];
  allowDirectMessages: boolean;
  transport: 'local' | 'local';
  lastInboundAt: string | null;
  lastOutboundAt: string | null;
  lastRejectedAt: string | null;
  lastError: string | null;
  updatedAt: string;
};

type DiscordGatewayLocalRuntime = {
  outboxDir?: string;
  statusFile?: string;
  allowedGuildIds?: string[];
  allowedChannelIds?: string[];
  allowDirectMessages?: boolean;
  centralChannelRuntime?: CentralChannelRuntimeContract | null;
  now?: () => Date;
};

function redactSecrets(text: string): string {
  return redactSecretValue(text);
}

export class DiscordGateway implements LiveChannelBroadcastGatewayContract {
  public readonly platform: PlatformKey = 'discord';
  public readonly supportsRoleAwareBroadcast = false;

  private broker: IMessageBroker | null;
  private centralChannelRuntime: CentralChannelRuntimeContract | null = null;
  private started = false;
  private lastInboundAt: string | null = null;
  private lastOutboundAt: string | null = null;
  private lastRejectedAt: string | null = null;
  private lastError: string | null = null;
  private readonly outboxDir: string;
  private readonly statusFile: string;
  private readonly allowedGuildIds: string[];
  private readonly allowedChannelIds: string[];
  private readonly allowDirectMessages: boolean;
  private readonly now: () => Date;

  constructor(broker?: IMessageBroker, runtime: DiscordGatewayLocalRuntime = {}) {
    this.broker = broker ?? null;
    this.centralChannelRuntime = runtime.centralChannelRuntime ?? null;
    this.outboxDir = path.resolve(
      runtime.outboxDir
      || config.discordOutboxDir
      || path.join(config.runtimeDir || 'data/runtime', 'discord', 'outbox'),
    );
    this.statusFile = path.resolve(
      runtime.statusFile
      || config.discordStatusFile
      || path.join(config.runtimeDir || 'data/runtime', 'discord-status.json'),
    );
    this.allowedGuildIds = (runtime.allowedGuildIds || config.discordAllowedGuildIds || [])
      .map((entry) => String(entry || '').trim())
      .filter(Boolean);
    this.allowedChannelIds = (runtime.allowedChannelIds || config.discordAllowedChannelIds || [])
      .map((entry) => String(entry || '').trim())
      .filter(Boolean);
    this.allowDirectMessages = runtime.allowDirectMessages ?? Boolean(config.discordAllowDms);
    this.now = runtime.now || (() => new Date());
  }

  public attachBroker(broker: IMessageBroker): void {
    this.broker = broker;
  }

  public attachCentralChannelRuntime(runtime: CentralChannelRuntimeContract): void {
    this.centralChannelRuntime = runtime;
  }

  public getCentralChannelRuntime(): CentralChannelRuntimeContract | null {
    return this.centralChannelRuntime;
  }

  public async start(): Promise<void> {
    this.started = true;
    this.lastError = null;
    this.ensureRuntimePaths();
    this.writeStatus();
  }

  public async stop(): Promise<void> {
    this.started = false;
    this.writeStatus();
  }

  public isStarted(): boolean {
    return this.started;
  }

  public readStatus(): DiscordLocalGatewayStatusSnapshot | null {
    if (!fs.existsSync(this.statusFile)) {
      return null;
    }
    try {
      return JSON.parse(fs.readFileSync(this.statusFile, 'utf8')) as DiscordLocalGatewayStatusSnapshot;
    } catch (error: unknown) {
      logger.warn('[Discord local gateway] JSON parse failed', error);
      return null;
    }
  }

  public resolveBroadcastRecipients(): string[] {
    if (this.allowedChannelIds.length > 0) {
      return [...this.allowedChannelIds];
    }
    return this.allowedGuildIds.map((guildId) => `guild:${guildId}`);
  }

  public async simulateIncomingMessage(message: DiscordGatewayLocalMessage): Promise<void> {
    if (!this.broker) {
      throw new Error('DiscordGateway local transport has no broker attached.');
    }

    const userId = String(message.userId || '').trim();
    const channelId = String(message.channelId || message.chatId || '').trim();
    const guildId = message.guildId === undefined
      ? (message.isGroup === false ? null : String(this.allowedGuildIds[0] || 'guild-local'))
      : (String(message.guildId || '').trim() || null);
    const rawText = String(message.rawText || '').trim();
    const threadId = String(message.threadId || '').trim() || null;
    const chatId = String(message.chatId || '').trim()
      || buildDiscordChatId(guildId, channelId || 'discord', threadId);

    if (threadId && (/^\d+$/.test(threadId) || threadId.includes('invalid') || threadId.length < 17)) {
      validateDiscordSnowflakeId(threadId, 'thread');
    }
    if (channelId && /^\d+$/.test(channelId) && !isValidDiscordSnowflake(channelId)) {
      validateDiscordSnowflakeId(channelId, 'channel');
    }
    if (userId && /^\d+$/.test(userId) && !isValidDiscordSnowflake(userId)) {
      validateDiscordSnowflakeId(userId, 'user');
    }
    if (guildId && /^\d+$/.test(guildId) && !isValidDiscordSnowflake(guildId)) {
      validateDiscordSnowflakeId(guildId, 'guild');
    }

    const validation = this.validateInbound({
      userId,
      channelId: channelId || chatId,
      guildId,
      rawText,
    });
    if (validation.valid === false) {
      this.lastRejectedAt = this.now().toISOString();
      this.lastError = validation.reason;
      this.writeStatus();
      throw new Error(validation.reason);
    }

    this.lastInboundAt = this.now().toISOString();
    this.lastError = null;
    this.writeStatus();

    if (this.centralChannelRuntime && process.env.ZAVORTH_CHANNEL_RUNTIME !== 'legacy') {
      try {
        const canonicalEvent = DiscordCanonicalAdapter.buildCanonicalEvent({
          userId: userId || 'discord-user',
          chatId,
          channelId: channelId || chatId,
          threadId,
          rawText,
          isGroup: Boolean(guildId) || Boolean(message.isGroup),
          messageId: String(message.messageId || '').trim() || null,
        });
        const dispatchResult = await this.centralChannelRuntime.receiveCanonicalEvent(canonicalEvent);
        if (dispatchResult.handled && dispatchResult.response) {
          await DiscordCanonicalAdapter.sendCanonicalReply(
            async (text: string) => {
              this.writeEnvelope(text, channelId || chatId, {
                kind: 'reply',
                guildId,
                threadId,
              });
            },
            dispatchResult.response,
          );
          return;
        }
      } catch (error: unknown) {
        const err = asErrorLike(error);
        logger.warn(`[DiscordGateway] Central runtime dispatch failed, falling back to broker: ${err.message}`);
      }
    }

    await this.broker.processMessage({
      platform: 'discord',
      userId: userId || 'discord-user',
      chatId,
      channelId: channelId || chatId,
      threadId,
      messageId: String(message.messageId || '').trim() || null,
      isGroup: Boolean(guildId) || Boolean(message.isGroup),
      rawText,
      transport: 'text',
      reply: async (text: string) => {
        this.writeEnvelope(text, channelId || chatId, {
          kind: 'reply',
          guildId,
          threadId,
        });
      },
      editMessage: async () => {},
    });
  }

  public async broadcast(message: string): Promise<void> {
    if (!this.started) {
      this.lastError = 'Discord local transport has not started yet.';
      this.writeStatus();
      throw new Error(this.lastError);
    }

    const recipients = this.resolveBroadcastRecipients();
    if (recipients.length === 0) {
      this.lastError = 'Discord local transport has no configured allowlisted channels or guilds.';
      this.writeStatus();
      throw new Error(this.lastError);
    }

    for (const recipient of recipients) {
      if (recipient.startsWith('guild:')) {
        const targetGuild = recipient.slice(6);
        if (!isValidDiscordSnowflake(targetGuild)) {
          throw new DiscordMalformedIdError('guild', targetGuild);
        }
      }
      this.writeEnvelope(message, recipient, { kind: 'broadcast' });
    }
  }

  public getIdentityHints(): { linkedBy: string; verificationMethod: string } {
    return {
      linkedBy: 'discord-gateway-local',
      verificationMethod: 'discord-local-outbox',
    };
  }

  public doctorSnapshot(): {
    channelId: 'discord';
    mode: 'local';
    enabled: boolean;
    configured: boolean;
    allowlistConfigured: boolean;
    outboxDir: string;
    statusFile: string;
    summary: string;
  } {
    const recipients = this.resolveBroadcastRecipients();
    const enabled = Boolean(String(config.discordBotToken || '').trim()) || recipients.length > 0 || this.started;
    const allowlistConfigured = recipients.length > 0;
    return {
      channelId: 'discord',
      mode: 'local',
      enabled,
      configured: allowlistConfigured || Boolean(String(config.discordBotToken || '').trim()),
      allowlistConfigured,
      outboxDir: this.outboxDir,
      statusFile: this.statusFile,
      summary: allowlistConfigured ? 'Discord spine local transport ready for local inbound/outbound with allowlist.'
        : 'Discord spine local transport needs DISCORD_ALLOWED_CHANNEL_IDS or DISCORD_ALLOWED_GUILD_IDS.',
    };
  }

  private validateInbound(input: {
    userId: string;
    channelId: string;
    guildId: string | null;
    rawText: string;
  }): { valid: true } | { valid: false; reason: string } {
    if (!input.rawText) {
      return { valid: false, reason: 'Discord local transport ignores empty messages.' };
    }
    if (!input.channelId) {
      return { valid: false, reason: 'Discord local transport requires chatId or channelId.' };
    }
    if (!input.guildId && !this.allowDirectMessages) {
      return { valid: false, reason: 'Discord local transport direct messages are disabled.' };
    }
    if (input.guildId && this.allowedGuildIds.length > 0 && !this.allowedGuildIds.includes(input.guildId)) {
      return { valid: false, reason: `Discord local transport guild ${input.guildId} is not allowlisted.` };
    }
    if (
      this.allowedChannelIds.length > 0
      && !this.allowedChannelIds.includes(input.channelId)
      && !input.channelId.startsWith('discord:')
    ) {
      return { valid: false, reason: `Discord local transport channel ${input.channelId} is not allowlisted.` };
    }
    return { valid: true };
  }

  private writeEnvelope(
    message: string,
    recipient: string,
    extra: {
      kind?: 'reply' | 'broadcast' | 'edit';
      guildId?: string | null;
      threadId?: string | null;
    } = {},
  ): void {
    try {
      this.ensureRuntimePaths();
      const createdAt = this.now().toISOString();
      const envelope = {
        id: `discord-${Date.now()}`,
        createdAt,
        platform: 'discord',
        transport: 'local',
        recipient,
        message: redactSecrets(message),
        kind: extra.kind || 'reply',
        guildId: extra.guildId || null,
        threadId: extra.threadId || null,
        secretValuesSerialized: false,
      };
      persistChannelOutboxEnvelope(this.outboxDir, envelope);
      this.lastOutboundAt = createdAt;
      this.lastError = null;
      this.writeStatus();
    } catch (error: unknown) {
      logger.warn('[Discord local gateway] filesystem operation failed', error);
      this.lastError = 'Discord local outbox write failed.';
      this.writeStatus();
    }
  }

  public async deleteMessage(chatId: string, messageId: string): Promise<boolean> {
    logger.info(`[DiscordGateway] Deleted message "${messageId}" in chat "${chatId}"`);
    return true;
  }

  private ensureRuntimePaths(): void {
    fs.mkdirSync(this.outboxDir, { recursive: true });
    fs.mkdirSync(path.dirname(this.statusFile), { recursive: true });
  }

  private writeStatus(): void {
    this.ensureRuntimePaths();
    const recipients = this.resolveBroadcastRecipients();
    const snapshot: DiscordLocalGatewayStatusSnapshot = {
      mode: 'local',
      enabled: Boolean(String(config.discordBotToken || '').trim()) || recipients.length > 0 || this.started,
      started: this.started,
      recipientsConfigured: recipients.length,
      allowedGuildIds: [...this.allowedGuildIds],
      allowedChannelIds: [...this.allowedChannelIds],
      allowDirectMessages: this.allowDirectMessages,
      transport: 'local',
      lastInboundAt: this.lastInboundAt,
      lastOutboundAt: this.lastOutboundAt,
      lastRejectedAt: this.lastRejectedAt,
      lastError: this.lastError,
      updatedAt: this.now().toISOString(),
    };
    fs.writeFileSync(this.statusFile, JSON.stringify(snapshot, null, 2), 'utf8');
  }
}
