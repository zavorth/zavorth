import crypto from 'node:crypto';

export interface EphemeralTokenOptions {
  userId: string;
  surface: string;
  ttlSeconds?: number;
  scope?: string;
}

export interface EphemeralTokenRecord {
  token: string;
  userId: string;
  surface: string;
  scope: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export interface EphemeralTokenValidationResult {
  valid: boolean;
  userId?: string;
  surface?: string;
  scope?: string;
  error?: string;
}

export class EphemeralWebAccessTokenService {
  private static instance: EphemeralWebAccessTokenService | null = null;
  private readonly tokens = new Map<string, EphemeralTokenRecord>();

  public static getInstance(): EphemeralWebAccessTokenService {
    if (!EphemeralWebAccessTokenService.instance) {
      EphemeralWebAccessTokenService.instance = new EphemeralWebAccessTokenService();
    }
    return EphemeralWebAccessTokenService.instance;
  }

  public createToken(options: EphemeralTokenOptions): EphemeralTokenRecord {
    const token = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    const ttlSeconds = options.ttlSeconds !== undefined ? options.ttlSeconds : 300;
    const expiresAt = now + ttlSeconds * 1000;

    const record: EphemeralTokenRecord = {
      token,
      userId: options.userId,
      surface: options.surface,
      scope: options.scope || 'dashboard_access',
      createdAt: now,
      expiresAt,
      used: false,
    };

    this.tokens.set(token, record);
    return record;
  }

  public validateToken(token: string): EphemeralTokenValidationResult {
    if (!token) {
      return { valid: false, error: 'Token missing' };
    }

    const record = this.tokens.get(token);
    if (!record) {
      return { valid: false, error: 'Token not found' };
    }

    if (record.used) {
      return { valid: false, error: 'Token already used' };
    }

    if (Date.now() > record.expiresAt) {
      this.tokens.delete(token);
      return { valid: false, error: 'Token expired' };
    }

    return {
      valid: true,
      userId: record.userId,
      surface: record.surface,
      scope: record.scope,
    };
  }

  public consumeToken(token: string): EphemeralTokenValidationResult {
    const validation = this.validateToken(token);
    if (!validation.valid) {
      return validation;
    }

    const record = this.tokens.get(token);
    if (record) {
      record.used = true;
      this.tokens.delete(token);
    }

    return validation;
  }

  public revokeToken(token: string): boolean {
    return this.tokens.delete(token);
  }

  public clearExpiredTokens(): number {
    const now = Date.now();
    let removed = 0;
    for (const [token, record] of this.tokens.entries()) {
      if (record.used || now > record.expiresAt) {
        this.tokens.delete(token);
        removed++;
      }
    }
    return removed;
  }

  public getActiveCount(): number {
    this.clearExpiredTokens();
    return this.tokens.size;
  }
}
