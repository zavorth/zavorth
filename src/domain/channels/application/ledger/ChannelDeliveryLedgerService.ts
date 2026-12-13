import fs from 'fs';
import path from 'path';
import {
  type ChannelDeliveryLedgerEntry,
  type ChannelDeliveryStatus,
  type ChannelTransportType,
  createDeliveryLedgerEntry,
} from '../../domain/contracts/ChannelMessageContract.js';
import { readProviderRuntimeConfig } from '../../../../domain/providers/domain/ports/ProviderRuntimeConfigPort.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

function resolveDefaultRuntimeDir(): string {
  try {
    return readProviderRuntimeConfig().runtimeDir || path.join(process.cwd(), 'data', 'runtime');
  } catch {
    return path.join(process.cwd(), 'data', 'runtime');
  }
}

export interface ChannelDeliverySummary {
  readonly channel: string;
  readonly total: number;
  readonly sent: number;
  readonly pending: number;
  readonly failed: number;
  readonly queued: number;
  readonly lastConfirmedDelivery: string | null;
  readonly lastAttemptAt: string | null;
}

export interface ChannelDeliveryLedgerOptions {
  readonly maxEntries?: number;
  readonly ledgerFilePath?: string | null;
  readonly autoPersist?: boolean;
}

/**
 * Unified channel delivery ledger service.
 * Records canonical message delivery lifecycle states (queued -> sent/failed/pending)
 * across all communication channels, eliminating fake delivery illusions.
 */
export class ChannelDeliveryLedgerService {
  private readonly entries: ChannelDeliveryLedgerEntry[] = [];
  private readonly maxEntries: number;
  private readonly ledgerFilePath: string | null;
  private readonly autoPersist: boolean;

  constructor(options: ChannelDeliveryLedgerOptions = {}) {
    this.maxEntries = options.maxEntries ?? 1000;
    this.autoPersist = options.autoPersist ?? true;
    if (options.ledgerFilePath !== undefined) {
      this.ledgerFilePath = options.ledgerFilePath;
    } else if (!this.autoPersist) {
      this.ledgerFilePath = null;
    } else {
      const runtimeDir = resolveDefaultRuntimeDir();
      this.ledgerFilePath = path.join(runtimeDir, 'channel-delivery-ledger.json');
    }

    this.loadFromDisk();
  }

  /**
   * Record a new delivery attempt into the ledger.
   */
  public record(input: {
    id?: string;
    messageId?: string;
    channel: string;
    profileId?: string | null;
    target?: string | null;
    status: ChannelDeliveryStatus;
    reason?: string | null;
    transport?: ChannelTransportType;
    confirmedDelivery?: boolean;
    timestamp?: string;
    payload?: Record<string, unknown> | null;
  }): ChannelDeliveryLedgerEntry {
    const entry = createDeliveryLedgerEntry(input);

    this.entries.unshift(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }

    if (this.autoPersist) {
      this.flushToDisk();
    }

    return entry;
  }

  /**
   * Update the status of an existing ledger entry by ID or messageId.
   */
  public updateStatus(
    idOrMessageId: string,
    status: ChannelDeliveryStatus,
    options: {
      reason?: string | null;
      confirmedDelivery?: boolean;
    } = {},
  ): ChannelDeliveryLedgerEntry | null {
    const target = this.entries.find(
      (e) => e.id === idOrMessageId || e.messageId === idOrMessageId,
    );

    if (!target) {
      return null;
    }

    const index = this.entries.indexOf(target);
    const updated: ChannelDeliveryLedgerEntry = {
      ...target,
      status,
      reason: options.reason !== undefined ? options.reason : target.reason,
      confirmedDelivery: options.confirmedDelivery !== undefined ? options.confirmedDelivery : target.confirmedDelivery,
    };

    this.entries[index] = updated;

    if (this.autoPersist) {
      this.flushToDisk();
    }

    return updated;
  }

  /**
   * Get the most recent delivery entries across all channels.
   */
  public getRecentDeliveries(limit = 50): readonly ChannelDeliveryLedgerEntry[] {
    return this.entries.slice(0, Math.max(1, limit));
  }

  /**
   * Get all in-memory delivery entries across channels.
   */
  public getEntries(): readonly ChannelDeliveryLedgerEntry[] {
    return [...this.entries];
  }

  /**
   * Get delivery records filtered by served profile.
   */
  public getDeliveriesByProfile(profileId: string, limit = 50): readonly ChannelDeliveryLedgerEntry[] {
    const normalized = String(profileId || 'default').trim().toLowerCase();
    return this.entries
      .filter((e) => (e.profileId || 'default').toLowerCase() === normalized)
      .slice(0, Math.max(1, limit));
  }

  /**
   * Get delivery records for a specific channel and optional profile.
   */
  public getChannelDeliveries(channel: string, limit = 50, profileId?: string): readonly ChannelDeliveryLedgerEntry[] {
    const normalizedChannel = String(channel || '').trim().toLowerCase();
    const normalizedProfile = profileId ? String(profileId).trim().toLowerCase() : null;
    return this.entries
      .filter((e) => {
        if (e.channel !== normalizedChannel) return false;
        if (normalizedProfile && (e.profileId || 'default').toLowerCase() !== normalizedProfile) return false;
        return true;
      })
      .slice(0, Math.max(1, limit));
  }

  /**
   * Get the last confirmed delivery record for a channel and optional profile.
   */
  public getLastConfirmedDelivery(channel: string, profileId?: string): ChannelDeliveryLedgerEntry | null {
    const normalizedChannel = String(channel || '').trim().toLowerCase();
    const normalizedProfile = profileId ? String(profileId).trim().toLowerCase() : null;
    const found = this.entries.find((e) => {
      if (e.channel !== normalizedChannel) return false;
      if (!e.confirmedDelivery || e.status !== 'sent') return false;
      if (normalizedProfile && (e.profileId || 'default').toLowerCase() !== normalizedProfile) return false;
      return true;
    });
    return found || null;
  }

  /**
   * Retrieve aggregate summary statistics per channel.
   */
  public getChannelSummary(): Record<string, ChannelDeliverySummary>;
  public getChannelSummary(channel: string): ChannelDeliverySummary | null;
  public getChannelSummary(channel?: string): Record<string, ChannelDeliverySummary> | ChannelDeliverySummary | null {
    const summaries: Record<string, ChannelDeliverySummary> = {};

    for (const entry of this.entries) {
      const ch = entry.channel;
      if (!summaries[ch]) {
        summaries[ch] = {
          channel: ch,
          total: 0,
          sent: 0,
          pending: 0,
          failed: 0,
          queued: 0,
          lastConfirmedDelivery: null,
          lastAttemptAt: null,
        };
      }

      const current = summaries[ch];
      const isConfirmed = entry.confirmedDelivery && entry.status === 'sent';
      const lastConfirmed = isConfirmed
        ? current.lastConfirmedDelivery
          ? (new Date(entry.timestamp) > new Date(current.lastConfirmedDelivery) ? entry.timestamp : current.lastConfirmedDelivery)
          : entry.timestamp
        : current.lastConfirmedDelivery;

      const lastAttempt = current.lastAttemptAt
        ? (new Date(entry.timestamp) > new Date(current.lastAttemptAt) ? entry.timestamp : current.lastAttemptAt)
        : entry.timestamp;

      summaries[ch] = {
        channel: ch,
        total: current.total + 1,
        sent: current.sent + (entry.status === 'sent' ? 1 : 0),
        pending: current.pending + (entry.status === 'pending' ? 1 : 0),
        failed: current.failed + (entry.status === 'failed' ? 1 : 0),
        queued: current.queued + (entry.status === 'queued' ? 1 : 0),
        lastConfirmedDelivery: lastConfirmed,
        lastAttemptAt: lastAttempt,
      };
    }

    if (channel) {
      const normalized = String(channel).trim().toLowerCase();
      return summaries[normalized] || null;
    }

    return summaries;
  }

  /**
   * Clear in-memory entries (primarily for test resets).
   */
  public clear(): void {
    this.entries.length = 0;
    if (this.autoPersist) {
      this.flushToDisk();
    }
  }

  private loadFromDisk(): void {
    if (!this.ledgerFilePath) {
      return;
    }

    try {
      if (fs.existsSync(this.ledgerFilePath)) {
        const raw = fs.readFileSync(this.ledgerFilePath, 'utf8');
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === 'object' && typeof item.channel === 'string' && typeof item.status === 'string') {
              this.entries.push(item as ChannelDeliveryLedgerEntry);
            }
          }
        }
      }
    } catch (err: unknown) {
      const error = asErrorLike(err);
      logger.warn(`[ChannelDeliveryLedgerService] Failed to load ledger from disk: ${error.message}`);
    }
  }

  private flushToDisk(): void {
    if (!this.ledgerFilePath) {
      return;
    }

    try {
      const dir = path.dirname(this.ledgerFilePath);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.ledgerFilePath, JSON.stringify(this.entries.slice(0, this.maxEntries), null, 2), 'utf8');
    } catch (err: unknown) {
      const error = asErrorLike(err);
      logger.warn(`[ChannelDeliveryLedgerService] Failed to persist ledger to disk: ${error.message}`);
    }
  }
}

export const defaultChannelDeliveryLedgerService = new ChannelDeliveryLedgerService();
