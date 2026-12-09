import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type RoomThreadLifecycleState = 'open' | 'closed' | 'archived';

export interface RoomThreadMetadataRecord {
  readonly roomId: string;
  readonly threadId: string;
  readonly state: RoomThreadLifecycleState;
  readonly title?: string;
  readonly extractedMessageIds?: readonly string[];
  readonly movedOutOfChannel?: boolean;
  readonly updatedAt: number;
}

export interface RoomFeedbackRecord {
  readonly id: string;
  readonly roomId: string;
  readonly messageId: string;
  readonly agentId?: string;
  readonly kind: 'up' | 'down';
  readonly correction?: string;
  readonly createdAt: number;
}

export interface LanSharedMessage {
  readonly id: string;
  readonly author: string;
  readonly role: 'user' | 'assistant' | 'system';
  readonly body: string;
  readonly timestamp: number;
}

export interface LanShareRecord {
  readonly token: string;
  readonly roomId: string;
  readonly roomTitle: string;
  readonly shareUrl: string;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly messages: readonly LanSharedMessage[];
}

const DEFAULT_LAN_SHARE_TTL_MS = 2 * 60 * 60 * 1000;

function readJsonSafe<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

/**
 * Strips credentials, bearer tokens, and raw file/tool blocks before exposing
 * a read-only LAN room snapshot via capability URL.
 */
export function sanitizeMessageForLanShare(rawBody: string): string {
  return rawBody
    .replace(/(sk-[a-zA-Z0-9_-]{12,}|ghp_[a-zA-Z0-9]{12,}|Bearer\s+[a-zA-Z0-9._-]{12,})/gi, '[REDACTED]')
    .trim();
}

export class RoomCollaborationService {
  private readonly stateDir: string;

  constructor(dataDir: string) {
    this.stateDir = path.join(dataDir, 'desktop-state');
  }

  private getThreadMetaFile(): string {
    return path.join(this.stateDir, 'room-thread-states.json');
  }

  private getFeedbackFile(): string {
    return path.join(this.stateDir, 'room-feedback.json');
  }

  private getLanSharesFile(): string {
    return path.join(this.stateDir, 'room-lan-shares.json');
  }

  public listThreadMetadata(roomId?: string): readonly RoomThreadMetadataRecord[] {
    const all = readJsonSafe<Record<string, RoomThreadMetadataRecord>>(this.getThreadMetaFile(), {});
    const list = Object.values(all);
    return roomId ? list.filter((item) => item.roomId === roomId) : list;
  }

  public setThreadState(input: {
    readonly roomId: string;
    readonly threadId: string;
    readonly state: RoomThreadLifecycleState;
    readonly title?: string;
    readonly extractedMessageIds?: readonly string[];
    readonly movedOutOfChannel?: boolean;
  }): RoomThreadMetadataRecord {
    const file = this.getThreadMetaFile();
    const all = readJsonSafe<Record<string, RoomThreadMetadataRecord>>(file, {});
    const key = `${input.roomId}:${input.threadId}`;
    const existing = all[key];
    const next: RoomThreadMetadataRecord = {
      roomId: input.roomId,
      threadId: input.threadId,
      state: input.state,
      title: input.title ?? existing?.title,
      extractedMessageIds: input.extractedMessageIds ?? existing?.extractedMessageIds,
      movedOutOfChannel: input.movedOutOfChannel ?? existing?.movedOutOfChannel,
      updatedAt: Date.now(),
    };
    writeJsonAtomic(file, { ...all, [key]: next });
    return next;
  }

  public listFeedback(roomId?: string): readonly RoomFeedbackRecord[] {
    const all = readJsonSafe<RoomFeedbackRecord[]>(this.getFeedbackFile(), []);
    return roomId ? all.filter((item) => item.roomId === roomId) : all;
  }

  public recordFeedback(input: {
    readonly roomId: string;
    readonly messageId: string;
    readonly agentId?: string;
    readonly kind: 'up' | 'down';
    readonly correction?: string;
  }): RoomFeedbackRecord {
    const file = this.getFeedbackFile();
    const existing = readJsonSafe<RoomFeedbackRecord[]>(file, []);
    const record: RoomFeedbackRecord = {
      id: `fb_${createHash('sha1').update(`${input.roomId}:${input.messageId}:${Date.now()}`).digest('hex').slice(0, 12)}`,
      roomId: input.roomId,
      messageId: input.messageId,
      agentId: input.agentId,
      kind: input.kind,
      correction: input.correction?.trim() || undefined,
      createdAt: Date.now(),
    };
    writeJsonAtomic(file, [record, ...existing].slice(0, 500));
    return record;
  }

  public createLanShare(input: {
    readonly roomId: string;
    readonly roomTitle: string;
    readonly originBaseUrl: string;
    readonly messages: readonly {
      readonly id: string;
      readonly author: string;
      readonly role: 'user' | 'assistant' | 'system';
      readonly body: string;
      readonly timestamp: number;
    }[];
    readonly ttlMs?: number;
  }): LanShareRecord {
    const file = this.getLanSharesFile();
    const now = Date.now();
    const existing = readJsonSafe<Record<string, LanShareRecord>>(file, {});
    const token = randomBytes(16).toString('hex');
    const ttl = Math.max(60_000, Math.min(24 * 60 * 60 * 1000, input.ttlMs ?? DEFAULT_LAN_SHARE_TTL_MS));

    const sanitizedMessages: LanSharedMessage[] = input.messages.map((m) => ({
      id: m.id,
      author: m.author,
      role: m.role,
      body: sanitizeMessageForLanShare(m.body),
      timestamp: m.timestamp,
    }));

    const cleanOrigin = input.originBaseUrl.replace(/\/+$/, '');
    const record: LanShareRecord = {
      token,
      roomId: input.roomId,
      roomTitle: input.roomTitle,
      shareUrl: `${cleanOrigin}/api/rooms/lan-share?token=${token}`,
      createdAt: now,
      expiresAt: now + ttl,
      messages: sanitizedMessages,
    };

    const pruned: Record<string, LanShareRecord> = {};
    for (const [k, val] of Object.entries(existing)) {
      if (val.expiresAt > now) pruned[k] = val;
    }
    pruned[token] = record;
    writeJsonAtomic(file, pruned);
    return record;
  }

  public getLanShare(token: string, now = Date.now()): LanShareRecord | null {
    const all = readJsonSafe<Record<string, LanShareRecord>>(this.getLanSharesFile(), {});
    const found = all[token];
    if (!found || found.expiresAt <= now) return null;
    return found;
  }

  public revokeLanShare(token: string): boolean {
    const file = this.getLanSharesFile();
    const all = readJsonSafe<Record<string, LanShareRecord>>(file, {});
    if (!all[token]) return false;
    const next = { ...all };
    delete next[token];
    writeJsonAtomic(file, next);
    return true;
  }
}
