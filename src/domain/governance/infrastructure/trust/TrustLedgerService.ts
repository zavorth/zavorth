import fs from 'node:fs';
import path from 'node:path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import { logger } from '../../../../logger.js';
import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
} from '../lifecycle/SystemLifecycleBus.js';
import type { ApprovalReceipt } from '../../../../contracts/approval/UnifiedApprovalContract.js';
import type { ApprovalPostureRiskLevel } from '../../posture/ApprovalPostureContract.js';
import {
  type TrustGraduationTier,
  type TrustLedgerPolicy,
  type TrustReputationRecord,
  type TrustEvaluationResult,
  type TrustUsageSignal,
  DEFAULT_TRUST_LEDGER_POLICY,
} from '../../../../contracts/trust/TrustLedgerContract.js';

export interface TrustLedgerServiceOptions {
  readonly db?: SQLiteDatabase;
  readonly dbPath?: string;
  readonly now?: () => Date;
  readonly lifecycleBus?: SystemLifecycleBus;
  readonly policy?: TrustLedgerPolicy;
}

interface TrustLedgerRow {
  entity_id: string;
  namespace: string;
  current_tier: string;
  clean_receipt_count: number;
  failure_count: number;
  evidence_receipt_ids_json: string;
  last_graduated_at: string | null;
  last_demoted_at: string | null;
  last_evaluated_at: string;
  metadata_json: string;
}

export class TrustLedgerService {
  private static defaultService: TrustLedgerService | null = null;
  private readonly db: SQLiteDatabase;
  private readonly ownsDb: boolean;
  private readonly now: () => Date;
  private readonly lifecycleBus: SystemLifecycleBus;
  private readonly policy: TrustLedgerPolicy;

  constructor(options: TrustLedgerServiceOptions = {}) {
    this.now = options.now ?? (() => new Date());
    this.lifecycleBus = options.lifecycleBus ?? getSystemLifecycleBus();
    this.policy = options.policy ?? DEFAULT_TRUST_LEDGER_POLICY;

    if (options.db) {
      this.db = options.db;
      this.ownsDb = false;
    } else if (options.dbPath) {
      if (options.dbPath !== ':memory:') {
        const dir = path.dirname(options.dbPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
      }
      this.db = new DatabaseLib(options.dbPath);
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
      this.ownsDb = true;
    } else {
      this.db = Database.getInstanceSync().getRawDb();
      this.ownsDb = false;
    }

    TrustLedgerService.ensureSchema(this.db);
  }

  public static ensureSchema(db: SQLiteDatabase): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS trust_ledger (
        entity_id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        current_tier TEXT NOT NULL DEFAULT 'base',
        clean_receipt_count INTEGER NOT NULL DEFAULT 0,
        failure_count INTEGER NOT NULL DEFAULT 0,
        evidence_receipt_ids_json TEXT NOT NULL DEFAULT '[]',
        last_graduated_at TEXT,
        last_demoted_at TEXT,
        last_evaluated_at TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}'
      );
      CREATE INDEX IF NOT EXISTS idx_trust_ledger_namespace ON trust_ledger(namespace);
      CREATE INDEX IF NOT EXISTS idx_trust_ledger_tier ON trust_ledger(current_tier);

      CREATE TABLE IF NOT EXISTS trust_ledger_receipts (
        receipt_id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        choice TEXT NOT NULL,
        recorded_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_trust_ledger_receipts_entity ON trust_ledger_receipts(entity_id);
    `);
  }

  public static isTestEnvironment(): boolean {
    return process.env.NODE_ENV === 'test';
  }

  public static getDefaultService(): TrustLedgerService {
    if (!TrustLedgerService.defaultService) {
      if (TrustLedgerService.isTestEnvironment()) {
        TrustLedgerService.defaultService = new TrustLedgerService({ dbPath: ':memory:' });
      } else {
        TrustLedgerService.defaultService = new TrustLedgerService();
      }
    }
    return TrustLedgerService.defaultService;
  }

  public static setDefaultService(service: TrustLedgerService | null): void {
    TrustLedgerService.defaultService = service;
  }

  public static resetDefaultService(): void {
    if (TrustLedgerService.defaultService) {
      if (TrustLedgerService.defaultService.ownsDb) {
        try {
          TrustLedgerService.defaultService.close();
        } catch (error: unknown) {
          const err = error instanceof Error ? error : new Error(String(error));
          logger.warn('Failed to close default trust ledger service during reset', { error: err.message });
        }
      }
      TrustLedgerService.defaultService = null;
    }
  }

  public static createIsolatedTestService(): TrustLedgerService {
    return new TrustLedgerService({ dbPath: ':memory:' });
  }

  public static clearForTests(): void {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('clearForTests is only allowed in test environment');
    }
    TrustLedgerService.getDefaultService().clearForTests();
  }

  public getPolicy(): TrustLedgerPolicy {
    return this.policy;
  }

  public getReputation(entityId: string): TrustReputationRecord | null {
    const normalized = this.normalizeEntityId(entityId);
    const row = this.db.prepare(`SELECT * FROM trust_ledger WHERE entity_id = ?`).get(normalized) as
      | TrustLedgerRow
      | undefined;
    return row ? this.mapRow(row) : null;
  }

  public listAllReputations(): readonly TrustReputationRecord[] {
    const rows = this.db.prepare(`SELECT * FROM trust_ledger ORDER BY entity_id ASC`).all() as TrustLedgerRow[];
    return rows.map((r) => this.mapRow(r));
  }

  public recordReceipt(receipt: ApprovalReceipt, explicitEntityId?: string): TrustReputationRecord {
    const entityId = this.normalizeEntityId(explicitEntityId || receipt.target);
    const namespace = this.deriveNamespace(entityId);
    const nowIso = this.now().toISOString();

    const existingReceipt = this.db
      .prepare(`SELECT receipt_id FROM trust_ledger_receipts WHERE receipt_id = ?`)
      .get(receipt.receiptId);
    if (existingReceipt) {
      const existingRecord = this.getReputation(entityId);
      if (existingRecord) {
        return existingRecord;
      }
    }

    this.db
      .prepare(
        `INSERT OR IGNORE INTO trust_ledger_receipts (receipt_id, entity_id, choice, recorded_at) VALUES (?, ?, ?, ?)`,
      )
      .run(receipt.receiptId, entityId, receipt.choice, nowIso);

    const currentRecord = this.getReputation(entityId) ?? {
      entityId,
      namespace,
      currentTier: 'base' as TrustGraduationTier,
      cleanReceiptCount: 0,
      failureCount: 0,
      evidenceReceiptIds: [],
      lastGraduatedAt: null,
      lastDemotedAt: null,
      lastEvaluatedAt: nowIso,
      metadata: {},
    };

    if (receipt.choice === 'deny') {
      return this.executeDemotion(
        entityId,
        namespace,
        currentRecord,
        receipt.reason || 'Decision receipt denial',
        receipt.receiptId,
        nowIso,
      );
    }

    const updatedCleanCount = currentRecord.cleanReceiptCount + 1;
    const updatedEvidence = [receipt.receiptId, ...currentRecord.evidenceReceiptIds].slice(0, 100);

    let nextTier = currentRecord.currentTier;
    let didGraduate = false;

    for (const rule of this.policy.promoteAfter) {
      if (rule.fromTier === nextTier && updatedCleanCount >= rule.promoteAfter) {
        nextTier = rule.toTier;
        didGraduate = true;
      }
    }

    const graduatedAt = didGraduate ? nowIso : currentRecord.lastGraduatedAt;

    this.db
      .prepare(
        `INSERT OR REPLACE INTO trust_ledger (
          entity_id, namespace, current_tier, clean_receipt_count, failure_count,
          evidence_receipt_ids_json, last_graduated_at, last_demoted_at, last_evaluated_at, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entityId,
        namespace,
        nextTier,
        updatedCleanCount,
        currentRecord.failureCount,
        JSON.stringify(updatedEvidence),
        graduatedAt,
        currentRecord.lastDemotedAt,
        nowIso,
        JSON.stringify(currentRecord.metadata),
      );

    if (didGraduate) {
      this.lifecycleBus.publish('trust:graduated', {
        entityId,
        namespace,
        previousTier: currentRecord.currentTier,
        newTier: nextTier,
        evidenceIds: updatedEvidence,
        graduatedAt: nowIso,
        reason: `Graduated to tier "${nextTier}" with ${updatedCleanCount} clean receipts.`,
      });
    }

    return {
      entityId,
      namespace,
      currentTier: nextTier,
      cleanReceiptCount: updatedCleanCount,
      failureCount: currentRecord.failureCount,
      evidenceReceiptIds: updatedEvidence,
      lastGraduatedAt: graduatedAt,
      lastDemotedAt: currentRecord.lastDemotedAt,
      lastEvaluatedAt: nowIso,
      metadata: currentRecord.metadata,
    };
  }

  public recordFault(entityId: string, reason: string, faultEventId?: string): TrustReputationRecord {
    const normalized = this.normalizeEntityId(entityId);
    const namespace = this.deriveNamespace(normalized);
    const nowIso = this.now().toISOString();
    const current = this.getReputation(normalized) ?? {
      entityId: normalized,
      namespace,
      currentTier: 'base' as TrustGraduationTier,
      cleanReceiptCount: 0,
      failureCount: 0,
      evidenceReceiptIds: [],
      lastGraduatedAt: null,
      lastDemotedAt: null,
      lastEvaluatedAt: nowIso,
      metadata: {},
    };

    return this.executeDemotion(normalized, namespace, current, reason, faultEventId, nowIso);
  }

  public recordUsageSignal(signal: TrustUsageSignal): TrustReputationRecord | null {
    const entityId = this.normalizeEntityId(signal.entityId);

    if (signal.failures > 0 && this.policy.demoteOn.demoteOnFailure) {
      return this.recordFault(
        entityId,
        `Demoted by curator usage signals reporting ${signal.failures} failure(s)`,
      );
    }

    if (signal.receiptIds && signal.receiptIds.length > 0) {
      let record: TrustReputationRecord | null = null;
      for (const receiptId of signal.receiptIds) {
        record = this.recordReceipt(
          {
            receiptId,
            approvalId: `appr-signal-${receiptId}`,
            target: entityId,
            choice: 'allow',
            scope: 'once',
            resolvedBy: 'curator_usage_signal',
            resolvedAt: signal.timestamp || this.now().toISOString(),
          },
          entityId,
        );
      }
      return record;
    }

    return this.getReputation(entityId);
  }

  public evaluateTrust(params: {
    readonly entityId: string;
    readonly riskLevel: ApprovalPostureRiskLevel;
    readonly postureProfileId?: string;
  }): TrustEvaluationResult {
    const entityId = this.normalizeEntityId(params.entityId);
    const risk = params.riskLevel;

    if (risk === 'critical' || risk === 'unknown') {
      return {
        eligible: false,
        entityId,
        currentTier: 'base',
        effectiveTier: 'base',
        reason: 'Critical and unknown risk actions are permanently prohibited from automated trust bypass.',
        evidenceReceiptIds: [],
        postureCeilingRespected: true,
      };
    }

    const record = this.getReputation(entityId);
    if (!record) {
      return {
        eligible: false,
        entityId,
        currentTier: 'base',
        effectiveTier: 'base',
        reason: 'No trust reputation record found for entity; explicit approval required.',
        evidenceReceiptIds: [],
        postureCeilingRespected: true,
      };
    }

    const postureProfile = (params.postureProfileId || 'default').toLowerCase();
    const postureCeiling = this.policy.postureCeilings[postureProfile] ?? 'medium';

    const currentRank = this.tierRank(record.currentTier);
    const ceilingRank = this.tierRank(postureCeiling);
    const effectiveRank = Math.min(currentRank, ceilingRank);
    const effectiveTier = this.rankToTier(effectiveRank);

    const requiredRiskRank = this.riskRank(risk);
    const postureCeilingRespected = currentRank <= ceilingRank;

    if (effectiveRank >= requiredRiskRank && requiredRiskRank > 0) {
      return {
        eligible: true,
        entityId,
        currentTier: record.currentTier,
        effectiveTier,
        reason: `auto_approved: ${record.cleanReceiptCount} clean receipts; tier graduated; posture ceiling respected`,
        evidenceReceiptIds: record.evidenceReceiptIds,
        postureCeilingRespected,
      };
    }

    let failureReason: string;
    if (currentRank > ceilingRank) {
      failureReason = `Posture profile "${postureProfile}" ceiling (${postureCeiling}) caps automated trust below required risk level "${risk}".`;
    } else {
      failureReason = `Entity trust tier "${record.currentTier}" is insufficient for action risk level "${risk}".`;
    }

    return {
      eligible: false,
      entityId,
      currentTier: record.currentTier,
      effectiveTier,
      reason: failureReason,
      evidenceReceiptIds: record.evidenceReceiptIds,
      postureCeilingRespected,
    };
  }

  public clearForTests(): void {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('clearForTests is only allowed in test environment');
    }
    this.db.prepare(`DELETE FROM trust_ledger_receipts`).run();
    this.db.prepare(`DELETE FROM trust_ledger`).run();
  }

  public close(): void {
    if (this.ownsDb) {
      this.db.close();
    }
  }

  private executeDemotion(
    entityId: string,
    namespace: string,
    currentRecord: TrustReputationRecord,
    reason: string,
    faultEventId: string | undefined,
    nowIso: string,
  ): TrustReputationRecord {
    const fallbackTier = this.policy.demoteOn.fallbackTier;
    const updatedFailureCount = currentRecord.failureCount + 1;

    this.db
      .prepare(
        `INSERT OR REPLACE INTO trust_ledger (
          entity_id, namespace, current_tier, clean_receipt_count, failure_count,
          evidence_receipt_ids_json, last_graduated_at, last_demoted_at, last_evaluated_at, metadata_json
        ) VALUES (?, ?, ?, 0, ?, '[]', ?, ?, ?, ?)`,
      )
      .run(
        entityId,
        namespace,
        fallbackTier,
        updatedFailureCount,
        currentRecord.lastGraduatedAt,
        nowIso,
        nowIso,
        JSON.stringify(currentRecord.metadata),
      );

    this.lifecycleBus.publish('trust:demoted', {
      entityId,
      namespace,
      previousTier: currentRecord.currentTier,
      newTier: fallbackTier,
      faultEventId,
      demotedAt: nowIso,
      reason,
    });

    return {
      entityId,
      namespace,
      currentTier: fallbackTier,
      cleanReceiptCount: 0,
      failureCount: updatedFailureCount,
      evidenceReceiptIds: [],
      lastGraduatedAt: currentRecord.lastGraduatedAt,
      lastDemotedAt: nowIso,
      lastEvaluatedAt: nowIso,
      metadata: currentRecord.metadata,
    };
  }

  private mapRow(row: TrustLedgerRow): TrustReputationRecord {
    let parsedEvidence: string[] = [];
    try {
      const raw = JSON.parse(row.evidence_receipt_ids_json || '[]') as unknown;
      if (Array.isArray(raw)) {
        parsedEvidence = raw.map((item) => String(item));
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.warn('Failed to parse evidence_receipt_ids_json for trust ledger row', {
        entityId: row.entity_id,
        error: err.message,
      });
      parsedEvidence = [];
    }

    let parsedMetadata: Record<string, unknown> = {};
    try {
      const raw = JSON.parse(row.metadata_json || '{}') as unknown;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        parsedMetadata = raw as Record<string, unknown>;
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.warn('Failed to parse metadata_json for trust ledger row', {
        entityId: row.entity_id,
        error: err.message,
      });
      parsedMetadata = {};
    }

    return {
      entityId: row.entity_id,
      namespace: row.namespace,
      currentTier: row.current_tier as TrustGraduationTier,
      cleanReceiptCount: row.clean_receipt_count,
      failureCount: row.failure_count,
      evidenceReceiptIds: parsedEvidence,
      lastGraduatedAt: row.last_graduated_at,
      lastDemotedAt: row.last_demoted_at,
      lastEvaluatedAt: row.last_evaluated_at,
      metadata: parsedMetadata,
    };
  }

  private normalizeEntityId(raw: string): string {
    return String(raw || '').trim().toLowerCase();
  }

  private deriveNamespace(entityId: string): string {
    const parts = entityId.split(':');
    return parts.length > 1 ? parts.slice(0, 2).join(':') : entityId;
  }

  private tierRank(tier: TrustGraduationTier): number {
    switch (tier) {
      case 'high':
        return 3;
      case 'medium':
        return 2;
      case 'low':
        return 1;
      case 'base':
      default:
        return 0;
    }
  }

  private rankToTier(rank: number): TrustGraduationTier {
    if (rank >= 3) return 'high';
    if (rank === 2) return 'medium';
    if (rank === 1) return 'low';
    return 'base';
  }

  private riskRank(risk: ApprovalPostureRiskLevel): number {
    switch (risk) {
      case 'high':
        return 3;
      case 'medium':
        return 2;
      case 'low':
      case 'safe':
        return 1;
      case 'critical':
      case 'unknown':
      default:
        return 999;
    }
  }
}
