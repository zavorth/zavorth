import { SpendingBucketSchema, type SpendingBucket } from '../model/SpendingBucketRules.js';
import {
  openUnifiedSqliteConnection,
  type ISqliteConnection,
} from '../../../shared/persistence/ISqliteConnection.js';
import {
  backupSqliteFileIfExists,
  runDomainSqliteMigrations,
  type DomainSqliteMigrationStep,
} from '../../../shared/persistence/DomainSqliteMigrator.js';
import type { VirtualCardGrant } from '../../governance/infrastructure/transaction/DisposableVirtualCardService.js';
import type { PendingPixCharge } from '../../governance/infrastructure/transaction/connectors/pix/PixUserPresenceRailAdapter.js';

export const VALUE_HUB_STORE_MIGRATIONS: readonly DomainSqliteMigrationStep[] = [
  {
    version: 1,
    name: 'value_hub_core_schema',
    upSql: `
      CREATE TABLE IF NOT EXISTS value_hub_buckets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        bucket_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS value_hub_cards (
        grant_id TEXT PRIMARY KEY,
        persona_id TEXT NOT NULL,
        merchant_domain TEXT NOT NULL,
        max_amount REAL NOT NULL,
        currency TEXT NOT NULL,
        surrogate_card_token TEXT NOT NULL,
        ttl_seconds INTEGER NOT NULL,
        single_use INTEGER NOT NULL,
        used INTEGER NOT NULL,
        burned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS value_hub_pix_charges (
        txid TEXT PRIMARY KEY,
        amount REAL NOT NULL,
        currency TEXT NOT NULL,
        merchant_name TEXT NOT NULL,
        pix_key TEXT NOT NULL,
        emv_payload TEXT NOT NULL,
        copia_e_cola TEXT NOT NULL,
        qr_visual TEXT NOT NULL,
        status TEXT NOT NULL,
        end_to_end_id TEXT,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
    `,
    downSql: `
      DROP TABLE IF EXISTS value_hub_pix_charges;
      DROP TABLE IF EXISTS value_hub_cards;
      DROP TABLE IF EXISTS value_hub_buckets;
    `,
  },
  {
    version: 2,
    name: 'value_hub_ledger_grants_intents',
    upSql: `
      CREATE TABLE IF NOT EXISTS value_hub_monthly_spend_ledger (
        id TEXT PRIMARY KEY,
        bucket_id TEXT NOT NULL,
        month_key TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL,
        recorded_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS value_hub_rail_grants (
        grant_id TEXT PRIMARY KEY,
        bucket_id TEXT NOT NULL,
        rail TEXT NOT NULL,
        max_amount REAL NOT NULL,
        currency TEXT NOT NULL,
        consumed INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS value_hub_pending_intents (
        approval_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        intent_json TEXT NOT NULL,
        bucket_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_value_hub_monthly_spend_bucket_month
        ON value_hub_monthly_spend_ledger (bucket_id, month_key);
    `,
    downSql: `
      DROP INDEX IF EXISTS idx_value_hub_monthly_spend_bucket_month;
      DROP TABLE IF EXISTS value_hub_pending_intents;
      DROP TABLE IF EXISTS value_hub_rail_grants;
      DROP TABLE IF EXISTS value_hub_monthly_spend_ledger;
    `,
  },
];

export interface StoredVirtualCardRecord {
  readonly grantId: string;
  readonly personaId: string;
  readonly merchantDomain: string;
  readonly maxAmount: number;
  readonly currency: string;
  readonly surrogateCardToken: string;
  readonly ttlSeconds: number;
  readonly singleUse: boolean;
  readonly used: boolean;
  readonly burned: boolean;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export class SqliteValueHubStore {
  readonly #db: ISqliteConnection;

  constructor(dbPathOrConn: string | ISqliteConnection) {
    if (typeof dbPathOrConn === 'string') {
      backupSqliteFileIfExists(dbPathOrConn);
      this.#db = openUnifiedSqliteConnection(dbPathOrConn);
    } else {
      this.#db = dbPathOrConn;
    }
    this.#migrate();
    this.#seedDefaultBucketIfEmpty();
  }

  #migrate(): void {
    runDomainSqliteMigrations(this.#db, 'value_hub', VALUE_HUB_STORE_MIGRATIONS);
  }

  #seedDefaultBucketIfEmpty(): void {
    const row = this.#db
      .prepare('SELECT COUNT(*) AS cnt FROM value_hub_buckets')
      .get() as { cnt: number } | undefined;
    if ((row?.cnt ?? 0) > 0) return;
    const defaultBucket = SpendingBucketSchema.parse({
      id: 'default',
      name: 'Default Workspace Allowance',
      description: 'Default spending allowance for agent-assisted payments',
      allowances: {
        monthlyLimit: 5000,
        maxPerTransaction: 500,
        autoApprovalThreshold: 50,
        currency: 'BRL',
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    this.upsertBucket(defaultBucket);
  }

  listBuckets(): SpendingBucket[] {
    const rows = this.#db
      .prepare('SELECT bucket_json FROM value_hub_buckets ORDER BY updated_at DESC')
      .all() as Array<{ bucket_json: string }>;
    return rows.map((row) => SpendingBucketSchema.parse(JSON.parse(row.bucket_json)));
  }

  upsertBucket(input: unknown): SpendingBucket {
    const parsed = SpendingBucketSchema.parse(input);
    const now = new Date().toISOString();
    const record: SpendingBucket = {
      ...parsed,
      createdAt: parsed.createdAt ?? now,
      updatedAt: now,
    };
    this.#db
      .prepare(
        `INSERT INTO value_hub_buckets (id, name, bucket_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           bucket_json = excluded.bucket_json,
           updated_at = excluded.updated_at`,
      )
      .run(record.id, record.name, JSON.stringify(record), now);
    return record;
  }

  listCards(): StoredVirtualCardRecord[] {
    const rows = this.#db
      .prepare('SELECT * FROM value_hub_cards ORDER BY created_at DESC')
      .all() as Array<{
      grant_id: string;
      persona_id: string;
      merchant_domain: string;
      max_amount: number;
      currency: string;
      surrogate_card_token: string;
      ttl_seconds: number;
      single_use: number;
      used: number;
      burned: number;
      created_at: string;
      expires_at: string;
    }>;
    return rows.map((r) => ({
      grantId: r.grant_id,
      personaId: r.persona_id,
      merchantDomain: r.merchant_domain,
      maxAmount: r.max_amount,
      currency: r.currency,
      surrogateCardToken: r.surrogate_card_token,
      ttlSeconds: r.ttl_seconds,
      singleUse: r.single_use === 1,
      used: r.used === 1,
      burned: r.burned === 1,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
    }));
  }

  saveCard(grant: VirtualCardGrant): StoredVirtualCardRecord {
    this.#db
      .prepare(
        `INSERT INTO value_hub_cards (
           grant_id, persona_id, merchant_domain, max_amount, currency,
           surrogate_card_token, ttl_seconds, single_use, used, burned, created_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT(grant_id) DO UPDATE SET
           used = excluded.used,
           expires_at = excluded.expires_at`,
      )
      .run(
        grant.grantId,
        grant.personaId,
        grant.merchantDomain,
        grant.maxAmount,
        grant.currency,
        grant.cardDetails.surrogateCardToken,
        grant.ttlSeconds,
        grant.singleUse ? 1 : 0,
        grant.used ? 1 : 0,
        grant.createdAt,
        grant.expiresAt,
      );
    return {
      grantId: grant.grantId,
      personaId: grant.personaId,
      merchantDomain: grant.merchantDomain,
      maxAmount: grant.maxAmount,
      currency: grant.currency,
      surrogateCardToken: grant.cardDetails.surrogateCardToken,
      ttlSeconds: grant.ttlSeconds,
      singleUse: grant.singleUse,
      used: grant.used,
      burned: false,
      createdAt: grant.createdAt,
      expiresAt: grant.expiresAt,
    };
  }

  burnCard(grantId: string): boolean {
    const result = this.#db
      .prepare('UPDATE value_hub_cards SET burned = 1, used = 1 WHERE grant_id = ?')
      .run(grantId);
    return Number(result.changes ?? 0) > 0;
  }

  listPixCharges(): PendingPixCharge[] {
    const rows = this.#db
      .prepare('SELECT * FROM value_hub_pix_charges ORDER BY created_at DESC')
      .all() as Array<{
      txid: string;
      amount: number;
      currency: string;
      merchant_name: string;
      pix_key: string;
      emv_payload: string;
      copia_e_cola: string;
      qr_visual: string;
      status: PendingPixCharge['status'];
      end_to_end_id: string | null;
      created_at: string;
      expires_at: string;
    }>;
    return rows.map((r) => ({
      txid: r.txid,
      amount: r.amount,
      currency: r.currency,
      merchantName: r.merchant_name,
      pixKey: r.pix_key,
      emvPayload: r.emv_payload,
      copiaECola: r.copia_e_cola,
      qrVisual: r.qr_visual,
      status: r.status,
      ...(r.end_to_end_id ? { endToEndId: r.end_to_end_id } : {}),
      createdAt: r.created_at,
      expiresAt: r.expires_at,
    }));
  }

  savePixCharge(charge: PendingPixCharge): PendingPixCharge {
    this.#db
      .prepare(
        `INSERT INTO value_hub_pix_charges (
           txid, amount, currency, merchant_name, pix_key, emv_payload,
           copia_e_cola, qr_visual, status, end_to_end_id, created_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(txid) DO UPDATE SET
           status = excluded.status,
           end_to_end_id = excluded.end_to_end_id`,
      )
      .run(
        charge.txid,
        charge.amount,
        charge.currency,
        charge.merchantName,
        charge.pixKey,
        charge.emvPayload,
        charge.copiaECola,
        charge.qrVisual,
        charge.status,
        charge.endToEndId ?? null,
        charge.createdAt,
        charge.expiresAt,
      );
    return charge;
  }

  updatePixChargeStatus(
    txid: string,
    status: PendingPixCharge['status'],
    endToEndId?: string,
  ): boolean {
    const result = this.#db
      .prepare('UPDATE value_hub_pix_charges SET status = ?, end_to_end_id = COALESCE(?, end_to_end_id) WHERE txid = ?')
      .run(status, endToEndId ?? null, txid);
    return Number(result.changes ?? 0) > 0;
  }

  close(): void {
    this.#db.close();
  }
}
