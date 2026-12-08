import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from '../../../../logger.js';

export interface PendingChannelPairingRequest {
  readonly id: string;
  readonly channelId: string;
  readonly userId: string;
  readonly senderLabel: string;
  readonly code: string;
  readonly requestedAt: string;
  readonly status: 'pending' | 'approved' | 'rejected';
}

export interface ChannelPairingChallenge {
  readonly code: string;
  readonly expiresAt: number;
  readonly ttlSeconds: number;
}

export class ZavorthChannelPairingService {
  private static instance: ZavorthChannelPairingService | null = null;
  private pairedUsers: Set<string> = new Set(); // format: channelId:userId
  private pendingRequests: Map<string, PendingChannelPairingRequest> = new Map();
  private activeCode: string | null = null;
  private codeExpiresAt: number = 0;
  private readonly storagePath: string;

  constructor() {
    this.storagePath = path.resolve(process.cwd(), 'data', 'runtime', 'channel-pairing.json');
    this.loadPairingData();
  }

  public static getInstance(): ZavorthChannelPairingService {
    if (!ZavorthChannelPairingService.instance) {
      ZavorthChannelPairingService.instance = new ZavorthChannelPairingService();
    }
    return ZavorthChannelPairingService.instance;
  }

  private loadPairingData(): void {
    if (fs.existsSync(this.storagePath)) {
      try {
        const raw = fs.readFileSync(this.storagePath, 'utf8');
        const data = JSON.parse(raw);
        if (Array.isArray(data.paired)) {
          this.pairedUsers = new Set(data.paired);
        }
      } catch (error: unknown) {
        const err = asErrorLike(error);
        logger.error('[PairingService] Error loading pairing data', { error: err });
      }
    }
  }

  private savePairingData(): void {
    try {
      const dir = path.dirname(this.storagePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const data = {
        paired: Array.from(this.pairedUsers),
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(this.storagePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.error('[PairingService] Error saving pairing data', { error: err });
    }
  }

  public generateCode(durationMs: number = 60_000): string {
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    this.activeCode = code;
    this.codeExpiresAt = Date.now() + durationMs;
    return code;
  }

  /** Issues a short-lived rotating pairing challenge (default 60s) and invalidates any previous code. */
  public issuePairingChallenge(durationMs: number = 60_000): ChannelPairingChallenge {
    const clampedMs = Math.max(15_000, Math.min(300_000, durationMs));
    const code = this.generateCode(clampedMs);
    return {
      code,
      expiresAt: this.codeExpiresAt,
      ttlSeconds: Math.round(clampedMs / 1000),
    };
  }

  /** Records a real inbound pairing request from a channel user for explicit desktop approval. */
  public submitPairingRequest(input: {
    readonly channelId: string;
    readonly userId: string;
    readonly senderLabel: string;
    readonly code: string;
  }): PendingChannelPairingRequest | null {
    const active = this.getActiveCode();
    if (!active || input.code.trim().toUpperCase() !== active) {
      return null;
    }
    const id = `pair-${crypto.randomBytes(4).toString('hex')}`;
    const req: PendingChannelPairingRequest = {
      id,
      channelId: input.channelId.toLowerCase(),
      userId: input.userId,
      senderLabel: input.senderLabel || input.userId,
      code: active,
      requestedAt: new Date().toISOString(),
      status: 'pending',
    };
    this.pendingRequests.set(id, req);
    this.activeCode = null;
    return req;
  }

  public listPendingRequests(channelId?: string): readonly PendingChannelPairingRequest[] {
    const normalized = channelId?.trim().toLowerCase();
    return Array.from(this.pendingRequests.values()).filter((req) =>
      normalized ? req.channelId === normalized : true,
    );
  }

  public decidePendingRequest(
    requestId: string,
    decision: 'approved' | 'rejected',
  ): PendingChannelPairingRequest | null {
    const existing = this.pendingRequests.get(requestId);
    if (!existing) return null;
    const updated: PendingChannelPairingRequest = { ...existing, status: decision };
    this.pendingRequests.set(requestId, updated);
    if (decision === 'approved') {
      this.addAllowlistedUser(existing.channelId, existing.userId);
    }
    return updated;
  }

  public getActiveCode(): string | null {
    if (this.activeCode && Date.now() < this.codeExpiresAt) {
      return this.activeCode;
    }
    this.activeCode = null;
    return null;
  }

  public isUserPaired(channelId: string, userId: string): boolean {
    const key = `${channelId.toLowerCase()}:${userId}`;
    return this.pairedUsers.has(key);
  }

  public pairUser(channelId: string, userId: string, code: string): boolean {
    const active = this.getActiveCode();
    if (!active) {
      return false;
    }
    if (code.trim().toUpperCase() === active) {
      const key = `${channelId.toLowerCase()}:${userId}`;
      this.pairedUsers.add(key);
      this.savePairingData();
      this.activeCode = null;
      return true;
    }
    return false;
  }

  public addAllowlistedUser(channelId: string, userId: string): void {
    const key = `${channelId.toLowerCase()}:${userId}`;
    this.pairedUsers.add(key);
    this.savePairingData();
  }

  public clearPairings(): void {
    this.pairedUsers.clear();
    this.savePairingData();
  }
}

export function getChannelPairingService(): ZavorthChannelPairingService {
  return ZavorthChannelPairingService.getInstance();
}
