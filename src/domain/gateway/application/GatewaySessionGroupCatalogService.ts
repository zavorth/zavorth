/**
 * GatewaySessionGroupCatalogService — the host-side catalog of session groups
 * (multi-bot rooms) exposed by the control surface.
 *
 * A group is an owned collection of session ids with an optional leader and a
 * routing policy: the room is an entity that knows who should answer, not a
 * bag of ids the client fans out on its own. The catalog is process-owned:
 * loaded once, served from memory and written through on mutation, so
 * concurrent control-socket clients always see one revision.
 *
 * The file format is versioned. Version 1 had no routing policy — those rooms
 * answered everyone — so the migration to version 2 gives them the explicit
 * `everyone` policy, preserving the old behavior exactly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { envString } from '@zavorth/config/runtimeEnv';

import { logger } from '../../../logger.js';
import {
  isGatewayRoomRoutingPolicy,
  type GatewayRoomMember,
  type GatewayRoomRoutingPolicy,
} from './GatewayRoomRoutingService.js';

export type GatewaySessionGroupRecord = {
  readonly id: string;
  readonly name: string;
  readonly routing: GatewayRoomRoutingPolicy;
  readonly sessionIds: readonly string[];
  readonly leaderSessionId: string | null;
  readonly members?: readonly GatewayRoomMember[];
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type GatewaySessionGroupCreateInput = {
  readonly name: string;
  readonly sessionIds?: readonly string[];
  readonly leaderSessionId?: string | null;
  readonly routing?: GatewayRoomRoutingPolicy;
  readonly members?: readonly GatewayRoomMember[];
};

export type GatewaySessionGroupUpdateInput = {
  readonly name?: string | null;
  readonly sessionIds?: readonly string[] | null;
  readonly leaderSessionId?: string | null;
  /** Omitted keeps the current policy; pass a policy explicitly to change it. */
  readonly routing?: GatewayRoomRoutingPolicy | null;
  readonly members?: readonly GatewayRoomMember[];
};

const CATALOG_FILE_VERSION = 2;
const DEFAULT_ROUTING_POLICY: GatewayRoomRoutingPolicy = 'everyone';

type GatewaySessionGroupCatalogFile = {
  readonly version: number;
  readonly groups: readonly GatewaySessionGroupRecord[];
};

export class GatewaySessionGroupCatalogService {
  private readonly filePath: string;
  private records: readonly GatewaySessionGroupRecord[] | null = null;

  constructor(filePath?: string) {
    this.filePath =
      filePath ??
      envString('ZAVORTH_GATEWAY_SESSION_GROUPS_FILE') ??
      path.resolve(process.cwd(), 'data', 'runtime', 'gateway-session-groups.json');
  }

  public list(): readonly GatewaySessionGroupRecord[] {
    return this.load();
  }

  /** One room by id; null when the id is unknown. */
  public find(id: string): GatewaySessionGroupRecord | null {
    const groupId = String(id || '').trim();
    if (!groupId) {
      return null;
    }
    return this.load().find((group) => group.id === groupId) ?? null;
  }

  public create(input: GatewaySessionGroupCreateInput): GatewaySessionGroupRecord {
    const name = String(input.name || '').trim();
    if (!name) {
      throw new Error('sessions.groups.create requires a name.');
    }

    const now = new Date().toISOString();
    const sessionIds = normalizeSessionIds(input.sessionIds ?? input.members?.map((member) => member.sessionId));
    const members = normalizeRoomMembers(input.members, sessionIds);
    const record: GatewaySessionGroupRecord = {
      id: `group-${crypto.randomUUID()}`,
      name,
      routing: input.routing === undefined ? DEFAULT_ROUTING_POLICY : input.routing,
      sessionIds,
      leaderSessionId: normalizeSessionId(input.leaderSessionId),
      ...(members.length > 0 ? { members } : {}),
      createdAt: now,
      updatedAt: now,
    };
    assertValidGroupState(record);
    this.commit([...this.load(), record]);
    return record;
  }

  public update(id: string, input: GatewaySessionGroupUpdateInput): GatewaySessionGroupRecord | null {
    const groupId = String(id || '').trim();
    if (!groupId) {
      throw new Error('sessions.groups.update requires groupId.');
    }

    const current = this.load();
    const existing = current.find((group) => group.id === groupId);
    if (!existing) {
      return null;
    }

    const sessionIds = input.sessionIds === undefined ? existing.sessionIds : normalizeSessionIds(input.sessionIds);
    const retainedMembers = input.members === undefined
      ? (existing.members ?? []).filter((member) => sessionIds.includes(member.sessionId))
      : input.members;
    const members = normalizeRoomMembers(retainedMembers, sessionIds);
    const updated: GatewaySessionGroupRecord = {
      ...existing,
      name: input.name === undefined ? existing.name : String(input.name || '').trim() || existing.name,
      sessionIds,
      leaderSessionId:
        input.leaderSessionId === undefined ? existing.leaderSessionId : normalizeSessionId(input.leaderSessionId),
      routing:
        input.routing === undefined || input.routing === null ? existing.routing : input.routing,
      members: members.length > 0 ? members : undefined,
      updatedAt: new Date().toISOString(),
    };
    assertValidGroupState(updated);
    this.commit(current.map((group) => (group.id === groupId ? updated : group)));
    return updated;
  }

  public delete(id: string): boolean {
    const groupId = String(id || '').trim();
    if (!groupId) {
      throw new Error('sessions.groups.delete requires groupId.');
    }

    const current = this.load();
    const remaining = current.filter((group) => group.id !== groupId);
    if (remaining.length === current.length) {
      return false;
    }
    this.commit(remaining);
    return true;
  }

  private load(): readonly GatewaySessionGroupRecord[] {
    if (this.records) {
      return this.records;
    }
    const raw = this.readCatalogFile();
    if (raw === null) {
      this.records = [];
      return this.records;
    }
    this.records = this.migrate(raw);
    return this.records;
  }

  /**
   * Reads the stored file and brings it to the current version. A version 1
   * file has no routing policy: those rooms answered everyone, so they get the
   * explicit `everyone` policy and the file is rewritten in place.
   */
  private migrate(raw: unknown): readonly GatewaySessionGroupRecord[] {
    const file = (raw ?? {}) as { version?: unknown; groups?: unknown };
    const groups = Array.isArray(file.groups) ? file.groups : [];
    const records = groups.map((group) => normalizeStoredGroup(group));
    const version = Number(file.version ?? 1);
    if (version < CATALOG_FILE_VERSION) {
      this.commit(records);
    }
    return records;
  }

  private readCatalogFile(): unknown | null {
    try {
      return JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn('[GatewaySessionGroupCatalog] group catalog unreadable; starting empty', {
          file: this.filePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return null;
    }
  }

  private commit(records: readonly GatewaySessionGroupRecord[]): void {
    const payload: GatewaySessionGroupCatalogFile = { version: CATALOG_FILE_VERSION, groups: records };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    this.records = records;
  }
}

/**
 * The invariants every room must satisfy. They are checked on write only:
 * a stored room from an older version keeps working until somebody edits it.
 */
function assertValidGroupState(record: {
  readonly id: string;
  readonly routing: GatewayRoomRoutingPolicy;
  readonly sessionIds: readonly string[];
  readonly leaderSessionId: string | null;
}): void {
  if (!isGatewayRoomRoutingPolicy(record.routing)) {
    throw new Error(`Unknown room routing policy: ${String(record.routing)}.`);
  }
  if (record.routing === 'lead' && !record.leaderSessionId) {
    throw new Error(
      `Session group "${record.id}" uses the "lead" routing policy and needs a leader session.`,
    );
  }
  if (
    record.leaderSessionId &&
    record.sessionIds.length > 0 &&
    !record.sessionIds.includes(record.leaderSessionId)
  ) {
    throw new Error(`Session group "${record.id}" has a leader that is not one of its members.`);
  }
}

function normalizeStoredGroup(group: unknown): GatewaySessionGroupRecord {
  const record = (group ?? {}) as Record<string, unknown>;
  const id = String(record.id ?? '').trim();
  const name = String(record.name ?? '').trim();
  if (!id || !name) {
    throw new Error('Session group catalog contains a record without id or name.');
  }
  const routing = record.routing === undefined || record.routing === null
    ? DEFAULT_ROUTING_POLICY
    : record.routing;
  if (!isGatewayRoomRoutingPolicy(routing)) {
    throw new Error(`Session group "${id}" has an unknown routing policy: ${String(routing)}.`);
  }
  const memberIds = Array.isArray(record.sessionIds)
    ? record.sessionIds.map((value) => String(value ?? ''))
    : [];
  const createdAt = String(record.createdAt ?? '').trim() || new Date().toISOString();
  const updatedAt = String(record.updatedAt ?? '').trim() || createdAt;
  const sessionIds = normalizeSessionIds(memberIds);
  const members = normalizeRoomMembers(record.members, sessionIds);
  return {
    id,
    name,
    routing,
    sessionIds,
    leaderSessionId: normalizeSessionId(
      typeof record.leaderSessionId === 'string' ? record.leaderSessionId : null,
    ),
    ...(members.length > 0 ? { members } : {}),
    createdAt,
    updatedAt,
  };
}

function normalizeRoomMembers(
  values: unknown,
  sessionIds: readonly string[],
): readonly GatewayRoomMember[] {
  if (values === undefined || values === null) return [];
  if (!Array.isArray(values)) throw new Error('Session group members must be an array.');
  const allowed = new Set(sessionIds);
  const seen = new Set<string>();
  return values.map((value) => {
    const record = (value ?? {}) as Record<string, unknown>;
    const sessionId = String(record.sessionId ?? '').trim();
    if (!sessionId || !allowed.has(sessionId) || seen.has(sessionId)) {
      throw new Error(`Session group has an invalid or duplicate member profile: "${sessionId}".`);
    }
    seen.add(sessionId);
    return {
      sessionId,
      ...optionalMemberField(record, 'agentId'),
      ...optionalMemberField(record, 'name'),
      ...optionalMemberField(record, 'role'),
    };
  });
}

function optionalMemberField(
  record: Record<string, unknown>,
  field: 'agentId' | 'name' | 'role',
): Partial<Pick<GatewayRoomMember, 'agentId' | 'name' | 'role'>> {
  const value = String(record[field] ?? '').trim();
  return value ? { [field]: value } : {};
}

function normalizeSessionId(value: string | null | undefined): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeSessionIds(values: readonly string[] | null | undefined): readonly string[] {
  if (values === null) return [];
  const seen = new Set<string>();
  for (const value of values ?? []) {
    const sessionId = normalizeSessionId(value);
    if (sessionId) seen.add(sessionId);
  }
  return [...seen];
}

let instance: GatewaySessionGroupCatalogService | null = null;

/** Process-wide catalog: loaded once, written through on mutation. */
export function resolveGatewaySessionGroupCatalog(): GatewaySessionGroupCatalogService {
  instance ??= new GatewaySessionGroupCatalogService();
  return instance;
}
