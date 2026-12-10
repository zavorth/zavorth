import { CONTRACTS } from '../../contracts/registry.js';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_POSTURES,
  RISK_POLICY_ENGINE_VERSION,
  type RiskPolicyCategoryId,
  type RiskPolicyPosture,
  type RiskPolicyPostureSource,
} from './RiskPolicyEngine.js';
import { RiskPolicyAuditLedger } from './RiskPolicyAuditLedger.js';
import { logger } from '../../logger.js';

/**
 * Operator-controlled risk postures persisted as data under data/runtime/policy.
 * The operator can flip any category posture at runtime from any surface;
 * nothing in this file is code-bound. Agent-originated relaxation of core
 * protected categories is rejected at the engine level, not here.
 */

export const RISK_POLICY_POSTURE_CONTRACT_VERSION = CONTRACTS.RISK_POLICY_POSTURE;

export type RiskPolicyPostureOverride = {
  posture: RiskPolicyPosture;
  /** ISO instant when a temporary concession expires; null = explicit until changed. */
  expiresAt: string | null;
  updatedAt: string;
  updatedBy: string | null;
  grantReason: string | null;
};

export type RiskPolicyPostureFile = {
  contractVersion: typeof RISK_POLICY_POSTURE_CONTRACT_VERSION;
  updatedAt: string;
  updatedBy: string | null;
  postures: Partial<Record<RiskPolicyCategoryId, RiskPolicyPosture>>;
  /** Temporary concessions layered over postures; each entry expires on its own. */
  concessions: Partial<Record<RiskPolicyCategoryId, RiskPolicyPostureOverride>>;
};

export type RiskPolicyPostureServiceOptions = {
  projectRoot?: string;
  policyPath?: string;
  now?: () => Date;
  fs?: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'renameSync'>;
  /** Append-only audit ledger for every posture and concession change. */
  auditLedger?: RiskPolicyAuditLedger | null;
};

const VALID_POSTURES = new Set<RiskPolicyPosture>(['blocked', 'approval', 'allowed']);

/** Concession TTL caps — a temporary relaxation can never become permanent. */
const MAX_ALLOWED_CONCESSION_MS = 30 * 60 * 1000;
const MAX_APPROVAL_CONCESSION_MS = 4 * 60 * 60 * 1000;

function isCategoryId(value: string): value is RiskPolicyCategoryId {
  return value in DEFAULT_POSTURES;
}

export class RiskPolicyPostureService implements RiskPolicyPostureSource {
  private readonly policyPath: string;
  private readonly now: () => Date;
  private readonly fsImpl: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'renameSync'>;
  private readonly auditLedger: RiskPolicyAuditLedger | null;
  private cache: RiskPolicyPostureFile | null = null;

  constructor(options: RiskPolicyPostureServiceOptions = {}) {
    const root = path.resolve(options.projectRoot || process.cwd());
    this.policyPath = options.policyPath
      || path.join(root, 'data', 'runtime', 'policy', 'risk-postures.json');
    this.now = options.now || (() => new Date());
    this.fsImpl = options.fs || {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync: fs.renameSync.bind(fs),
    };
    this.auditLedger = options.auditLedger === undefined
      ? new RiskPolicyAuditLedger({ projectRoot: root, now: this.now, fs: this.fsImpl })
      : options.auditLedger;
  }

  public getPolicyPath(): string {
    return this.policyPath;
  }

  public getAuditLedger(): RiskPolicyAuditLedger | null {
    return this.auditLedger;
  }

  /**
   * Effective posture for a category: an unexpired temporary concession wins,
   * then the explicit operator posture, then the factory default.
   */
  public getPosture(category: RiskPolicyCategoryId): RiskPolicyPosture {
    const file = this.load();
    const concession = this.activeConcession(file, category);
    if (concession) {
      return concession.posture;
    }
    const override = file.postures[category];
    return override && VALID_POSTURES.has(override) ? override : DEFAULT_POSTURES[category];
  }

  public getAllPostures(): Record<RiskPolicyCategoryId, RiskPolicyPosture> {
    const result = { ...DEFAULT_POSTURES };
    for (const key of Object.keys(DEFAULT_POSTURES) as RiskPolicyCategoryId[]) {
      result[key] = this.getPosture(key);
    }
    return result;
  }

  public setPosture(input: {
    category: RiskPolicyCategoryId;
    posture: RiskPolicyPosture;
    updatedBy?: string | null;
  }): RiskPolicyPostureFile {
    if (!isCategoryId(input.category)) {
      throw new Error(`Unknown risk policy category: ${String(input.category)}`);
    }
    if (!VALID_POSTURES.has(input.posture)) {
      throw new Error(`Unknown risk policy posture: ${String(input.posture)}`);
    }
    const file = this.load();
    const previousPosture = this.getPosture(input.category);
    const postures = { ...file.postures, [input.category]: input.posture };
    // An explicit posture change replaces any temporary concession for that category.
    const concessions = { ...file.concessions };
    delete concessions[input.category];
    const next: RiskPolicyPostureFile = {
      contractVersion: RISK_POLICY_POSTURE_CONTRACT_VERSION,
      updatedAt: this.now().toISOString(),
      updatedBy: input.updatedBy ?? null,
      postures,
      concessions,
    };
    this.persist(next);
    this.auditLedger?.append({
      eventType: 'posture.set',
      category: input.category,
      posture: input.posture,
      previousPosture,
      actorId: input.updatedBy ?? null,
      origin: 'operator',
      reason: 'Explicit posture change by the operator.',
    });
    return next;
  }

  /**
   * Grant a temporary posture concession that expires on its own and falls
   * back to the standing posture. TTL caps mirror the approval-lease pattern:
   * relaxing postures (approval/allowed) get tight caps so a concession can
   * never silently become permanent.
   */
  public grantConcession(input: {
    category: RiskPolicyCategoryId;
    posture: RiskPolicyPosture;
    durationMs: number;
    updatedBy?: string | null;
    grantReason?: string | null;
  }): RiskPolicyPostureOverride {
    if (!isCategoryId(input.category)) {
      throw new Error(`Unknown risk policy category: ${String(input.category)}`);
    }
    if (!VALID_POSTURES.has(input.posture)) {
      throw new Error(`Unknown risk policy posture: ${String(input.posture)}`);
    }
    if (!Number.isFinite(input.durationMs) || input.durationMs <= 0) {
      throw new Error('Concession duration must be a positive number of milliseconds.');
    }
    if (input.posture === 'allowed' && input.durationMs > MAX_ALLOWED_CONCESSION_MS) {
      throw new Error(`Allowed concessions are capped at ${MAX_ALLOWED_CONCESSION_MS / 60000} minutes.`);
    }
    if (input.posture === 'approval' && input.durationMs > MAX_APPROVAL_CONCESSION_MS) {
      throw new Error(`Approval concessions are capped at ${MAX_APPROVAL_CONCESSION_MS / 60000} minutes.`);
    }
    const file = this.load();
    const nowIso = this.now().toISOString();
    const concession: RiskPolicyPostureOverride = {
      posture: input.posture,
      expiresAt: new Date(this.now().getTime() + input.durationMs).toISOString(),
      updatedAt: nowIso,
      updatedBy: input.updatedBy ?? null,
      grantReason: input.grantReason ?? null,
    };
    const next: RiskPolicyPostureFile = {
      ...file,
      updatedAt: this.now().toISOString(),
      updatedBy: input.updatedBy ?? null,
      concessions: { ...file.concessions, [input.category]: concession },
    };
    this.persist(next);
    this.auditLedger?.append({
      eventType: 'concession.grant',
      category: input.category,
      posture: input.posture,
      previousPosture: this.standingPosture(file, input.category),
      expiresAt: concession.expiresAt,
      actorId: input.updatedBy ?? null,
      origin: 'operator',
      reason: input.grantReason ?? 'Temporary concession with automatic expiry.',
    });
    return concession;
  }

  /** Revoke a temporary concession before it expires; the standing posture applies again. */
  public revokeConcession(category: RiskPolicyCategoryId, updatedBy?: string | null): RiskPolicyPostureFile {
    if (!isCategoryId(category)) {
      throw new Error(`Unknown risk policy category: ${String(category)}`);
    }
    const file = this.load();
    const active = this.activeConcession(file, category);
    const concessions = { ...file.concessions };
    delete concessions[category];
    const next: RiskPolicyPostureFile = {
      ...file,
      updatedAt: this.now().toISOString(),
      updatedBy: updatedBy ?? null,
      concessions,
    };
    this.persist(next);
    if (active) {
      this.auditLedger?.append({
        eventType: 'concession.revoke',
        category,
        posture: active.posture,
        actorId: updatedBy ?? null,
        origin: 'operator',
        reason: 'Concession revoked by the operator before expiry.',
      });
    }
    return next;
  }

  /** Concessions that are still active (not yet expired). */
  public getActiveConcessions(): Partial<Record<RiskPolicyCategoryId, RiskPolicyPostureOverride>> {
    const file = this.load();
    const result: Partial<Record<RiskPolicyCategoryId, RiskPolicyPostureOverride>> = {};
    for (const key of Object.keys(DEFAULT_POSTURES) as RiskPolicyCategoryId[]) {
      const concession = this.activeConcession(file, key);
      if (concession) {
        result[key] = concession;
      }
    }
    return result;
  }

  public resetPosture(category: RiskPolicyCategoryId, updatedBy?: string | null): RiskPolicyPostureFile {
    const file = this.load();
    const previousPosture = this.getPosture(category);
    const postures = { ...file.postures };
    delete postures[category];
    const concessions = { ...file.concessions };
    delete concessions[category];
    const next: RiskPolicyPostureFile = {
      contractVersion: RISK_POLICY_POSTURE_CONTRACT_VERSION,
      updatedAt: this.now().toISOString(),
      updatedBy: updatedBy ?? null,
      postures,
      concessions,
    };
    this.persist(next);
    if (previousPosture !== DEFAULT_POSTURES[category]) {
      this.auditLedger?.append({
        eventType: 'posture.reset',
        category,
        previousPosture,
        posture: DEFAULT_POSTURES[category],
        actorId: updatedBy ?? null,
        origin: 'operator',
        reason: 'Category restored to the factory posture.',
      });
    }
    return next;
  }

  public resetAll(updatedBy?: string | null): RiskPolicyPostureFile {
    const changed = (Object.keys(DEFAULT_POSTURES) as RiskPolicyCategoryId[])
      .filter((category) => this.getPosture(category) !== DEFAULT_POSTURES[category]);
    const next: RiskPolicyPostureFile = {
      contractVersion: RISK_POLICY_POSTURE_CONTRACT_VERSION,
      updatedAt: this.now().toISOString(),
      updatedBy: updatedBy ?? null,
      postures: {},
      concessions: {},
    };
    this.persist(next);
    if (changed.length > 0) {
      this.auditLedger?.append({
        eventType: 'posture.resetAll',
        category: 'all',
        previousPosture: changed.join(','),
        actorId: updatedBy ?? null,
        origin: 'operator',
        reason: `All categories restored to factory (${changed.length} override(s) cleared).`,
      });
    }
    return next;
  }

  private standingPosture(file: RiskPolicyPostureFile, category: RiskPolicyCategoryId): RiskPolicyPosture {
    const override = file.postures[category];
    return override && VALID_POSTURES.has(override) ? override : DEFAULT_POSTURES[category];
  }

  private activeConcession(
    file: RiskPolicyPostureFile,
    category: RiskPolicyCategoryId,
  ): RiskPolicyPostureOverride | null {
    const concession = file.concessions?.[category];
    if (!concession || !VALID_POSTURES.has(concession.posture)) return null;
    if (!concession.expiresAt) return null;
    const expiresAt = new Date(concession.expiresAt).getTime();
    if (!Number.isFinite(expiresAt) || expiresAt <= this.now().getTime()) return null;
    return concession;
  }

  private load(): RiskPolicyPostureFile {
    if (this.cache) return this.cache;
    if (!this.fsImpl.existsSync(this.policyPath)) {
      this.cache = {
        contractVersion: RISK_POLICY_POSTURE_CONTRACT_VERSION,
        updatedAt: new Date(0).toISOString(),
        updatedBy: null,
        postures: {},
        concessions: {},
      };
      return this.cache;
    }
    try {
      const raw = JSON.parse(this.fsImpl.readFileSync(this.policyPath, 'utf8')) as Partial<RiskPolicyPostureFile>;
      this.cache = {
        contractVersion: RISK_POLICY_POSTURE_CONTRACT_VERSION,
        updatedAt: String(raw.updatedAt || new Date(0).toISOString()),
        updatedBy: raw.updatedBy ?? null,
        postures: sanitizePostures(raw.postures),
        concessions: sanitizeConcessions(raw.concessions),
      };
      return this.cache;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[risk-policy] failed to read persisted postures: ${message}`);
      this.cache = {
        contractVersion: RISK_POLICY_POSTURE_CONTRACT_VERSION,
        updatedAt: new Date(0).toISOString(),
        updatedBy: null,
        postures: {},
        concessions: {},
      };
      return this.cache;
    }
  }

  private persist(file: RiskPolicyPostureFile): void {
    const dir = path.dirname(this.policyPath);
    this.fsImpl.mkdirSync(dir, { recursive: true });
    const temporaryPath = `${this.policyPath}.${process.pid}.tmp`;
    this.fsImpl.writeFileSync(temporaryPath, JSON.stringify(file, null, 2));
    this.fsImpl.renameSync(temporaryPath, this.policyPath);
    this.cache = file;
  }
}

function sanitizePostures(value: unknown): RiskPolicyPostureFile['postures'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: RiskPolicyPostureFile['postures'] = {};
  for (const [key, posture] of Object.entries(value as Record<string, unknown>)) {
    if (isCategoryId(key) && typeof posture === 'string' && VALID_POSTURES.has(posture as RiskPolicyPosture)) {
      result[key] = posture as RiskPolicyPosture;
    }
  }
  return result;
}

function sanitizeConcessions(value: unknown): RiskPolicyPostureFile['concessions'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: RiskPolicyPostureFile['concessions'] = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!isCategoryId(key) || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const concession = entry as Partial<RiskPolicyPostureOverride>;
    if (typeof concession.posture !== 'string' || !VALID_POSTURES.has(concession.posture as RiskPolicyPosture)) continue;
    if (typeof concession.expiresAt !== 'string' || Number.isNaN(new Date(concession.expiresAt).getTime())) continue;
    result[key] = {
      posture: concession.posture as RiskPolicyPosture,
      expiresAt: concession.expiresAt,
      updatedAt: typeof concession.updatedAt === 'string' ? concession.updatedAt : new Date(0).toISOString(),
      updatedBy: typeof concession.updatedBy === 'string' ? concession.updatedBy : null,
      grantReason: typeof concession.grantReason === 'string' ? concession.grantReason : null,
    };
  }
  return result;
}

/** Module-level default instance mirroring the repo's singleton conventions. */
let defaultService: RiskPolicyPostureService | null = null;

export function getRiskPolicyPostureService(options?: RiskPolicyPostureServiceOptions): RiskPolicyPostureService {
  if (!defaultService) {
    defaultService = new RiskPolicyPostureService(options);
  }
  return defaultService;
}

export function resetDefaultRiskPolicyPostureService(): void {
  defaultService = null;
}

export { RISK_POLICY_ENGINE_VERSION };
