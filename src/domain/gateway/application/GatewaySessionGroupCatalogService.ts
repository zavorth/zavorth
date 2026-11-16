/**
 * GatewaySessionGroupCatalogService — the host-side catalog of session groups
 * (multi-bot rooms) exposed by the control surface.
 *
 * A group is an owned collection of session ids with an optional leader. The
 * catalog is process-owned: loaded once, served from memory and written through
 * on mutation, so concurrent control-socket clients always see one revision.
 */
import fs from 'node:fs';
import path from 'node:path';
import { envString } from '@zavorth/config/runtimeEnv';

import { logger } from '../../../logger.js';

export type GatewaySessionGroupRecord = {
  readonly id: string;
  readonly name: string;
  readonly sessionIds: readonly string[];
  readonly leaderSessionId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type GatewaySessionGroupCreateInput = {
  readonly name: string;
  readonly sessionIds?: readonly string[];
  readonly leaderSessionId?: string | null;
};

export type GatewaySessionGroupUpdateInput = {
  readonly name?: string | null;
  readonly sessionIds?: readonly string[] | null;
  readonly leaderSessionId?: string | null;
};

type GatewaySessionGroupCatalogFile = {
  readonly version: 1;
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

  public create(input: GatewaySessionGroupCreateInput): GatewaySessionGroupRecord {
    const name = String(input.name || '').trim();
    if (!name) {
      throw new Error('sessions.groups.create requires a name.');
    }

    const now = new Date().toISOString();
    const sessionIds = normalizeSessionIds(input.sessionIds);
    const record: GatewaySessionGroupRecord = {
      id: `group-${crypto.randomUUID()}`,
      name,
      sessionIds,
      leaderSessionId: normalizeSessionId(input.leaderSessionId),
      createdAt: now,
      updatedAt: now,
    };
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

    const updated: GatewaySessionGroupRecord = {
      ...existing,
      name: input.name === undefined ? existing.name : String(input.name || '').trim() || existing.name,
      sessionIds: input.sessionIds === undefined ? existing.sessionIds : normalizeSessionIds(input.sessionIds),
      leaderSessionId:
        input.leaderSessionId === undefined ? existing.leaderSessionId : normalizeSessionId(input.leaderSessionId),
      updatedAt: new Date().toISOString(),
    };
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
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as GatewaySessionGroupCatalogFile;
      this.records = Array.isArray(parsed.groups) ? parsed.groups : [];
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn('[GatewaySessionGroupCatalog] group catalog unreadable; starting empty', {
          file: this.filePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      this.records = [];
    }
    return this.records;
  }

  private commit(records: readonly GatewaySessionGroupRecord[]): void {
    const payload: GatewaySessionGroupCatalogFile = { version: 1, groups: records };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    this.records = records;
  }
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