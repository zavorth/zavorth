import { CONTRACTS } from '../../contracts/registry.js';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ConfigAuditLedger } from './configAuditLedger.js';

/**
 * Config field sensitivity map. Each config field carries a sensitivity level
 * that decides how the operator must authorize a write:
 *
 * - "normal":    flows through the standard preview/approval flow.
 * - "sensitive": requires a reinforced approval (confirmation token).
 * - "critical":  never writable from the conversational channel; the operator
 *                unlocks it temporarily via CLI/dashboard concession (TTL).
 *
 * The map is data, not code: adding a field is one entry, no logic changes.
 * Fields not listed default to "normal".
 */

export const CONFIG_SENSITIVITY_CONTRACT_VERSION = CONTRACTS.CONFIG_SENSITIVITY;

export type ConfigSensitivity = 'normal' | 'sensitive' | 'critical';

export const CONFIG_SENSITIVITY_LEVELS = ['normal', 'sensitive', 'critical'] as const;

const SENSITIVITY_MAP: Record<string, ConfigSensitivity> = {
  // Operator-facing behavior preferences.
  'trust.sandboxdefault': 'normal',
  'trust.executionsandbox': 'normal',
  'trust.approvalmode': 'sensitive',
  'trust.redactsecrets': 'sensitive',
  // Anything that governs the governance itself is critical.
  'governance.approvals.enabled': 'critical',
  'governance.audit.enabled': 'critical',
  'governance.ledger.enabled': 'critical',
  // Credentials and inference routes are sensitive by default.
  'auth.provider': 'sensitive',
  'providers.default': 'sensitive',
  'models.default': 'sensitive',
  // Raw secrets are critical: they are managed by the vault, not by config writes.
  'secrets.*': 'critical',
  'apikeys.*': 'critical',
  'env.*': 'critical',
};

const sensitivityEntrySchema = z.object({
  field: z.string().min(1).max(200),
  sensitivity: z.enum(['normal', 'sensitive', 'critical']),
  grantedUntil: z.string().datetime().nullable().optional(),
  grantedBy: z.string().max(200).nullable().optional(),
});

export type SensitivityGrant = z.infer<typeof sensitivityEntrySchema>;

export type SensitivityFile = {
  contractVersion: typeof CONFIG_SENSITIVITY_CONTRACT_VERSION;
  updatedAt: string;
  grants: SensitivityGrant[];
};

const MAX_ACTIVE_GRANTS = 50;
const MAX_GRANT_TTL_MS = 4 * 60 * 60 * 1000;

/** Resolves the sensitivity of a config field. Unlisted fields are "normal". */
export function resolveConfigSensitivity(field: string): ConfigSensitivity {
  const normalized = String(field || '').trim().toLowerCase();
  if (SENSITIVITY_MAP[normalized]) {
    return SENSITIVITY_MAP[normalized];
  }
  const topNamespace = normalized.split('.')[0];
  if (topNamespace && SENSITIVITY_MAP[`${topNamespace}.*`]) {
    return SENSITIVITY_MAP[`${topNamespace}.*`];
  }
  return 'normal';
}

function grantsFile(projectRoot: string): string {
  return path.join(projectRoot, 'data', 'runtime', 'policy', 'config-sensitivity-grants.json');
}

function readGrants(projectRoot: string, fsImpl: SensitivityGateFs): SensitivityFile {
  const file = grantsFile(projectRoot);
  try {
    if (!fsImpl.existsSync(file)) {
      return { contractVersion: CONFIG_SENSITIVITY_CONTRACT_VERSION, updatedAt: new Date(0).toISOString(), grants: [] };
    }
    const parsed: unknown = JSON.parse(fsImpl.readFileSync(file, 'utf8'));
    const validated = z.object({
      contractVersion: z.string(),
      updatedAt: z.string(),
      grants: z.array(sensitivityEntrySchema),
    }).safeParse(parsed);
    if (!validated.success) {
      return { contractVersion: CONFIG_SENSITIVITY_CONTRACT_VERSION, updatedAt: new Date(0).toISOString(), grants: [] };
    }
    return validated.data as SensitivityFile;
  } catch {
    return { contractVersion: CONFIG_SENSITIVITY_CONTRACT_VERSION, updatedAt: new Date(0).toISOString(), grants: [] };
  }
}

function writeGrants(projectRoot: string, data: SensitivityFile, fsImpl: SensitivityGateFs): void {
  const file = grantsFile(projectRoot);
  fsImpl.mkdirSync(path.dirname(file), { recursive: true });
  fsImpl.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export type SensitivityGateFs = Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync'>;

export type SensitivityGateOptions = {
  projectRoot?: string;
  now?: () => Date;
  fs?: SensitivityGateFs;
  /** Hard cap applied to any requested concession TTL. */
  maxGrantTtlMs?: number;
};

export type ConfigWriteRequest = {
  fields: string[];
  /** Where the write originated: conversational actions cannot self-unlock critical fields. */
  channel: 'conversation' | 'cli' | 'dashboard' | 'api' | 'system';
  actorId?: string | null;
  /** Reinforced approval token for sensitive fields. */
  confirmation?: string | null;
};

export type ConfigWriteDecision = {
  allowed: boolean;
  rule: string;
  reasons: string[];
  fieldSensitivities: Record<string, ConfigSensitivity>;
  /** Present when the caller should surface an unlock instruction to the operator. */
  unlockHint: string | null;
};

export type GrantConcessionInput = {
  field: string;
  ttlMs: number;
  grantedBy: string;
};

/**
 * Single gate for config writes. Resolution order per field: critical always
 * needs an active concession; sensitive needs the reinforced confirmation or
 * an active concession; normal passes. Conversational callers can never
 * create concessions — that is the operator's CLI/dashboard privilege.
 */
export class ConfigSensitivityGate {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly fsImpl: SensitivityGateFs;
  private readonly maxGrantTtlMs: number;

  constructor(options: SensitivityGateOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.now = options.now || (() => new Date());
    this.fsImpl = options.fs || {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
    };
    this.maxGrantTtlMs = Math.max(60_000, options.maxGrantTtlMs || MAX_GRANT_TTL_MS);
  }

  public resolveSensitivity(field: string): ConfigSensitivity {
    return resolveConfigSensitivity(field);
  }

  public assertWritable(request: ConfigWriteRequest): ConfigWriteDecision {
    const fieldSensitivities: Record<string, ConfigSensitivity> = {};
    const reasons: string[] = [];
    let allowed = true;
    let rule = 'config-write/allow';
    let unlockHint: string | null = null;
    const file = readGrants(this.projectRoot, this.fsImpl);
    const nowMs = this.now().getTime();

    for (const field of request.fields) {
      const sensitivity = resolveConfigSensitivity(field);
      fieldSensitivities[field] = sensitivity;
      if (sensitivity === 'normal') {
        continue;
      }
      const grant = this.activeGrant(file, field, nowMs);
      if (grant) {
        reasons.push(`${field}: unlocked by operator concession until ${grant.grantedUntil}.`);
        continue;
      }
      if (sensitivity === 'critical') {
        allowed = false;
        rule = 'config-write/critical-requires-operator-unlock';
        reasons.push(`${field}: critical fields are never writable from ${request.channel}; the operator must unlock them via CLI or dashboard.`);
        unlockHint = `zavorth config unlock --field ${field} --ttl 10m`;
        continue;
      }
      if (request.channel === 'conversation') {
        const hasToken = Boolean(String(request.confirmation || '').trim());
        if (hasToken) {
          reasons.push(`${field}: sensitive write accepted with operator confirmation token.`);
          continue;
        }
        allowed = false;
        rule = 'config-write/sensitive-requires-token';
        reasons.push(`${field}: sensitive fields from the conversational channel require the operator confirmation token.`);
        unlockHint = `zavorth config unlock --field ${field} --ttl 10m`;
      }
    }

    return { allowed, rule, reasons: reasons.slice(0, 8), fieldSensitivities, unlockHint };
  }

  /** Creates a time-boxed unlock. Only operator channels may call this. */
  public grantConcession(input: GrantConcessionInput): SensitivityGrant {
    if (input.ttlMs > this.maxGrantTtlMs) {
      throw new Error(`Concession TTL capped at ${Math.round(this.maxGrantTtlMs / 60000)} minutes.`);
    }
    const file = readGrants(this.projectRoot, this.fsImpl);
    const grantedUntil = new Date(this.now().getTime() + input.ttlMs).toISOString();
    const field = String(input.field).trim().toLowerCase();
    const grant: SensitivityGrant = {
      field,
      sensitivity: resolveConfigSensitivity(field),
      grantedUntil,
      grantedBy: String(input.grantedBy || 'operator').slice(0, 200),
    };
    const remaining = file.grants.filter((entry) =>
      entry.field !== grant.field
      && (!entry.grantedUntil || new Date(entry.grantedUntil).getTime() > this.now().getTime()));
    if (remaining.length >= MAX_ACTIVE_GRANTS) {
      remaining.splice(0, remaining.length - (MAX_ACTIVE_GRANTS - 1));
    }
    writeGrants(this.projectRoot, {
      contractVersion: CONFIG_SENSITIVITY_CONTRACT_VERSION,
      updatedAt: this.now().toISOString(),
      grants: [...remaining, grant],
    }, this.fsImpl);
    new ConfigAuditLedger({
      projectRoot: this.projectRoot,
      now: this.now,
      fs: { ...this.fsImpl, renameSync: (from: fs.PathLike, to: fs.PathLike) => fs.renameSync(from, to) },
    }).append({
      eventType: 'config.concession.granted',
      field: grant.field,
      newValue: grant.grantedUntil,
      channel: 'cli',
      actorId: input.grantedBy,
      sourceSurface: 'cli:config-unlock',
      origin: 'operator',
      reason: `Concession TTL ${Math.round(input.ttlMs / 60000)} minute(s).`,
    });
    return grant;
  }

  /** Revokes an active concession immediately. */
  public revokeConcession(field: string): boolean {
    const key = String(field).trim().toLowerCase();
    const file = readGrants(this.projectRoot, this.fsImpl);
    const before = file.grants.length;
    const remaining = file.grants.filter((entry) => entry.field !== key);
    if (remaining.length === before) {
      return false;
    }
    writeGrants(this.projectRoot, {
      contractVersion: CONFIG_SENSITIVITY_CONTRACT_VERSION,
      updatedAt: this.now().toISOString(),
      grants: remaining,
    }, this.fsImpl);
    new ConfigAuditLedger({
      projectRoot: this.projectRoot,
      now: this.now,
      fs: { ...this.fsImpl, renameSync: (from: fs.PathLike, to: fs.PathLike) => fs.renameSync(from, to) },
    }).append({
      eventType: 'config.concession.revoked',
      field: key,
      channel: 'cli',
      actorId: 'operator',
      sourceSurface: 'cli:config-lock',
      origin: 'operator',
      reason: 'Concession revoked; field is protected again.',
    });
    return true;
  }

  public listActiveGrants(): SensitivityGrant[] {
    const file = readGrants(this.projectRoot, this.fsImpl);
    const nowMs = this.now().getTime();
    return file.grants.filter((entry) => entry.grantedUntil && new Date(entry.grantedUntil).getTime() > nowMs);
  }

  private activeGrant(file: SensitivityFile, field: string, nowMs: number): SensitivityGrant | null {
    const key = String(field).trim().toLowerCase();
    return file.grants.find((entry) =>
      entry.field === key
      && entry.grantedUntil
      && new Date(entry.grantedUntil).getTime() > nowMs) || null;
  }
}
