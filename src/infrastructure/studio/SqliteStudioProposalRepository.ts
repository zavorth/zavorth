import Database, { type Database as SqliteDatabase } from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

import {
  StudioProposalSchema,
  type StudioProposal,
} from '../../domain/studio/contracts/StudioContracts.js';
import type { StudioProposalRepository } from '../../domain/studio/application/StudioProposalRepository.js';

export interface SqliteStudioProposalRepositoryOptions {
  readonly database?: SqliteDatabase;
  readonly databasePath?: string;
}

export class SqliteStudioProposalRepository implements StudioProposalRepository {
  private readonly database: SqliteDatabase;
  private readonly ownsDatabase: boolean;

  public constructor(options: SqliteStudioProposalRepositoryOptions = {}) {
    const databasePath = options.databasePath ?? path.resolve(process.cwd(), 'data/runtime/studio/studio.sqlite');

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
      CREATE TABLE IF NOT EXISTS studio_proposals (
        proposal_id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        space_id TEXT NOT NULL,
        base_revision_id TEXT NOT NULL,
        status TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        proposal_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_studio_proposals_item
        ON studio_proposals(space_id, item_id, updated_at DESC);
    `);
  }

  public async create(proposal: StudioProposal): Promise<void> {
    const validatedProposal = StudioProposalSchema.parse(proposal);
    this.insert(validatedProposal);
  }

  public async get(proposalId: string): Promise<StudioProposal | null> {
    const row = this.database.prepare(
      'SELECT proposal_json FROM studio_proposals WHERE proposal_id = ?',
    ).get(proposalId) as { proposal_json: string } | undefined;

    if (!row) {
      return null;
    }

    let persistedValue: unknown;
    try {
      persistedValue = JSON.parse(row.proposal_json);
    } catch (error: unknown) {
      throw new Error(`Stored Studio proposal "${proposalId}" contains invalid JSON.`, { cause: error });
    }

    return StudioProposalSchema.parse(persistedValue);
  }

  public async listForItem(itemId: string): Promise<readonly StudioProposal[]> {
    const rows = this.database.prepare(
      'SELECT proposal_json FROM studio_proposals WHERE item_id = ? ORDER BY updated_at DESC',
    ).all(itemId) as Array<{ proposal_json: string }>;
    return rows.map((row) => this.parseProposal(row.proposal_json));
  }

  public async save(
    proposal: StudioProposal,
    expectedUpdatedAt: string,
    followupProposal?: StudioProposal,
  ): Promise<boolean> {
    const validatedProposal = StudioProposalSchema.parse(proposal);
    const validatedFollowup = followupProposal
      ? StudioProposalSchema.parse(followupProposal)
      : undefined;
    const transition = this.database.transaction(() => {
      const result = this.database.prepare(`
        UPDATE studio_proposals
        SET status = ?, updated_at = ?, proposal_json = ?
        WHERE proposal_id = ? AND updated_at = ?
      `).run(
        validatedProposal.status,
        validatedProposal.updatedAt,
        JSON.stringify(validatedProposal),
        validatedProposal.id,
        expectedUpdatedAt,
      );

      if (result.changes !== 1) {
        return false;
      }

      if (validatedFollowup) {
        this.insert(validatedFollowup);
      }

      return true;
    });

    return transition();
  }

  public close(): void {
    if (this.ownsDatabase) {
      this.database.close();
    }
  }

  private insert(proposal: StudioProposal): void {
    this.database.prepare(`
      INSERT INTO studio_proposals (
        proposal_id, item_id, space_id, base_revision_id, status, updated_at, proposal_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      proposal.id,
      proposal.target.itemId,
      proposal.target.spaceId,
      proposal.baseRevisionId,
      proposal.status,
      proposal.updatedAt,
      JSON.stringify(proposal),
    );
  }

  private parseProposal(serialized: string): StudioProposal {
    let persistedValue: unknown;
    try {
      persistedValue = JSON.parse(serialized) as unknown;
    } catch (error: unknown) {
      throw new Error('Stored Studio proposal contains invalid JSON.', { cause: error });
    }
    return StudioProposalSchema.parse(persistedValue);
  }
}
