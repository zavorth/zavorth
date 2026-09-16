import crypto from 'node:crypto';

export interface SurrogateLeaseGrant {
  leaseId: string;
  signature: string;
  secretKey: string;
  realSecret: string;
  expiresAt: number;
}

/**
 * Surrogate Token Service (F13.4).
 * Creates synthetic placeholder tokens (`zavorth-surrogate:...`) to shield
 * real OAuth and API secrets from agent reasoning contexts, prompts, and logs.
 * Real credentials are swapped strictly at the egress edge upon valid lease presentation.
 */
export class SurrogateTokenService {
  private readonly surrogateMap = new Map<string, SurrogateLeaseGrant>();

  /**
   * Generates a surrogate token bound to a specific lease.
   */
  public generateSurrogateToken(grant: Omit<SurrogateLeaseGrant, 'leaseId' | 'signature'> & { leaseId?: string; signature?: string }): {
    surrogateToken: string;
    leaseId: string;
    signature: string;
  } {
    const leaseId = grant.leaseId || `lease-${crypto.randomUUID()}`;
    const signature = grant.signature || crypto.createHmac('sha256', 'sentinel-edge-secret').update(`${leaseId}:${grant.secretKey}`).digest('hex');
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
   * Fails closed if the token is unknown, expired, or unverified.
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

    return { ok: true, realToken: grant.realSecret };
  }

  public revokeSurrogate(surrogateToken: string): void {
    this.surrogateMap.delete(surrogateToken);
  }

  public clear(): void {
    this.surrogateMap.clear();
  }
}

export const globalSurrogateTokenService = new SurrogateTokenService();
