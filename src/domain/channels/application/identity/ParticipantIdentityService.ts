import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../../logger.js';
import type { CanonicalChannelPlatform } from '../../../../domain/channels/domain/contracts/ChannelMessageContract.js';
import type {
  ParticipantRecord,
  RegisterParticipantInput,
  TurnAttributionInput,
  TurnAttributionResult,
  GroupContextSnapshot,
} from '../../../../domain/channels/application/identity/ParticipantIdentityContracts.js';

export interface ParticipantIdentityServiceOptions {
  storageDir?: string;
  now?: () => Date;
}

export class ParticipantIdentityService {
  private readonly storagePath: string;
  private readonly now: () => Date;
  private readonly participants: Map<string, ParticipantRecord> = new Map();

  constructor(options: ParticipantIdentityServiceOptions = {}) {
    const dir = options.storageDir || path.resolve(process.cwd(), '.zavorth', 'channels');
    this.storagePath = path.join(dir, 'participants.json');
    this.now = options.now || (() => new Date());
    this.load();
  }

  public registerOrUpdate(input: RegisterParticipantInput): ParticipantRecord {
    const key = this.buildKey(input.platform, input.chatId, input.userId);
    const existing = this.participants.get(key);
    const timestamp = this.now().toISOString();

    const displayName = input.displayName || input.username || existing?.displayName || input.userId;
    const role = input.role || existing?.role || 'member';

    const record: ParticipantRecord = {
      id: key,
      platform: input.platform,
      chatId: input.chatId,
      userId: input.userId,
      displayName,
      username: input.username || existing?.username,
      role,
      firstSeenAt: existing ? existing.firstSeenAt : timestamp,
      lastSeenAt: timestamp,
      turnCount: existing ? existing.turnCount + 1 : 1,
      metadata: { ...existing?.metadata, ...input.metadata },
    };

    this.participants.set(key, record);
    this.save();
    return record;
  }

  public getParticipant(
    platform: CanonicalChannelPlatform,
    chatId: string,
    userId: string,
  ): ParticipantRecord | null {
    const key = this.buildKey(platform, chatId, userId);
    return this.participants.get(key) || null;
  }

  public listParticipants(
    platform: CanonicalChannelPlatform,
    chatId: string,
  ): ParticipantRecord[] {
    const results: ParticipantRecord[] = [];
    for (const record of this.participants.values()) {
      if (record.platform === platform && record.chatId === chatId) {
        results.push({ ...record });
      }
    }
    return results.sort((a, b) => b.turnCount - a.turnCount);
  }

  public attributeTurn(input: TurnAttributionInput): TurnAttributionResult {
    const participant = this.registerOrUpdate({
      platform: input.platform,
      chatId: input.chatId,
      userId: input.userId,
    });

    const isGroup = input.isGroup ?? input.chatId !== input.userId;
    const cleanRaw = String(input.rawText || '').trim();

    const attributedText = isGroup
      ? `[${participant.displayName}]: ${cleanRaw}`
      : cleanRaw;

    return {
      participant,
      attributedText,
      rawText: cleanRaw,
      isGroup,
    };
  }

  public getGroupContextSnapshot(
    platform: CanonicalChannelPlatform,
    chatId: string,
  ): GroupContextSnapshot {
    const activeParticipants = this.listParticipants(platform, chatId);
    return {
      platform,
      chatId,
      activeParticipants,
      totalParticipants: activeParticipants.length,
    };
  }

  public formatGroupRoster(platform: CanonicalChannelPlatform, chatId: string): string {
    const participants = this.listParticipants(platform, chatId);
    if (participants.length === 0) {
      return '';
    }

    const lines = participants.map((p) => `- ${p.displayName} (${p.role}, ${p.turnCount} turn(s))`);
    return `Conversation Participants:\n${lines.join('\n')}`;
  }

  public clear(chatId?: string): void {
    if (!chatId) {
      this.participants.clear();
    } else {
      for (const [key, record] of this.participants.entries()) {
        if (record.chatId === chatId) {
          this.participants.delete(key);
        }
      }
    }
    this.save();
  }

  private buildKey(platform: string, chatId: string, userId: string): string {
    return `${platform}:${chatId}:${userId}`;
  }

  private load(): void {
    if (!fs.existsSync(this.storagePath)) {
      return;
    }

    try {
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      const records = JSON.parse(raw) as ParticipantRecord[];
      if (Array.isArray(records)) {
        for (const record of records) {
          if (record && record.id) {
            this.participants.set(record.id, record);
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[ParticipantIdentityService] Failed to load participants: ${msg}`);
    }
  }

  private save(): void {
    try {
      const targetDir = path.dirname(this.storagePath);
      fs.mkdirSync(targetDir, { recursive: true });
      const records = Array.from(this.participants.values());
      fs.writeFileSync(this.storagePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[ParticipantIdentityService] Failed to persist participants: ${msg}`);
    }
  }
}
