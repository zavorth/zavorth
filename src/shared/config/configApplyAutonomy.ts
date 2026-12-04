import { CONTRACTS } from '../../contracts/registry.js';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ConfigAuditLedger } from './configAuditLedger.js';

/**
 * Temporary agent-apply autonomy for config writes (opt-in, time-boxed).
 *
 * Default posture: sensitive config changes ALWAYS require an out-of-band
 * operator token, even after preview. With an active autonomy grant the
 * agent may apply sensitive changes directly for the grant window — a
 * deliberate operator decision, never an agent assumption. Critical fields
 * are never covered by autonomy: they always need either an active
 * concession or remain conversational-blocked.
 */

export const CONFIG_AUTONOMY_CONTRACT_VERSION = CONTRACTS.CONFIG_AUTONOMY;

export type ConfigAutonomyGrant = {
  contractVersion: typeof CONFIG_AUTONOMY_CONTRACT_VERSION;
  grantedAt: string;
  expiresAt: string;
  grantedBy: string;
  /** Highest sensitivity the agent may apply directly while active. */
  level: 'sensitive';
};

const autonomyFileSchema = z.object({
  contractVersion: z.string(),
  grants: z.array(z.object({
    contractVersion: z.string(),
    grantedAt: z.string(),
    expiresAt: z.string(),
    grantedBy: z.string(),
    level: z.literal('sensitive'),
  })),
});

const MAX_GRANTS = 10;

function autonomyFile(projectRoot: string): string {
  return path.join(projectRoot, 'data', 'runtime', 'policy', 'config-apply-autonomy.json');
}

export type ConfigAutonomyStoreOptions = {
  projectRoot?: string;
  now?: () => Date;
  fs?: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync'>;
  /** Hard cap for any autonomy window. */
  maxTtlMs?: number;
};

export class ConfigAutonomyStore {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly fsImpl: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync'>;
  private readonly maxTtlMs: number;

  constructor(options: ConfigAutonomyStoreOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.now = options.now || (() => new Date());
    this.fsImpl = options.fs || {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
    };
    this.maxTtlMs = Math.max(60_000, options.maxTtlMs || 30 * 60_000);
  }

  /** Grants agent-apply autonomy for sensitive config changes. Operator-only. */
  public grant(ttlMs: number, grantedBy: string): ConfigAutonomyGrant {
    const capped = Math.min(this.maxTtlMs, Math.max(60_000, Math.floor(Number(ttlMs) || 0)));
    const file = this.readAll();
    const grant: ConfigAutonomyGrant = {
      contractVersion: CONFIG_AUTONOMY_CONTRACT_VERSION,
      grantedAt: this.now().toISOString(),
      expiresAt: new Date(this.now().getTime() + capped).toISOString(),
      grantedBy: String(grantedBy || 'operator').slice(0, 200),
      level: 'sensitive',
    };
    const remaining = file.grants.filter((entry) => new Date(entry.expiresAt).getTime() > this.now().getTime());
    if (remaining.length >= MAX_GRANTS) {
      remaining.splice(0, remaining.length - (MAX_GRANTS - 1));
    }
    this.writeAll({ contractVersion: CONFIG_AUTONOMY_CONTRACT_VERSION, grants: [...remaining, grant] });
    new ConfigAuditLedger({
      projectRoot: this.projectRoot,
      now: this.now,
      fs: { ...this.fsImpl, renameSync: (from: fs.PathLike, to: fs.PathLike) => fs.renameSync(from, to) },
    }).append({
      eventType: 'config.autonomy.granted',
      field: 'config.applyAutonomy',
      newValue: grant.expiresAt,
      channel: 'cli',
      actorId: grantedBy,
      sourceSurface: 'cli:allow-agent-apply',
      origin: 'operator',
      reason: `Autonomy window ${Math.round(capped / 60000)} minute(s); sensitive-only.`,
    });
    return grant;
  }

  /** True when the agent may apply sensitive config changes right now. */
  public isActive(): boolean {
    const nowMs = this.now().getTime();
    return this.readAll().grants.some((entry) => new Date(entry.expiresAt).getTime() > nowMs);
  }

  /** Revokes autonomy immediately. */
  public revoke(): boolean {
    const file = this.readAll();
    if (file.grants.length === 0) {
      return false;
    }
    this.writeAll({ contractVersion: CONFIG_AUTONOMY_CONTRACT_VERSION, grants: [] });
    new ConfigAuditLedger({
      projectRoot: this.projectRoot,
      now: this.now,
      fs: { ...this.fsImpl, renameSync: (from: fs.PathLike, to: fs.PathLike) => fs.renameSync(from, to) },
    }).append({
      eventType: 'config.autonomy.revoked',
      field: 'config.applyAutonomy',
      channel: 'cli',
      actorId: 'operator',
      sourceSurface: 'cli:revoke-agent-apply',
      origin: 'operator',
      reason: 'Autonomy revoked; sensitive writes require out-of-band tokens again.',
    });
    return true;
  }

  public current(): ConfigAutonomyGrant | null {
    const nowMs = this.now().getTime();
    return this.readAll().grants.find((entry) => new Date(entry.expiresAt).getTime() > nowMs) || null;
  }

  private readAll(): { contractVersion: string; grants: ConfigAutonomyGrant[] } {
    const file = autonomyFile(this.projectRoot);
    try {
      if (!this.fsImpl.existsSync(file)) {
        return { contractVersion: CONFIG_AUTONOMY_CONTRACT_VERSION, grants: [] };
      }
      const validated = autonomyFileSchema.safeParse(JSON.parse(this.fsImpl.readFileSync(file, 'utf8')));
      if (!validated.success) {
        return { contractVersion: CONFIG_AUTONOMY_CONTRACT_VERSION, grants: [] };
      }
      return validated.data as { contractVersion: string; grants: ConfigAutonomyGrant[] };
    } catch {
      return { contractVersion: CONFIG_AUTONOMY_CONTRACT_VERSION, grants: [] };
    }
  }

  private writeAll(data: { contractVersion: string; grants: ConfigAutonomyGrant[] }): void {
    const file = autonomyFile(this.projectRoot);
    this.fsImpl.mkdirSync(path.dirname(file), { recursive: true });
    this.fsImpl.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  }
}
