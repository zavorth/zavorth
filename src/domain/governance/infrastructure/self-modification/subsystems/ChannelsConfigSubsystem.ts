import fs from 'node:fs';
import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { logger } from '../../../../../logger.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { CHANNEL_IDS } from '../../../../channels/catalog/ChannelIdentifiers.js';

export interface ChannelRecord {
  channelId: string;
  name: string;
  enabled: boolean;
  webhookUrl?: string;
  tokenConfigured: boolean;
  metadata?: Record<string, unknown>;
}

export interface ChannelsConfigSubsystemOptions {
  readonly persistencePath?: string;
  readonly initialChannels?: readonly ChannelRecord[];
}

export class ChannelsConfigSubsystem implements SelfConfigSubsystem {
  public readonly id = 'channels';
  public readonly sensitivity = 'sensitive' as const;

  private readonly persistencePath: string;
  private channels: Map<string, ChannelRecord> = new Map([
    [
      CHANNEL_IDS.telegram,
      {
        channelId: CHANNEL_IDS.telegram,
        name: 'Telegram Bot',
        enabled: true,
        tokenConfigured: Boolean(connectorCredentials.telegram()),
      },
    ],
    [
      CHANNEL_IDS.discord,
      {
        channelId: CHANNEL_IDS.discord,
        name: 'Discord Gateway',
        enabled: true,
        tokenConfigured: Boolean(connectorCredentials.discordBotToken()),
      },
    ],
    [
      'whatsapp',
      {
        channelId: 'whatsapp',
        name: 'WhatsApp Cloud / Baileys',
        enabled: true,
        tokenConfigured: Boolean(connectorCredentials.whatsappToken()),
      },
    ],
    [
      'web',
      {
        channelId: 'web',
        name: 'Web Realtime Surface',
        enabled: true,
        tokenConfigured: true,
      },
    ],
    [
      'cli',
      {
        channelId: 'cli',
        name: 'Command Line Interface',
        enabled: true,
        tokenConfigured: true,
      },
    ],
  ]);

  constructor(options?: ChannelsConfigSubsystemOptions) {
    this.persistencePath =
      options?.persistencePath ??
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'channels.json');

    if (options?.initialChannels) {
      for (const c of options.initialChannels) {
        this.channels.set(c.channelId, { ...c });
      }
    }

    this.loadPersistedState();
  }

  public describe(): SelfConfigDescription {
    const list = Array.from(this.channels.values()).map((c) => ({
      channelId: c.channelId,
      name: c.name,
      enabled: c.enabled,
      webhookUrl: c.webhookUrl,
      tokenConfigured: c.tokenConfigured,
    }));

    return {
      summary: 'Configures external communication channels, webhook bindings, and credential states without exposing tokens.',
      state: {
        totalChannels: list.length,
        enabledChannels: list.filter((c) => c.enabled).length,
        channels: list,
      },
      changeSchema: {
        type: 'object',
        required: ['operation', 'channelId'],
        properties: {
          operation: {
            type: 'string',
            enum: ['set', 'remove', 'enable', 'disable'],
            description: 'The operation to perform on channel configuration.',
          },
          channelId: {
            type: 'string',
            description: 'Channel identifier (e.g. telegram, discord, whatsapp, slack).',
          },
          name: {
            type: 'string',
            description: 'Human-readable display name for the channel.',
          },
          webhookUrl: {
            type: 'string',
            description: 'Webhook endpoint URL for push deliveries.',
          },
          enabled: {
            type: 'boolean',
            description: 'Whether the channel is active.',
          },
          botToken: {
            type: 'string',
            description: 'Optional bot token/secret to configure (persisted securely without logging).',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const operation = typeof change.operation === 'string' ? change.operation.trim() : '';
    const channelId = typeof change.channelId === 'string' ? change.channelId.trim() : '';

    if (!['set', 'remove', 'enable', 'disable'].includes(operation)) {
      errors.push(`Invalid operation "${operation}". Allowed: set, remove, enable, disable.`);
    }

    if (!channelId) {
      errors.push('Field "channelId" is required and cannot be empty.');
    }

    if (operation === 'set') {
      if (change.name !== undefined && typeof change.name !== 'string') {
        errors.push('Field "name" must be a string.');
      }
      if (change.webhookUrl !== undefined && typeof change.webhookUrl !== 'string') {
        errors.push('Field "webhookUrl" must be a string.');
      }
      if (change.enabled !== undefined && typeof change.enabled !== 'boolean') {
        errors.push('Field "enabled" must be a boolean.');
      }
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    const operation = String(change.operation).trim();
    const channelId = String(change.channelId).trim();

    if (operation === 'remove') {
      const existed = this.channels.delete(channelId);
      this.savePersistedState();
      return { success: true, channelId, removed: existed };
    }

    if (operation === 'enable' || operation === 'disable') {
      const current = this.channels.get(channelId);
      if (!current) {
        throw new Error(`Channel "${channelId}" not found.`);
      }
      current.enabled = operation === 'enable';
      this.channels.set(channelId, current);
      this.savePersistedState();
      return { success: true, channelId, enabled: current.enabled };
    }

    const current = this.channels.get(channelId) || {
      channelId,
      name: channelId,
      enabled: true,
      tokenConfigured: false,
    };

    if (typeof change.name === 'string') {
      current.name = change.name;
    }
    if (typeof change.webhookUrl === 'string') {
      current.webhookUrl = change.webhookUrl;
    }
    if (typeof change.enabled === 'boolean') {
      current.enabled = change.enabled;
    }
    if (typeof change.botToken === 'string' && change.botToken.trim()) {
      current.tokenConfigured = true;
      const envKey = `${channelId.toUpperCase()}_BOT_TOKEN`;
      process.env[envKey] = change.botToken.trim();
    }

    this.channels.set(channelId, current);
    this.savePersistedState();

    logger.info('[ChannelsConfigSubsystem] Updated channel configuration', {
      channelId,
      enabled: current.enabled,
      tokenConfigured: current.tokenConfigured,
    });

    return {
      success: true,
      channelId,
      name: current.name,
      enabled: current.enabled,
      tokenConfigured: current.tokenConfigured,
    };
  }

  public snapshot(): Record<string, unknown> {
    const serialized: Record<string, ChannelRecord> = {};
    for (const [k, v] of this.channels.entries()) {
      serialized[k] = { ...v };
    }
    return serialized;
  }

  public restore(snapshot: Record<string, unknown>): void {
    this.channels.clear();
    for (const [k, v] of Object.entries(snapshot)) {
      if (v && typeof v === 'object') {
        this.channels.set(k, { ...(v as ChannelRecord) });
      }
    }
    this.savePersistedState();
  }

  public healthcheck(): boolean {
    return this.channels.size > 0;
  }

  private loadPersistedState(): void {
    try {
      if (!fs.existsSync(this.persistencePath)) {
        return;
      }
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && typeof item.channelId === 'string') {
            const existing = this.channels.get(item.channelId);
            this.channels.set(item.channelId, {
              ...existing,
              ...item,
            });
          }
        }
      }
    } catch (error: unknown) {
      logger.warn('[ChannelsConfigSubsystem] Failed to load persisted state', {
        path: this.persistencePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private savePersistedState(): void {
    try {
      fs.mkdirSync(path.dirname(this.persistencePath), { recursive: true });
      const records = Array.from(this.channels.values()).map((c) => ({
        channelId: c.channelId,
        name: c.name,
        enabled: c.enabled,
        webhookUrl: c.webhookUrl,
        tokenConfigured: c.tokenConfigured,
        metadata: c.metadata,
      }));
      fs.writeFileSync(this.persistencePath, JSON.stringify(records, null, 2), 'utf8');
    } catch (error: unknown) {
      logger.warn('[ChannelsConfigSubsystem] Failed to save persisted state', {
        path: this.persistencePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
