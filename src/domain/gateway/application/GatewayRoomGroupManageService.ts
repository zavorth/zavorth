/**
 * GatewayRoomGroupManageService — lets the LLM operate rooms through the gateway.
 *
 * Every operation goes through the same control-socket handlers (no parallel
 * path), and every operation is audited. The LLM never writes to a room
 * directly; it requests an operation and the host validates and executes it.
 *
 * Supported operations:
 *  - create: creates a new room (group) with optional policy and leader.
 *  - invite: adds a member to the room.
 *  - set_leader: sets the room leader (only when policy is 'lead').
 *  - set_policy: changes the room routing policy.
 *  - send: sends a message on behalf of the group (room.send).
 *
 * Every operation returns a structured success/error result and is recorded
 * in an audit log for traceability.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { envString } from '@zavorth/config/runtimeEnv';

import { logger } from '../../../logger.js';

export type GatewayRoomGroupManageOp =
  | 'create'
  | 'invite'
  | 'set_leader'
  | 'set_policy'
  | 'send';

export type GatewayRoomGroupManageResult =
  | { ok: true; op: GatewayRoomGroupManageOp; groupId: string; data: Record<string, unknown> }
  | { ok: false; op: GatewayRoomGroupManageOp; groupId: string; error: string };

export interface GatewayRoomGroupManageRecord {
  readonly id: string;
  readonly groupId: string;
  readonly op: GatewayRoomGroupManageOp;
  readonly actorSessionId: string;
  readonly params: Record<string, unknown>;
  readonly result: GatewayRoomGroupManageResult;
  readonly at: string;
}

export type GatewayRoomGroupManageOptions = {
  /** Directory where audit logs are written. */
  readonly directory?: string;
};

const DEFAULT_GROUP_MANAGE_DIR = path.resolve(process.cwd(), 'data', 'runtime', 'group-manage');

export class GatewayRoomGroupManageService {
  private readonly directory: string;
  private readonly recordsByGroup: Map<string, GatewayRoomGroupManageRecord[]> = new Map();

  constructor(options: GatewayRoomGroupManageOptions = {}) {
    this.directory = options.directory ?? envString('ZAVORTH_GROUP_MANAGE_DIR') ?? DEFAULT_GROUP_MANAGE_DIR;
    fs.mkdirSync(this.directory, { recursive: true });
    this.loadExistingRecords();
  }

  /**
   * Executes a group management operation. The LLM requests the operation;
   * the host validates and executes it through the existing handlers.
   */
  async manage(input: {
    readonly op: GatewayRoomGroupManageOp;
    readonly groupId: string;
    readonly actorSessionId: string;
    readonly params: Record<string, unknown>;
    /** Callback that performs the real operation (e.g. room.send, sessions.groups.update). */
    readonly execute: (op: GatewayRoomGroupManageOp, params: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }): Promise<GatewayRoomGroupManageResult> {
    let outcome: GatewayRoomGroupManageResult;
    try {
      const result = await input.execute(input.op, input.params);
      outcome = { ok: true, op: input.op, groupId: input.groupId, data: result };
    } catch (error: unknown) {
      outcome = {
        ok: false,
        op: input.op,
        groupId: input.groupId,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    const record: GatewayRoomGroupManageRecord = {
      id: `group-manage-${randomUUID()}`,
      groupId: input.groupId,
      op: input.op,
      actorSessionId: input.actorSessionId,
      params: input.params,
      result: outcome,
      at: new Date().toISOString(),
    };

    this.recordsByGroup.get(input.groupId)?.push(record) ?? this.recordsByGroup.set(input.groupId, [record]);
    this.appendToFile(record);

    logger.info('[GatewayRoomGroupManage] operation executed', {
      groupId: input.groupId,
      op: input.op,
      actor: input.actorSessionId,
      ok: record.result.ok,
    });

    return record.result;
  }

  /**
   * Retorna todos os registros de auditoria para um grupo, mais recentes primeiro.
   */
  auditFor(groupId: string): readonly GatewayRoomGroupManageRecord[] {
    return (this.recordsByGroup.get(groupId) ?? []).slice().reverse();
  }

  /** Loads existing records from disk so they survive restarts. */
  private loadExistingRecords(): void {
    try {
      const files = fs.readdirSync(this.directory);
      for (const file of files) {
        if (!file.endsWith('.jsonl')) continue;
        const groupId = this.extractGroupId(file);
        if (!groupId) continue;
        const records = this.readFile(path.join(this.directory, file));
        if (records.length > 0) {
          this.recordsByGroup.set(groupId, records);
        }
      }
    } catch (error) { logger.debug('Directory does not exist or is empty.', error); }
  }

  private extractGroupId(fileName: string): string | null {
    const match = fileName.match(/^(.+)-[0-9a-f]{12}\.jsonl$/);
    return match ? match[1] : null;
  }

  private readFile(filePath: string): GatewayRoomGroupManageRecord[] {
    const records: GatewayRoomGroupManageRecord[] = [];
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
            op: parsed.op,
            actorSessionId: String(parsed.actorSessionId),
            params: parsed.params ?? {},
            result: parsed.result,
            at: String(parsed.at),
          });
        } catch (error) { logger.debug('Corrupted line: skip it.', error); }
      }
    } catch (error) { logger.debug('File does not exist or is not readable.', error); }
    return records;
  }

  private appendToFile(record: GatewayRoomGroupManageRecord): void {
    const filePath = path.join(this.directory, `${record.groupId}-${this.hashGroupId(record.groupId)}.jsonl`);
    const line = `${JSON.stringify(record)}\n`;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.appendFileSync(filePath, line, 'utf8');
    } catch (error: unknown) {
      logger.warn('[GatewayRoomGroupManage] failed to append record', {
        groupId: record.groupId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private hashGroupId(groupId: string): string {
    // Simple, stable hash to avoid file-name collisions.
    let hash = 0;
    for (let i = 0; i < groupId.length; i++) {
      const char = groupId.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16).padStart(12, '0');
  }
}

let roomGroupManageInstance: GatewayRoomGroupManageService | null = null;

/** Process-wide singleton resolver for GatewayRoomGroupManageService. */
export function resolveGatewayRoomGroupManageService(): GatewayRoomGroupManageService {
  roomGroupManageInstance ??= new GatewayRoomGroupManageService();
  return roomGroupManageInstance;
}
