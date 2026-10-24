import Database, { type Database as SqliteDatabase } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  StudioActorSchema,
  StudioSpaceSchema,
  StudioSpaceMemberSchema,
  type StudioActor,
  type StudioSpace,
  type StudioSpaceMember,
  type StudioSpaceMemberRole,
} from '../../domain/studio/contracts/StudioContracts.js';
import type { StudioSpacePageQuery, StudioSpaceRepository } from '../../domain/studio/application/StudioSpaceRepository.js';

export interface SqliteStudioSpaceRepositoryOptions {
  readonly database?: SqliteDatabase;
  readonly databasePath?: string;
  readonly createId?: () => string;
  readonly now?: () => Date;
}

interface SpaceRow {
  space_id: string;
  owner_actor_id: string;
  name: string;
  owner_json: string;
  created_at: string;
  updated_at: string;
  is_default: number;
}

export class SqliteStudioSpaceRepository implements StudioSpaceRepository {
  private readonly database: SqliteDatabase;
  private readonly ownsDatabase: boolean;
  private readonly createId: () => string;
  private readonly now: () => Date;

  public constructor(options: SqliteStudioSpaceRepositoryOptions = {}) {
    const databasePath = options.databasePath ?? path.resolve(process.cwd(), 'data/runtime/studio/studio.sqlite');
    this.createId = options.createId ?? (() => 'space:' + randomUUID());
    this.now = options.now ?? (() => new Date());
    if (options.database) {
      this.database = options.database;
      this.ownsDatabase = false;
    } else {
      fs.mkdirSync(path.dirname(databasePath), { recursive: true });
      this.database = new Database(databasePath);
      this.ownsDatabase = true;
    }
    this.database.pragma('journal_mode = WAL');
    this.database.pragma('synchronous = NORMAL');
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS studio_spaces (
        space_id TEXT PRIMARY KEY,
        owner_actor_id TEXT NOT NULL,
        name TEXT NOT NULL,
        owner_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        is_default INTEGER NOT NULL CHECK (is_default IN (0, 1))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_spaces_default_owner
        ON studio_spaces(owner_actor_id) WHERE is_default = 1;
      CREATE INDEX IF NOT EXISTS idx_studio_spaces_updated
        ON studio_spaces(updated_at DESC, space_id);
      CREATE TABLE IF NOT EXISTS studio_space_members (
        space_id TEXT NOT NULL REFERENCES studio_spaces(space_id) ON DELETE CASCADE,
        actor_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('editor', 'commenter', 'viewer')),
        added_by_json TEXT NOT NULL,
        added_at TEXT NOT NULL,
        PRIMARY KEY (space_id, actor_id)
      );
      CREATE INDEX IF NOT EXISTS idx_studio_space_members_actor
        ON studio_space_members(actor_id, space_id);
    `);
    this.database.pragma('foreign_keys = ON');
  }

  public async get(spaceId: string): Promise<StudioSpace | null> {
    const row = this.getRow(spaceId);
    return row ? this.toSpace(row, 'owner') : null;
  }

  public async getRole(spaceId: string, actorId: string): Promise<'owner' | StudioSpaceMemberRole | null> {
    const row = this.database.prepare('SELECT owner_actor_id FROM studio_spaces WHERE space_id = ?').get(spaceId) as { owner_actor_id: string } | undefined;
    if (!row) return null;
    if (row.owner_actor_id === actorId) return 'owner';
    const member = this.database.prepare('SELECT role FROM studio_space_members WHERE space_id = ? AND actor_id = ?')
      .get(spaceId, actorId) as { role: StudioSpaceMemberRole } | undefined;
    return member?.role ?? null;
  }

  public async list(query: StudioSpacePageQuery): Promise<{ items: StudioSpace[]; nextCursor: string | null }> {
    const limit = Math.max(1, Math.min(100, Math.trunc(query.limit)));
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = this.database.prepare(`
      SELECT DISTINCT s.* FROM studio_spaces s
      LEFT JOIN studio_space_members m ON m.space_id = s.space_id AND m.actor_id = @actorId
      WHERE (s.owner_actor_id = @actorId OR m.actor_id IS NOT NULL)
        AND (@updatedAt IS NULL OR s.updated_at < @updatedAt OR (s.updated_at = @updatedAt AND s.space_id > @spaceId))
      ORDER BY s.updated_at DESC, s.space_id ASC LIMIT @limit
    `).all({ actorId: query.actorId, updatedAt: cursor?.updatedAt ?? null, spaceId: cursor?.spaceId ?? null, limit: limit + 1 }) as SpaceRow[];
    const hasMore = rows.length > limit;
    const selected = rows.slice(0, limit);
    return {
      items: selected.map((row) => this.toSpace(row, this.roleFromRow(row, query.actorId))),
      nextCursor: hasMore && selected.length ? encodeCursor(selected[selected.length - 1]!) : null,
    };
  }

  public async getDefaultForOwner(owner: StudioActor): Promise<StudioSpace> {
    const validatedOwner = StudioActorSchema.parse(owner);
    const timestamp = this.now().toISOString();
    this.database.prepare(`
      INSERT OR IGNORE INTO studio_spaces(space_id, owner_actor_id, name, owner_json, created_at, updated_at, is_default)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(this.createId(), validatedOwner.actorId, 'My Studio', JSON.stringify(validatedOwner), timestamp, timestamp);
    const row = this.database.prepare('SELECT * FROM studio_spaces WHERE owner_actor_id = ? AND is_default = 1')
      .get(validatedOwner.actorId) as SpaceRow | undefined;
    if (!row) throw new Error('Could not create or load the default Studio Space.');
    return this.toSpace(row, 'owner');
  }

  public async create(space: StudioSpace): Promise<void> {
    const valid = StudioSpaceSchema.parse(space);
    this.database.prepare(`
      INSERT INTO studio_spaces(space_id, owner_actor_id, name, owner_json, created_at, updated_at, is_default)
      VALUES (?, ?, ?, ?, ?, ?, 0)
    `).run(valid.id, valid.owner.actorId, valid.name, JSON.stringify(valid.owner), valid.createdAt, valid.updatedAt);
  }

  public async rename(spaceId: string, name: string, updatedAt: string): Promise<StudioSpace | null> {
    const result = this.database.prepare('UPDATE studio_spaces SET name = ?, updated_at = ? WHERE space_id = ?').run(name, updatedAt, spaceId);
    if (result.changes === 0) return null;
    return this.get(spaceId);
  }

  public async listMembers(spaceId: string): Promise<StudioSpaceMember[]> {
    const rows = this.database.prepare('SELECT actor_id, role, added_by_json, added_at FROM studio_space_members WHERE space_id = ? ORDER BY added_at, actor_id')
      .all(spaceId) as Array<{ actor_id: string; role: StudioSpaceMemberRole; added_by_json: string; added_at: string }>;
    return rows.map((row) => StudioSpaceMemberSchema.parse({
      actorId: row.actor_id, role: row.role, addedBy: StudioActorSchema.parse(JSON.parse(row.added_by_json)), addedAt: row.added_at,
    }));
  }

  public async addMember(spaceId: string, actorId: string, role: StudioSpaceMemberRole, addedBy: StudioActor, addedAt: string): Promise<void> {
    const validatedActor = StudioActorSchema.parse(addedBy);
    if (!this.getRow(spaceId)) {
      throw new Error(`Studio Space "${spaceId}" was not found.`);
    }
    const transaction = this.database.transaction(() => {
      this.database.prepare(`
        INSERT INTO studio_space_members(space_id, actor_id, role, added_by_json, added_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(space_id, actor_id) DO UPDATE SET role = excluded.role, added_by_json = excluded.added_by_json, added_at = excluded.added_at
      `).run(spaceId, actorId, role, JSON.stringify(validatedActor), addedAt);
      this.database.prepare('UPDATE studio_spaces SET updated_at = ? WHERE space_id = ?').run(addedAt, spaceId);
    });
    transaction();
  }

  public async removeMember(spaceId: string, actorId: string): Promise<boolean> {
    const transaction = this.database.transaction(() => {
      const result = this.database.prepare('DELETE FROM studio_space_members WHERE space_id = ? AND actor_id = ?').run(spaceId, actorId);
      if (result.changes) this.database.prepare('UPDATE studio_spaces SET updated_at = ? WHERE space_id = ?').run(this.now().toISOString(), spaceId);
      return result.changes > 0;
    });
    return transaction();
  }

  public close(): void {
    if (this.ownsDatabase) this.database.close();
  }

  private getRow(spaceId: string): SpaceRow | undefined {
    return this.database.prepare('SELECT * FROM studio_spaces WHERE space_id = ?').get(spaceId) as SpaceRow | undefined;
  }

  private roleFromRow(row: SpaceRow, actorId: string): 'owner' | StudioSpaceMemberRole {
    if (row.owner_actor_id === actorId) return 'owner';
    const member = this.database.prepare('SELECT role FROM studio_space_members WHERE space_id = ? AND actor_id = ?').get(row.space_id, actorId) as { role: StudioSpaceMemberRole } | undefined;
    if (!member) throw new Error('Studio Space membership changed while listing.');
    return member.role;
  }

  private toSpace(row: SpaceRow, currentRole: 'owner' | StudioSpaceMemberRole): StudioSpace {
    const memberCount = this.database.prepare('SELECT COUNT(*) AS count FROM studio_space_members WHERE space_id = ?').get(row.space_id) as { count: number };
    return StudioSpaceSchema.parse({
      id: row.space_id, name: row.name, owner: StudioActorSchema.parse(JSON.parse(row.owner_json)),
      createdAt: row.created_at, updatedAt: row.updated_at, isDefault: row.is_default === 1,
      currentRole, memberCount: memberCount.count + 1,
    });
  }
}

function encodeCursor(row: SpaceRow): string {
  return Buffer.from(JSON.stringify([row.updated_at, row.space_id]), 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { updatedAt: string; spaceId: string } {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== 'string' || typeof value[1] !== 'string') throw new Error('shape');
    return { updatedAt: value[0], spaceId: value[1] };
  } catch {
    throw new Error('Studio Space cursor is invalid.');
  }
}
