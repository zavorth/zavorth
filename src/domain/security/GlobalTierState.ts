/**
 * GlobalTierState — the single mutable global tier the execution gateway
 * enforces. It replaces the legacy ModeManager (Phase 4 deletion): same
 * persistence file, same fail-closed boot — an unknown or missing persisted
 * value falls back to the constructor tier, never to a higher one — and the
 * same dual-write surface (LegacyModeSink), minus the legacy enum. Persisted
 * values are accepted in BOTH the modern tier vocabulary and the frozen
 * legacy names (READ_ONLY, WORKSPACE, BUILD, PRIVILEGED) so state written by
 * older builds still boots.
 */
import fs from 'fs';
import path from 'path';
import { logger } from '../../logger.js';
import { SecurityTier } from '../modes/SecurityTier.js';
import { legacyTierNameToTier } from '../modes/integration/OperationalModeBridge.js';

/** Accepts both the modern tier vocabulary and the frozen legacy names. */
export function parsePersistedTier(raw: string, fallback: SecurityTier): SecurityTier {
  const value = String(raw || '').trim();
  if (!value) return fallback;
  if ((Object.values(SecurityTier) as string[]).includes(value)) return value as SecurityTier;
  return legacyTierNameToTier(value) ?? fallback;
}

export class GlobalTierState {
  constructor(
    private current: SecurityTier,
    private readonly persistencePath: string | null,
  ) {
    this.current = this.loadPersisted(current);
  }

  public get(): SecurityTier {
    return this.current;
  }

  public set(tier: SecurityTier): void {
    this.current = tier;
    this.persist();
  }

  private loadPersisted(fallback: SecurityTier): SecurityTier {
    if (!this.persistencePath || !fs.existsSync(this.persistencePath)) {
      return fallback;
    }

    try {
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed = JSON.parse(raw) as { mode?: string };
      return parsePersistedTier(String(parsed.mode || ''), fallback);
    } catch (error: unknown) {
      logger.warn('[GlobalTierState] JSON parse failed', error);
      return fallback;
    }
  }

  private persist(): void {
    if (!this.persistencePath) {
      return;
    }

    try {
      fs.mkdirSync(path.dirname(this.persistencePath), { recursive: true });
      fs.writeFileSync(
        this.persistencePath,
        JSON.stringify(
          {
            mode: this.current,
            updatedAt: new Date().toISOString(),
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch (error: unknown) {
      // Ignore persistence failures and keep the in-memory tier active.
      logger.warn('[GlobalTierState] filesystem operation failed', error);
    }
  }
}
