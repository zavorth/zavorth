import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { logger } from '../../../../logger.js';

const ENTRY_SCHEMA = z.object({
  id: z.string().min(1),
  provider: z.string().min(1),
  authType: z.string().min(1).optional(),
  envRef: z.string().min(1).optional(),
  secret: z.string().min(1).optional(),
  primary: z.boolean().optional(),
  status: z.enum(['active', 'dead']).optional(),
  failureCount: z.number().int().min(0).optional(),
  cooldownUntilMs: z.number().int().min(0).optional(),
});

const FILE_SCHEMA = z.object({
  version: z.literal(1).optional(),
  entries: z.array(ENTRY_SCHEMA).min(1),
});

export type CredentialPoolEntryStatus = 'active' | 'dead';

/** A provider credential slot: either a reference to an env var or an inline secret kept in a local file. */
export interface CredentialPoolEntry {
  readonly id: string;
  readonly provider: string;
  readonly authType?: string;
  readonly envRef?: string;
  readonly secret?: string;
  primary: boolean;
  status: CredentialPoolEntryStatus;
  failureCount: number;
  cooldownUntilMs: number;
  lastUsedAtMs: number;
}

export interface CredentialSelection {
  readonly entry: CredentialPoolEntry;
  /** Secret material for the selected entry (env lookup already resolved for envRef entries). */
  readonly value: string;
}

const MAX_FAILURES = 5;
const COOLDOWN_BASE_MS = 30_000;
const COOLDOWN_CAP_MS = 900_000;

/**
 * Multi-credential failover pool for the universal adapter path.
 *
 * Security invariant: the pool file is local-only state (no secrets in code or
 * repo); prefer `envRef` entries so secrets stay in the environment. Inline
 * `secret` entries must live in a gitignored file outside the repository.
 *
 * Runtime state (status/failureCount/cooldown) persists back to the pool file so
 * cooldowns and dead entries survive restarts. OAuth refresh is delegated to
 * AuthProvider implementations when they gain a refresh path; this class only
 * rotates, cools down and revives entries.
 */
export class CredentialPool {
  private readonly filePath: string | undefined;
  private readonly entries: CredentialPoolEntry[];

  private constructor(entries: CredentialPoolEntry[], filePath?: string) {
    this.entries = entries;
    this.filePath = filePath;
  }

  /**
   * Parses raw pool data. Returns null on schema violations so callers can
   * disable the pool instead of failing the provider call.
   */
  static fromRaw(raw: unknown, filePath?: string): CredentialPool | null {
    const parsed = FILE_SCHEMA.safeParse(raw);
    if (!parsed.success) {
      logger.warn('[CredentialPool] Pool file failed validation; disabling pool.', {
        issues: parsed.error.issues.map((issue) => issue.path.join('.')).slice(0, 5),
      });
      return null;
    }
    const seen = new Set<string>();
    const entries: CredentialPoolEntry[] = [];
    for (const raw2 of parsed.data.entries) {
      if (!raw2.envRef && !raw2.secret) {
        logger.warn('[CredentialPool] Entry has neither envRef nor secret; skipping.', { id: raw2.id });
        continue;
      }
      if (seen.has(raw2.id)) {
        logger.warn('[CredentialPool] Duplicate entry id; skipping.', { id: raw2.id });
        continue;
      }
      seen.add(raw2.id);
      entries.push({
        id: raw2.id,
        provider: raw2.provider,
        ...(raw2.authType !== undefined ? { authType: raw2.authType } : {}),
        ...(raw2.envRef !== undefined ? { envRef: raw2.envRef } : {}),
        ...(raw2.secret !== undefined ? { secret: raw2.secret } : {}),
        primary: raw2.primary === true,
        status: raw2.status ?? 'active',
        failureCount: raw2.failureCount ?? 0,
        cooldownUntilMs: raw2.cooldownUntilMs ?? 0,
        lastUsedAtMs: 0,
      });
    }
    if (entries.length === 0) {
      return null;
    }
    if (!entries.some((entry) => entry.primary)) {
      entries[0].primary = true;
    }
    return new CredentialPool(entries, filePath);
  }

  /** Reads and validates the pool file at `filePath`. Missing or invalid files disable the pool. */
  static async load(filePath: string): Promise<CredentialPool | null> {
    try {
      const text = await readFile(filePath, 'utf-8');
      return CredentialPool.fromRaw(JSON.parse(text) as unknown, filePath);
    } catch (error) {
      logger.warn('[CredentialPool] Could not load pool file; disabling pool.', {
        filePath,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Selects the best entry for `providerId`: the primary first (once healthy),
   * then least-recently-used actives whose cooldown has expired and whose
   * credential material resolves. Returns undefined when nothing is usable.
   */
  select(
    providerId: string,
    env: Record<string, string | undefined>,
    nowMs: number = Date.now(),
  ): CredentialSelection | undefined {
    const wanted = providerId.trim().toLowerCase();
    const candidates = this.entries
      .filter((entry) => entry.provider.trim().toLowerCase() === wanted)
      .filter((entry) => entry.status !== 'dead')
      .filter((entry) => entry.cooldownUntilMs <= nowMs)
      .sort((a, b) => {
        if (a.primary !== b.primary) {
          return a.primary ? -1 : 1;
        }
        return a.lastUsedAtMs - b.lastUsedAtMs;
      });
    for (const entry of candidates) {
      const value = entry.envRef !== undefined ? env[entry.envRef] : entry.secret;
      if (value) {
        entry.lastUsedAtMs = nowMs;
        return { entry, value };
      }
      if (entry.envRef !== undefined) {
        logger.warn('[CredentialPool] envRef entry has no value in the environment; skipping.', {
          id: entry.id,
          envRef: entry.envRef,
        });
      }
    }
    return undefined;
  }

  /**
   * Records an auth-category failure: exponential cooldown per entry; the entry
   * becomes dead after MAX_FAILURES failures. Persists best-effort.
   */
  markAuthFailure(entryId: string, nowMs: number = Date.now()): void {
    const entry = this.entries.find((candidate) => candidate.id === entryId);
    if (!entry) {
      return;
    }
    entry.failureCount += 1;
    if (entry.failureCount >= MAX_FAILURES) {
      entry.status = 'dead';
      entry.cooldownUntilMs = 0;
      logger.warn('[CredentialPool] Credential marked dead after repeated auth failures.', {
        id: entry.id,
        failureCount: entry.failureCount,
      });
    } else {
      const cooldown = Math.min(COOLDOWN_BASE_MS * 2 ** (entry.failureCount - 1), COOLDOWN_CAP_MS);
      entry.cooldownUntilMs = nowMs + cooldown;
      logger.warn('[CredentialPool] Credential cooled down after auth failure.', {
        id: entry.id,
        failureCount: entry.failureCount,
        cooldownMs: cooldown,
      });
    }
    void this.persist();
  }

  /**
   * Resets the entry after a successful call and revives the primary when a
   * secondary succeeded, so traffic reverts to the preferred credential.
   */
  markSuccess(entryId: string, nowMs: number = Date.now()): void {
    const entry = this.entries.find((candidate) => candidate.id === entryId);
    if (!entry) {
      return;
    }
    entry.failureCount = 0;
    entry.cooldownUntilMs = 0;
    entry.status = 'active';
    entry.lastUsedAtMs = nowMs;
    if (!entry.primary) {
      const primary = this.entries.find((candidate) => candidate.primary);
      if (primary && primary.status === 'dead') {
        primary.status = 'active';
        primary.failureCount = 0;
        logger.info('[CredentialPool] Primary revived after secondary success.', { id: primary.id });
      }
    }
    void this.persist();
  }

  private async persist(): Promise<void> {
    if (!this.filePath) {
      return;
    }
    try {
      const payload = {
        version: 1,
        entries: this.entries.map((entry) => ({
          id: entry.id,
          provider: entry.provider,
          ...(entry.authType !== undefined ? { authType: entry.authType } : {}),
          ...(entry.envRef !== undefined ? { envRef: entry.envRef } : {}),
          ...(entry.secret !== undefined ? { secret: entry.secret } : {}),
          primary: entry.primary,
          status: entry.status,
          failureCount: entry.failureCount,
          cooldownUntilMs: entry.cooldownUntilMs,
        })),
      };
      await writeFile(this.filePath, JSON.stringify(payload, null, 2), 'utf-8');
    } catch (error) {
      logger.warn('[CredentialPool] Failed to persist pool state.', {
        filePath: this.filePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

let cachedPool: CredentialPool | null | undefined;

/** Lazily loads the pool from ZAVORTH_CREDENTIAL_POOL. Unset or invalid path disables the pool. */
export async function getCredentialPool(
  env: Record<string, string | undefined> = process.env,
): Promise<CredentialPool | null> {
  if (cachedPool !== undefined) {
    return cachedPool;
  }
  const filePath = env['ZAVORTH_CREDENTIAL_POOL'];
  cachedPool = filePath ? await CredentialPool.load(filePath) : null;
  return cachedPool;
}

/** Test seam: replaces or clears the memoized pool instance. */
export function setCredentialPoolForTests(pool: CredentialPool | null | undefined): void {
  cachedPool = pool;
}
