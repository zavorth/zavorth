import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { logger } from '../../../../../logger.js';
import type { UniversalMailboxAdapter } from './UniversalMailboxContract.js';
import type { UniversalCalendarAdapter } from './UniversalCalendarContract.js';
import type { GatewayChannelAdapter } from '../../../../../domain/channels/infrastructure/gateway/GatewayChannelAdapter.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';

export type PhysicalAdapterType = 'email' | 'calendar' | 'whatsapp';

export interface AdapterEntry {
  id: string;
  type: PhysicalAdapterType;
  config: Record<string, unknown>;
  status: 'configured' | 'running' | 'stopped' | 'error';
}

interface StoredAdapterEntry {
  id: string;
  type: PhysicalAdapterType;
  status: AdapterEntry['status'];
  encrypted: string;
}

interface LiveAdapters {
  mailbox: UniversalMailboxAdapter | null;
  calendar: UniversalCalendarAdapter | null;
  channel: GatewayChannelAdapter | null;
  watcherStop: (() => void) | null;
}

export interface PhysicalAdapterRuntimeStatus {
  id: string;
  type: PhysicalAdapterType;
  status: AdapterEntry['status'];
  live: boolean;
  metrics?: Record<string, unknown>;
}

function deriveKey(secret: string): Buffer {
  const machineSeed = `${os.hostname()}-${os.userInfo().username}`;
  return crypto.scryptSync(`${secret}:${machineSeed}`, 'zavorth-physical-cred-v1', 32);
}

function encrypt(value: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}

function decrypt(payload: string, key: Buffer): string {
  const buf = Buffer.from(payload, 'base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export class PhysicalAdapterRegistry {
  private static instance: PhysicalAdapterRegistry | null = null;
  private readonly storePath: string;
  private readonly key: Buffer;
  private entries: Map<string, AdapterEntry> = new Map();
  private live: Map<string, LiveAdapters> = new Map();

  private constructor(projectRoot: string) {
    this.storePath = path.join(projectRoot, 'data', 'credentials', 'physical-adapters.json');
    const secret = vaultKey.credSecret() ?? 'zavorth-local-default-secret';
    if (!vaultKey.credSecret() && !process.env.ZAVORTH_QUIET) {
      logger.warn('[PhysicalAdapterRegistry] Using machine-scoped default credential secret (set ZAVORTH_CRED_SECRET in production)');
    }
    this.key = deriveKey(secret);
    this.load();
  }

  public static getInstance(projectRoot?: string): PhysicalAdapterRegistry {
    if (!PhysicalAdapterRegistry.instance) {
      PhysicalAdapterRegistry.instance = new PhysicalAdapterRegistry(projectRoot ?? process.cwd());
    }
    return PhysicalAdapterRegistry.instance;
  }

  private safeStatus(status: unknown): AdapterEntry['status'] {
    return status === 'running' || status === 'stopped' || status === 'error' ? status : 'configured';
  }

  private load(): void {
    this.entries = new Map();
    if (!fs.existsSync(this.storePath)) return;
    let stored: StoredAdapterEntry[];
    try {
      stored = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
    } catch (err: unknown) {
      logger.warn('[PhysicalAdapterRegistry] Credential store unreadable, starting empty', {
        error: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    for (const entry of stored) {
      try {
        const config = JSON.parse(decrypt(entry.encrypted, this.key)) as Record<string, unknown>;
        this.entries.set(entry.id, { id: entry.id, type: entry.type, config, status: this.safeStatus(entry.status) });
      } catch (err: unknown) {
        logger.warn(`[PhysicalAdapterRegistry] Failed to decrypt credentials for ${entry.id}`, {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  private save(): void {
    const persisted: StoredAdapterEntry[] = [...this.entries.values()].map((entry) => ({
      id: entry.id,
      type: entry.type,
      status: entry.status === 'running' ? 'configured' : entry.status,
      encrypted: encrypt(JSON.stringify(entry.config), this.key),
    }));
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    fs.writeFileSync(this.storePath, JSON.stringify(persisted, null, 2), { mode: 0o600 });
  }

  public register(id: string, type: PhysicalAdapterType, config: Record<string, unknown>): void {
    this.entries.set(id, { id, type, config, status: 'configured' });
    this.save();
    if (!process.env.ZAVORTH_QUIET) {
      logger.info(`[PhysicalAdapterRegistry] Registered ${type}:${id}`);
    }
  }

  public unregister(id: string): boolean {
    const removed = this.entries.delete(id);
    if (removed) {
      this.save();
      logger.info(`[PhysicalAdapterRegistry] Unregistered ${id}`);
    }
    return removed;
  }

  public get(id: string): AdapterEntry | undefined {
    return this.entries.get(id);
  }

  public list(): AdapterEntry[] {
    return [...this.entries.values()];
  }

  public updateStatus(id: string, status: AdapterEntry['status']): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.status = status;
    this.save();
  }

  public async startAdapter(id: string): Promise<boolean> {
    const entry = this.entries.get(id);
    if (!entry) {
      logger.warn(`[PhysicalAdapterRegistry] Cannot start unknown adapter ${id}`);
      return false;
    }
    if (this.live.has(id)) {
      logger.info(`[PhysicalAdapterRegistry] Adapter ${id} already running`);
      return true;
    }
    try {
      const adapters = await this.instantiate(entry);
      this.live.set(id, adapters);
      this.updateStatus(id, 'running');
      logger.info(`[PhysicalAdapterRegistry] Adapter ${id} started (${entry.type})`);
      return true;
    } catch (err: unknown) {
      this.updateStatus(id, 'error');
      logger.warn(`[PhysicalAdapterRegistry] Adapter ${id} failed to start`, {
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  public async stopAdapter(id: string): Promise<void> {
    const adapters = this.live.get(id);
    if (!adapters) return;
    await this.shutdownAdapters(adapters);
    this.live.delete(id);
    this.updateStatus(id, 'stopped');
    logger.info(`[PhysicalAdapterRegistry] Adapter ${id} stopped`);
  }

  public async startAll(): Promise<string[]> {
    const started: string[] = [];
    for (const entry of this.entries.values()) {
      if (await this.startAdapter(entry.id)) {
        started.push(entry.id);
      }
    }
    return started;
  }

  public async stopAll(): Promise<void> {
    for (const id of [...this.live.keys()]) {
      await this.stopAdapter(id);
    }
  }

  public status(): PhysicalAdapterRuntimeStatus[] {
    return this.list().map((entry) => {
      const liveAdapters = this.live.get(entry.id);
      const status: PhysicalAdapterRuntimeStatus = {
        id: entry.id,
        type: entry.type,
        status: liveAdapters ? 'running' : entry.status,
        live: Boolean(liveAdapters),
      };
      const mailboxMetrics = liveAdapters?.mailbox as { getMetrics?: () => Record<string, unknown> } | null;
      if (mailboxMetrics && typeof mailboxMetrics.getMetrics === 'function') {
        status.metrics = mailboxMetrics.getMetrics();
      }
      return status;
    });
  }

  private async instantiate(entry: AdapterEntry): Promise<LiveAdapters> {
    if (entry.type === 'email') {
      if (String(entry.config?.protocol || '').toLowerCase() === 'jmap') {
        const { JmapMailAdapter } = await import('./adapters/JmapMailAdapter.js');
        const jmap = new JmapMailAdapter({
          sessionUrl: String(entry.config.sessionUrl || ''),
          bearerToken: String(entry.config.bearerToken || ''),
        });
        const mailbox: UniversalMailboxAdapter = {
          providerId: 'jmap',
          fetchThreads: async (_folder, limit) => {
            await jmap.queryRecentMessages(limit ?? 20);
            return [];
          },
          fetchThreadById: async () => null,
          sendEmail: async () => {
            throw new Error('JMAP outbound send requires Email/set submission configuration.');
          },
          markAsRead: async () => false,
        };
        return { mailbox, calendar: null, channel: null, watcherStop: null };
      }
      const { LiveImapSmtpMailboxAdapter } = await import('./adapters/LiveImapSmtpMailboxAdapter.js');
      const { CapabilityEventWatcher } = await import('./CapabilityEventWatcher.js');
      const mailbox = new LiveImapSmtpMailboxAdapter(entry.config as never);
      const watcher = new CapabilityEventWatcher({ mailboxAdapter: mailbox });
      watcher.start();
      const idle = await mailbox.startIdle((message) => {
        void watcher.handleIncomingMessage(message);
      });
      return { mailbox, calendar: null, channel: null, watcherStop: () => { idle.stop(); watcher.stop(); } };
    }
    if (entry.type === 'calendar') {
      const { LiveCaldavCalendarAdapter } = await import('./adapters/LiveCaldavCalendarAdapter.js');
      const calendar = new LiveCaldavCalendarAdapter(entry.config as never);
      return { mailbox: null, calendar, channel: null, watcherStop: null };
    }
    const { BaileysWhatsAppChannelAdapter } = await import('../../../../../domain/channels/infrastructure/plugins/whatsapp/BaileysWhatsAppChannelAdapter.js');
    const { GatewayEventBus } = await import('../../../../../infrastructure/gateway/src/gateways/events/GatewayEventBus.js');
    const { ChannelPolicyManager } = await import('../../../../../domain/channels/application/policies/ChannelPolicyManager.js');
    const bus = new GatewayEventBus();
    const policy = new ChannelPolicyManager();
    const channel = new BaileysWhatsAppChannelAdapter(bus, policy, entry.config as never);
    await channel.initialize();
    return { mailbox: null, calendar: null, channel, watcherStop: null };
  }

  private async shutdownAdapters(adapters: LiveAdapters): Promise<void> {
    if (adapters.watcherStop) {
      adapters.watcherStop();
    }
    if (adapters.channel && typeof adapters.channel.shutdown === 'function') {
      try {
        await adapters.channel.shutdown();
      } catch (err: unknown) {
        logger.debug('[PhysicalAdapterRegistry] Channel shutdown error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}
