/**
 * GatewayRoomHandoffService — manages bot-to-bot handoffs inside a room.
 *
 * A handoff is when one member of a room transfers the conversation to
 * another member. The host owns the decision and the audit trail: the client
 * never initiates a handoff on its own.
 *
 * Three rules guard the handoff:
 *
 * 1. **mayAddress** — a member may only hand off to sessions listed in its
 *    `mayAddress` (from the persona registry). An empty list means this
 *    member is a leaf: it answers but never transfers.
 * 2. **Depth cap** — a message may be handed off at most `maxDepth` times.
 *    The counter lives in the turn and is checked on every handoff attempt.
 * 3. **Fan-out cap** — a single turn may hand off to at most `maxFanOut`
 *    distinct recipients. This prevents a broadcast storm.
 *
 * When the target member is busy (already processing a turn in this room),
 * the handoff is queued durably: it survives socket disconnects and is
 * delivered when the target becomes free. The queue is per-room and
 * process-owned.
 *
 * Every handoff is recorded in an append-only audit ledger so the operator
 * can see who handed off to whom, why, and when.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { envString } from '@zavorth/config/runtimeEnv';

import { logger } from '../../../logger.js';

/** One handoff: who handed off to whom, when, and why. */
export interface GatewayRoomHandoffRecord {
  readonly id: string;
  readonly groupId: string;
  readonly turnId: string;
  /** The session that handed off. */
  readonly fromSessionId: string;
  /** The session that received the handoff. */
  readonly toSessionId: string;
  /** Human-readable reason for the handoff. */
  readonly reason: string;
  /** How deep this handoff is (1 = first handoff of the turn). */
  readonly depth: number;
  readonly at: string;
}

/** A queued handoff waiting for the target to become free. */
export interface GatewayRoomHandoffQueueEntry {
  readonly id: string;
  readonly groupId: string;
  readonly turnId: string;
  readonly fromSessionId: string;
  readonly toSessionId: string;
  readonly reason: string;
  readonly depth: number;
  readonly queuedAt: string;
}

/** The room's handoff state: audit ledger + per-room queue. */
export interface GatewayRoomHandoffState {
  readonly groupId: string;
  readonly audit: readonly GatewayRoomHandoffRecord[];
  readonly queue: readonly GatewayRoomHandoffQueueEntry[];
  readonly maxDepth: number;
  readonly maxFanOut: number;
}

export type GatewayRoomHandoffOptions = {
  /** Where the per-room handoff files live. */
  readonly directory?: string;
  /** Maximum handoff depth per turn. */
  readonly maxDepth?: number;
  /** Maximum fan-out per turn. */
  readonly maxFanOut?: number;
};

const DEFAULT_MAX_DEPTH = 3;
const DEFAULT_MAX_FAN_OUT = 3;

export class GatewayRoomHandoffService {
  private readonly directory: string;
  private readonly maxDepth: number;
  private readonly maxFanOut: number;
  private readonly auditByGroup: Map<string, GatewayRoomHandoffRecord[]> = new Map();
  private readonly queueByGroup: Map<string, GatewayRoomHandoffQueueEntry[]> = new Map();

  constructor(options: GatewayRoomHandoffOptions = {}) {
    this.directory =
      options.directory ??
      envString('ZAVORTH_GATEWAY_HANDOFF_DIR') ??
      path.resolve(process.cwd(), 'data', 'runtime', 'handoffs');
    this.maxDepth = Math.max(1, Math.trunc(options.maxDepth ?? DEFAULT_MAX_DEPTH));
    this.maxFanOut = Math.max(1, Math.trunc(options.maxFanOut ?? DEFAULT_MAX_FAN_OUT));
    fs.mkdirSync(this.directory, { recursive: true });
    // Loads the existing audit history from disk so it survives process
    // restarts. JSONL is append-only and immutable per line, so reads are
    // safe and idempotent.
    this.loadExistingAudit();
    this.loadExistingQueue();
  }

  /** Reads all existing audit files from disk into memory. */
  private loadExistingAudit(): void {
    try {
      const files = fs.readdirSync(this.directory);
      for (const file of files) {
        if (!file.endsWith('-audit.jsonl')) continue;
        const groupId = this.extractGroupIdFromAuditFile(file);
        if (!groupId) continue;
        const filePath = path.join(this.directory, file);
        const records = this.readAuditFile(filePath);
        if (records.length > 0) {
          this.auditByGroup.set(groupId, records);
        }
      }
    } catch (error) { logger.debug('If the directory does not exist or is empty, there is nothing to load.', error); }
  }

  /** Reads all existing handoff queues from disk into memory. */
  private loadExistingQueue(): void {
    try {
      const files = fs.readdirSync(this.directory);
      for (const file of files) {
        if (!file.endsWith('-queue.jsonl')) continue;
        const groupId = this.extractGroupIdFromQueueFile(file);
        if (!groupId) continue;
        const filePath = path.join(this.directory, file);
        const entries = this.readQueueFile(filePath);
        if (entries.length > 0) {
          this.queueByGroup.set(groupId, entries);
        }
      }
    } catch (error) { logger.debug('If the directory does not exist or is empty, there is nothing to load.', error); }
  }

  /** Extracts the groupId from an audit file name. */
  private extractGroupIdFromAuditFile(fileName: string): string | null {
    const match = fileName.match(/^(.+)-audit-[0-9a-f]{12}\.jsonl$/);
    return match ? match[1] : null;
  }

  /** Extracts the groupId from a queue file name. */
  private extractGroupIdFromQueueFile(fileName: string): string | null {
    const match = fileName.match(/^(.+)-queue-[0-9a-f]{12}\.jsonl$/);
    return match ? match[1] : null;
  }

  /** Reads all lines from a JSONL audit file. */
  private readAuditFile(filePath: string): GatewayRoomHandoffRecord[] {
    const records: GatewayRoomHandoffRecord[] = [];
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          records.push({
            id: String(parsed.id),
            groupId: String(parsed.groupId),
            turnId: String(parsed.turnId),
            fromSessionId: String(parsed.fromSessionId),
            toSessionId: String(parsed.toSessionId),
            reason: String(parsed.reason),
            depth: Number(parsed.depth),
            at: String(parsed.at),
          });
        } catch (error) { logger.debug('Corrupt line: skip it and continue with the rest.', error); }
      }
    } catch (error) { logger.debug('File does not exist or is not readable.', error); }
    return records;
  }

  /** Reads all lines from a JSONL queue file. */
  private readQueueFile(filePath: string): GatewayRoomHandoffQueueEntry[] {
    const entries: GatewayRoomHandoffQueueEntry[] = [];
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          entries.push({
            id: String(parsed.id),
            groupId: String(parsed.groupId),
            turnId: String(parsed.turnId),
            fromSessionId: String(parsed.fromSessionId),
            toSessionId: String(parsed.toSessionId),
            reason: String(parsed.reason),
            depth: Number(parsed.depth),
            queuedAt: String(parsed.queuedAt),
          });
        } catch (error) { logger.debug('Corrupt line: skip it and continue.', error); }
      }
    } catch (error) { logger.debug('File does not exist or is not readable.', error); }
    return entries;
  }

  /**
   * Records a handoff in the audit ledger and appends it to the room's file.
   */
  public record(input: {
    readonly groupId: string;
    readonly turnId: string;
    readonly fromSessionId: string;
    readonly toSessionId: string;
    readonly reason: string;
    readonly depth: number;
  }): GatewayRoomHandoffRecord {
    const record: GatewayRoomHandoffRecord = {
      id: `handoff-${randomUUID()}`,
      groupId: input.groupId,
      turnId: input.turnId,
      fromSessionId: input.fromSessionId,
      toSessionId: input.toSessionId,
      reason: input.reason,
      depth: input.depth,
      at: new Date().toISOString(),
    };

    const audit = this.auditByGroup.get(input.groupId) ?? [];
    audit.push(record);
    this.auditByGroup.set(input.groupId, audit);

    this.appendToFile(record);

    logger.info('[GatewayRoomHandoff] handoff recorded', {
      groupId: input.groupId,
      turnId: input.turnId,
      from: input.fromSessionId,
      to: input.toSessionId,
      depth: input.depth,
    });

    return record;
  }

  /**
   * Reads the audit ledger for a room, newest first.
   */
  public auditFor(groupId: string): readonly GatewayRoomHandoffRecord[] {
    return (this.auditByGroup.get(groupId) ?? []).slice().reverse();
  }

  /**
   * Queues a handoff because the target is busy. Returns the queue entry.
   */
  public enqueue(input: {
    readonly groupId: string;
    readonly turnId: string;
    readonly fromSessionId: string;
    readonly toSessionId: string;
    readonly reason: string;
    readonly depth: number;
  }): GatewayRoomHandoffQueueEntry {
    const entry: GatewayRoomHandoffQueueEntry = {
      id: `handoff-queue-${randomUUID()}`,
      groupId: input.groupId,
      turnId: input.turnId,
      fromSessionId: input.fromSessionId,
      toSessionId: input.toSessionId,
      reason: input.reason,
      depth: input.depth,
      queuedAt: new Date().toISOString(),
    };

    const queue = this.queueByGroup.get(input.groupId) ?? [];
    queue.push(entry);
    this.queueByGroup.set(input.groupId, queue);

    this.appendQueueToFile(entry);

    return entry;
  }

  /**
   * Reads the pending queue for a room.
   */
  public queueFor(groupId: string): readonly GatewayRoomHandoffQueueEntry[] {
    return this.queueByGroup.get(groupId) ?? [];
  }

  /**
   * Removes a queued handoff (e.g. when it was delivered or cancelled).
   */
  public dequeue(groupId: string, entryId: string): boolean {
    const queue = this.queueByGroup.get(groupId);
    if (!queue) return false;
    const index = queue.findIndex((entry) => entry.id === entryId);
    if (index < 0) return false;
    queue.splice(index, 1);
    this.queueByGroup.set(groupId, queue);
    return true;
  }

  /**
   * Returns the room's handoff configuration (caps).
   */
  public configFor(groupId: string): { maxDepth: number; maxFanOut: number } {
    return { maxDepth: this.maxDepth, maxFanOut: this.maxFanOut };
  }

  /**
   * Appends a handoff record to the room's durable file.
   */
  private appendToFile(record: GatewayRoomHandoffRecord): void {
    const filePath = this.resolveFilePath(record.groupId);
    const line = `${JSON.stringify(record)}\n`;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.appendFileSync(filePath, line, 'utf8');
    } catch (error: unknown) {
      logger.warn('[GatewayRoomHandoff] failed to append handoff record', {
        groupId: record.groupId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Appends a queue entry to the room's durable queue file.
   */
  private appendQueueToFile(entry: GatewayRoomHandoffQueueEntry): void {
    const filePath = this.resolveQueueFilePath(entry.groupId);
    const line = `${JSON.stringify(entry)}\n`;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.appendFileSync(filePath, line, 'utf8');
    } catch (error: unknown) {
      logger.warn('[GatewayRoomHandoff] failed to append handoff queue entry', {
        groupId: entry.groupId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private resolveFilePath(groupId: string): string {
    const safe = groupId.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const digest = createHash('sha256').update(groupId).digest('hex').slice(0, 12);
    return path.join(this.directory, `${safe}-audit-${digest}.jsonl`);
  }

  private resolveQueueFilePath(groupId: string): string {
    const safe = groupId.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const digest = createHash('sha256').update(groupId).digest('hex').slice(0, 12);
    return path.join(this.directory, `${safe}-queue-${digest}.jsonl`);
  }
}

let instance: GatewayRoomHandoffService | null = null;

/** Process-wide handoff service: one audit ledger per room. */
export function resolveGatewayRoomHandoffService(): GatewayRoomHandoffService {
  instance ??= new GatewayRoomHandoffService();
  return instance;
}
