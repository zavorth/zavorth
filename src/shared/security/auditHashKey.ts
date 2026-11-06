/**
 * Audit HMAC key — one resolver for every hash-bound governance record.
 *
 * Five services used to resolve this key on their own: two approval stores,
 * the security audit logger, the temp-directory trust ledger and the workspace
 * task mandate ledger. Each copy read the environment directly, and four of
 * them fell back to a hardcoded constant ("default-zavorth-audit-key-please-
 * change-in-production") when the key was unset, which means every install
 * that forgot to configure it silently shared one published key.
 *
 * The fallback is now a per-process random key: unconfigured non-production
 * installs still work, but their hashes are unique and worthless to anyone
 * else, and production refuses to start with an unpredictable key.
 */

import crypto from 'node:crypto';
import { auditKey } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';
import { logger } from '../../logger.js';

/** Per-process fallback key, generated once and never persisted. */
let ephemeralKey: string | null = null;
let warnedEphemeral = false;

/** True when the runtime has a configured audit key (for diagnostics). */
export function isAuditHashKeyConfigured(): boolean {
  return Boolean(auditKey.resolve());
}

/**
 * Resolves the key used to bind governance records to their arguments.
 *
 * Precedence is the credential resolver's: an explicit value at the call site
 * beats the environment, which beats `zavorth.yml`, which beats the vault.
 */
export function resolveAuditHashKey(): string {
  const configured = auditKey.resolve();
  if (configured) {
    return configured;
  }

  if (envString('NODE_ENV') === 'production') {
    throw new Error(
      'The audit HMAC key is required in production. Set ZAVORTH_AUDIT_HASH_KEY '
      + 'or governance.audit.hmacKey in zavorth.yml.',
    );
  }

  if (!ephemeralKey) {
    ephemeralKey = crypto.randomBytes(32).toString('hex');
    if (!warnedEphemeral) {
      warnedEphemeral = true;
      logger.warn(
        'Audit HMAC key is unset; using a per-process random key. Hashes stay valid '
        + 'for this process only. Configure the key for stable, auditable hashes.',
      );
    }
  }

  return ephemeralKey;
}
