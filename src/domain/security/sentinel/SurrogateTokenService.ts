import crypto from 'node:crypto';
import { logger } from '../../../logger.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';

export interface SurrogateLeaseGrant {
  leaseId: string;
  signature: string;
  secretKey: string;
  realSecret: string;
  expiresAt: number;
}

export class SurrogateTokenServiceError extends Error {
  public constructor(
    public readonly code: 'missing-edge-secret',
    message: string,
  ) {
    super(message);
    this.name = 'SurrogateTokenServiceError';
  }
}

/**
 * Surrogate Token Service.
 * Creates synthetic placeholder tokens (`zavorth-surrogate:...`) to shield
 * real OAuth and API secrets from agent reasoning contexts, prompts, and
 * logs. Real credentials are swapped strictly at the egress edge upon
 * presentation of a lease whose HMAC-SHA256 signature is re-verified with
 * a timing-safe comparison against the authoritative signing secret.
 *
 * The signing secret is resolved from the injected option or
 * `SENTINEL_EDGE_SECRET`. The service fails closed on any operation that
 * needs the secret when none is configured.
 */
export class SurrogateTokenService {
  private readonly surrogateMap = new Map<string, SurrogateLeaseGrant>();
  private readonly configuredSecret: string | null;

  public constructor(options?: { edgeSecret?: string | null }) {
    this.configuredSecret = options?.edgeSecret ?? null;
  }

  private resolveEdgeSecret(): string {
    const secret = this.configuredSecret ?? vaultKey.sentinelEdgeSecret() ?? '';
    if (!secret) {
      throw new SurrogateTokenServiceError(
        'missing-edge-secret',
        'SENTINEL_EDGE_SECRET is not configured and no edge secret was injected; refusing to sign or swap surrogate leases without a valid secret.',
      );
    }
    return secret;
  }

  private computeLeaseSignature(leaseId: string, secretKey: string): string {
    return crypto.createHmac('sha256', this.resolveEdgeSecret()).update(`${leaseId}:${secretKey}`).digest('hex');
  }

  /**
   * Generates a surrogate token bound to a specific lease.
   */
  public generateSurrogateToken(grant: Omit<SurrogateLeaseGrant, 'leaseId' | 'signature'> & { leaseId?: string; signature?: string }): {
    surrogateToken: string;
    leaseId: string;
    signature: string;
  } {
    const leaseId = grant.leaseId || `lease-${crypto.randomUUID()}`;
    const signature = grant.signature || this.computeLeaseSignature(leaseId, grant.secretKey);
    const surrogateId = crypto.randomBytes(12).toString('hex');
    const surrogateToken = `zavorth-surrogate:${surrogateId}:${leaseId}`;

    this.surrogateMap.set(surrogateToken, {
      leaseId,
      signature,
      secretKey: grant.secretKey,
      realSecret: grant.realSecret,
      expiresAt: grant.expiresAt,
    });

    return { surrogateToken, leaseId, signature };
  }

  public isSurrogateToken(token: string): boolean {
    return typeof token === 'string' && token.startsWith('zavorth-surrogate:');
  }

  /**
   * Swaps a surrogate token for its real secret at the egress boundary.
   * Fails closed when the token is unknown, expired, or fails the
   * timing-safe HMAC signature re-verification. A rejected signature also
   * invalidates the presented token immediately.
   */
  public performEdgeSwap(surrogateToken: string): { ok: boolean; realToken: string | null; error?: string } {
    if (!this.isSurrogateToken(surrogateToken)) {
      return { ok: true, realToken: surrogateToken }; // Not a surrogate, pass-through
    }

    const grant = this.surrogateMap.get(surrogateToken);
    if (!grant) {
      return { ok: false, realToken: null, error: 'Unregistered or forged surrogate token' };
    }

    if (Date.now() > grant.expiresAt) {
      this.surrogateMap.delete(surrogateToken);
      return { ok: false, realToken: null, error: 'Surrogate lease expired' };
    }

    if (!this.verifyLeaseSignature(grant)) {
      this.surrogateMap.delete(surrogateToken);
      logger.warn('Surrogate lease rejected: HMAC signature verification failed at the egress edge', {
        leaseId: grant.leaseId,
      });
      return { ok: false, realToken: null, error: 'Surrogate lease signature verification failed' };
    }

    return { ok: true, realToken: grant.realSecret };
  }

  /**
   * Timing-safe comparison between the presented signature and the HMAC
   * recomputed with the authoritative secret. Length mismatches are
   * rejected outright: our signatures are always sha256 hex digests, so
   * any other length is foreign by construction.
   */
  private verifyLeaseSignature(grant: SurrogateLeaseGrant): boolean {
    const expected = Buffer.from(this.computeLeaseSignature(grant.leaseId, grant.secretKey), 'utf8');
    const presented = Buffer.from(grant.signature, 'utf8');
    if (presented.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(presented, expected);
  }

  public revokeSurrogate(surrogateToken: string): void {
    this.surrogateMap.delete(surrogateToken);
  }

  public clear(): void {
    this.surrogateMap.clear();
  }
}

export const globalSurrogateTokenService = new SurrogateTokenService();
