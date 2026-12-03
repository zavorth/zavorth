/**
 * GatewayRoomTranscriptService — the host-side transcript of a room.
 *
 * A room is a conversation, not a routing table. The host already emits every
 * line of that conversation (`room.message`); this service is what makes the
 * conversation survive the socket: the lines are appended to a per-room file so
 * a surface that opens the room later reads what the room already said.
 *
 * The storage is JSON Lines, one entry per line, appended. Appending is cheap
 * and never rewrites the whole file, which matters because the catalog of
 * rooms is a single JSON document that is rewritten on every change — the
 * wrong shape for a growing transcript.
 *
 * Two limits keep the transcript honest instead of unbounded:
 * - **Retention**: a room keeps at most `maxEntriesPerRoom` lines. When the
 *   limit is reached, the oldest lines are dropped and the file is rewritten.
 * - **Cleanup**: deleting the room deletes its transcript. A transcript that
 *   outlives its room is a leak, not a history.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { envString } from '@zavorth/config/runtimeEnv';

import { logger } from '../../../logger.js';

/** One line of the room's own conversation, as the host recorded it. */
export interface GatewayRoomTranscriptEntry {
  /** The id of the line; also the pagination cursor. */
  readonly id: string;
  readonly groupId: string;
  /** The turn this line belongs to. */
  readonly turnId: string;
  readonly role: 'user' | 'assistant';
  /** The member that answered; null for the operator's own message. */
  readonly sessionId: string | null;
  readonly content: string;
  readonly at: string;
}

/** A page of the transcript, oldest line first. */
export interface GatewayRoomTranscriptPage {
  readonly groupId: string;
  readonly entries: readonly GatewayRoomTranscriptEntry[];
  /** True when older lines exist beyond this page. */
  readonly hasMore: boolean;
  /** Cursor for the next older page; null when this page reaches the start. */
  readonly nextBefore: string | null;
}

export interface GatewayRoomTranscriptOptions {
  /** Where the per-room files live. */
  readonly directory?: string;
  /** How many lines a room keeps. */
  readonly maxEntriesPerRoom?: number;
}

const DEFAULT_MAX_ENTRIES_PER_ROOM = 500;
const DEFAULT_PAGE_LIMIT = 100;
const MAX_PAGE_LIMIT = 500;

export class GatewayRoomTranscriptService {
  private readonly directory: string;
  private readonly maxEntriesPerRoom: number;

  constructor(options: GatewayRoomTranscriptOptions = {}) {
    this.directory =
      options.directory ??
      envString('ZAVORTH_GATEWAY_ROOM_TRANSCRIPTS_DIR') ??
      path.resolve(process.cwd(), 'data', 'runtime', 'rooms');
    this.maxEntriesPerRoom = Math.max(
      1,
      Math.trunc(options.maxEntriesPerRoom ?? DEFAULT_MAX_ENTRIES_PER_ROOM),
    );
  }

  /** Appends one line to the room's transcript. */
  public append(entry: GatewayRoomTranscriptEntry): void {
    const groupId = String(entry.groupId || '').trim();
    if (!groupId) {
      throw new Error('A room transcript entry requires a groupId.');
    }

    const filePath = this.resolveFilePath(groupId);
    const line = `${JSON.stringify(entry)}\n`;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.appendFileSync(filePath, line, 'utf8');
      this.applyRetention(filePath);
    } catch (error: unknown) {
      logger.warn('[GatewayRoomTranscript] failed to append room transcript line', {
        groupId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Reads a page of the transcript, oldest line first.
   *
   * `before` is the id of a line already read: the page starts at the line
   * older than it. Without it the page starts at the newest line.
   */
  public read(
    groupId: string,
    options: { readonly limit?: number; readonly before?: string | null } = {},
  ): GatewayRoomTranscriptPage {
    const normalizedGroupId = String(groupId || '').trim();
    if (!normalizedGroupId) {
      throw new Error('room.history requires a groupId.');
    }

    const entries = this.readAll(normalizedGroupId);
    const limit = this.normalizeLimit(options.limit);
    const before = String(options.before ?? '').trim();

    let window = entries;
    if (before) {
      const cursorIndex = entries.findIndex((entry) => entry.id === before);
      window = cursorIndex >= 0 ? entries.slice(0, cursorIndex) : entries;
    }

    const page = window.slice(Math.max(0, window.length - limit));
    const hasMore = page.length > 0 && window.length > page.length;
    const nextBefore = page.length > 0 ? (page[0]?.id ?? null) : null;

    return {
      groupId: normalizedGroupId,
      entries: page,
      hasMore,
      nextBefore,
    };
  }

  /** Removes the room's transcript. Returns true when a file was deleted. */
  public remove(groupId: string): boolean {
    const normalizedGroupId = String(groupId || '').trim();
    if (!normalizedGroupId) {
      return false;
    }

    const filePath = this.resolveFilePath(normalizedGroupId);
    try {
      if (!fs.existsSync(filePath)) {
        return false;
      }
      fs.rmSync(filePath, { force: true });
      return true;
    } catch (error: unknown) {
      logger.warn('[GatewayRoomTranscript] failed to remove room transcript', {
        groupId: normalizedGroupId,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  private readAll(groupId: string): readonly GatewayRoomTranscriptEntry[] {
    const filePath = this.resolveFilePath(groupId);
    let raw: string;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      logger.warn('[GatewayRoomTranscript] room transcript unreadable', {
        groupId,
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }

    const entries: GatewayRoomTranscriptEntry[] = [];
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as Partial<GatewayRoomTranscriptEntry>;
        if (!parsed.id || !parsed.turnId || !parsed.groupId) continue;
        entries.push({
          id: String(parsed.id),
          groupId: String(parsed.groupId),
          turnId: String(parsed.turnId),
          role: parsed.role === 'user' ? 'user' : 'assistant',
          sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : null,
          content: String(parsed.content ?? ''),
          at: String(parsed.at ?? ''),
        });
      } catch {
        // A torn line (a crash mid-write) is skipped: the rest of the
        // transcript is still readable, and a broken line is not a reason to
        // hide the whole conversation.
      }
    }
    return entries;
  }

  /** Drops the oldest lines when the room is over its retention limit. */
  private applyRetention(filePath: string): void {
    let lines: string[];
    try {
      lines = fs
        .readFileSync(filePath, 'utf8')
        .split('\n')
        .filter((line) => line.trim().length > 0);
    } catch {
      return;
    }
    if (lines.length <= this.maxEntriesPerRoom) {
      return;
    }
    const kept = lines.slice(lines.length - this.maxEntriesPerRoom);
    try {
      fs.writeFileSync(filePath, `${kept.join('\n')}\n`, 'utf8');
    } catch (error: unknown) {
      logger.warn('[GatewayRoomTranscript] failed to apply room transcript retention', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private normalizeLimit(limit: number | undefined): number {
    const requested = Math.trunc(limit ?? DEFAULT_PAGE_LIMIT);
    if (!Number.isFinite(requested) || requested <= 0) {
      return DEFAULT_PAGE_LIMIT;
    }
    return Math.min(requested, MAX_PAGE_LIMIT);
  }

  /**
   * The file that holds the room's transcript.
   *
   * The room id is sanitized for the filesystem and suffixed with a hash of
   * the original, so two different ids can never land on the same file.
   */
  private resolveFilePath(groupId: string): string {
    const safe = groupId.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const digest = createHash('sha256').update(groupId).digest('hex').slice(0, 12);
    return path.join(this.directory, `${safe}-${digest}.jsonl`);
  }
}

let instance: GatewayRoomTranscriptService | null = null;

/** Process-wide transcript store: one file per room. */
export function resolveGatewayRoomTranscriptService(): GatewayRoomTranscriptService {
  instance ??= new GatewayRoomTranscriptService();
  return instance;
}
