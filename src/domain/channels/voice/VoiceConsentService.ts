import { randomUUID } from 'crypto';

export type ConsentStatus = 'pending' | 'accepted' | 'revoked';

export type ConsentRecord = {
  id: string;
  userId: string;
  status: ConsentStatus;
  acceptedAt: string | null;
  revokedAt: string | null;
  scope: string;
  version: string;
};

export type ConsentRequest = {
  userId: string;
  scope?: string;
  version?: string;
};

/**
 * Where the grants live. A grant belongs to a capability, so the storage is
 * indexed by the user and the scope together: revoking the permission to
 * write outside Zavorth must not take the permission to capture the
 * microphone with it.
 */
export type ConsentServiceStorage = {
  load: (userId: string, scope: string) => ConsentRecord | null;
  save: (record: ConsentRecord) => void;
};

const DEFAULT_SCOPE = 'voice-capture-local';
const DEFAULT_VERSION = '1.0';

const normalizeScope = (scope: string | undefined): string =>
  String(scope ?? '').trim() || DEFAULT_SCOPE;

export class VoiceConsentService {
  private readonly storage: ConsentServiceStorage;

  constructor(storage?: ConsentServiceStorage) {
    this.storage = storage || {
      load: () => null,
      save: () => undefined,
    };
  }

  public getStatus(userId: string, scope?: string): ConsentRecord {
    const requestedScope = normalizeScope(scope);
    const existing = this.storage.load(userId, requestedScope);
    if (existing && existing.scope === requestedScope) {
      return existing;
    }
    return {
      id: randomUUID(),
      userId,
      status: 'pending',
      acceptedAt: null,
      revokedAt: null,
      scope: requestedScope,
      version: DEFAULT_VERSION,
    };
  }

  public isConsented(userId: string, scope?: string): boolean {
    return this.getStatus(userId, scope).status === 'accepted';
  }

  public accept(request: ConsentRequest): ConsentRecord {
    const scope = normalizeScope(request.scope);
    const existing = this.getStatus(request.userId, scope);
    const record: ConsentRecord = {
      ...existing,
      status: 'accepted',
      acceptedAt: new Date().toISOString(),
      revokedAt: null,
      scope,
      version: request.version || existing.version,
    };
    this.storage.save(record);
    return record;
  }

  public revoke(userId: string, scope?: string): ConsentRecord {
    const requestedScope = normalizeScope(scope);
    const existing = this.getStatus(userId, requestedScope);
    if (existing.status !== 'accepted') {
      throw new Error(`Cannot revoke consent that has not been accepted (scope ${requestedScope}).`);
    }
    const record: ConsentRecord = {
      ...existing,
      status: 'revoked',
      revokedAt: new Date().toISOString(),
    };
    this.storage.save(record);
    return record;
  }

  public ensureConsented(userId: string, scope?: string): void {
    const requestedScope = normalizeScope(scope);
    if (!this.isConsented(userId, requestedScope)) {
      throw new Error(
        `Voice consent required for user ${userId} (scope ${requestedScope}). User must accept voice privacy consent before using voice features.`,
      );
    }
  }
}
