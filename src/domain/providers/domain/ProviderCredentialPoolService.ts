/**
 * Provider-agnostic credential profile rotation and cooldown pool.
 *
 * Allows any configured provider to maintain multiple credential profiles
 * (API keys, OAuth sessions, local tokens) and rotate away from rate-limited,
 * exhausted, or temporarily failing credentials before escalating to an
 * alternate provider.
 */

export type CredentialProfileKind = 'api_key' | 'oauth' | 'token' | 'local';

export interface ProviderCredentialProfile {
  readonly profileId: string;
  readonly providerId: string;
  readonly label?: string;
  readonly kind: CredentialProfileKind;
  readonly priority: number;
  readonly enabled?: boolean;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface CredentialHealthSnapshot {
  readonly profileId: string;
  readonly providerId: string;
  readonly healthy: boolean;
  readonly cooldownRemainingMs: number;
  readonly consecutiveFailures: number;
  readonly lastUsedAtMs: number | null;
  readonly lastErrorReason?: string;
}

export interface CredentialRotationOptions {
  readonly cooldownLadderMs?: readonly number[];
  readonly now?: () => number;
}

const DEFAULT_COOLDOWN_LADDER_MS: readonly number[] = [15_000, 60_000, 300_000, 900_000];

interface MutableCredentialState {
  profile: ProviderCredentialProfile;
  consecutiveFailures: number;
  blockedUntilMs: number;
  lastUsedAtMs: number | null;
  lastErrorReason?: string;
}

export class ProviderCredentialPoolService {
  private readonly cooldownLadderMs: readonly number[];
  private readonly now: () => number;
  private readonly statesByProvider = new Map<string, Map<string, MutableCredentialState>>();

  constructor(options: CredentialRotationOptions = {}) {
    this.cooldownLadderMs =
      options.cooldownLadderMs && options.cooldownLadderMs.length > 0
        ? options.cooldownLadderMs
        : DEFAULT_COOLDOWN_LADDER_MS;
    this.now = options.now ?? (() => Date.now());
  }

  public registerProfile(profile: ProviderCredentialProfile): void {
    const providerKey = this.normalizeProviderKey(profile.providerId);
    let providerMap = this.statesByProvider.get(providerKey);
    if (!providerMap) {
      providerMap = new Map<string, MutableCredentialState>();
      this.statesByProvider.set(providerKey, providerMap);
    }
    const existing = providerMap.get(profile.profileId);
    providerMap.set(profile.profileId, {
      profile,
      consecutiveFailures: existing?.consecutiveFailures ?? 0,
      blockedUntilMs: existing?.blockedUntilMs ?? 0,
      lastUsedAtMs: existing?.lastUsedAtMs ?? null,
      lastErrorReason: existing?.lastErrorReason,
    });
  }

  public removeProfile(providerId: string, profileId: string): boolean {
    const providerMap = this.statesByProvider.get(this.normalizeProviderKey(providerId));
    if (!providerMap) return false;
    return providerMap.delete(profileId);
  }

  public listProfiles(providerId: string): readonly ProviderCredentialProfile[] {
    const providerMap = this.statesByProvider.get(this.normalizeProviderKey(providerId));
    if (!providerMap) return [];
    return [...providerMap.values()].map((entry) => entry.profile);
  }

  /**
   * Selects the best currently available credential profile for a provider,
   * ordering by explicit priority first and least-recently-used second.
   */
  public selectProfile(
    providerId: string,
    excludeProfileIds?: ReadonlySet<string>,
  ): ProviderCredentialProfile | null {
    const providerMap = this.statesByProvider.get(this.normalizeProviderKey(providerId));
    if (!providerMap || providerMap.size === 0) return null;

    const currentMs = this.now();
    const candidates = [...providerMap.values()].filter((entry) => {
      if (entry.profile.enabled === false) return false;
      if (excludeProfileIds?.has(entry.profile.profileId)) return false;
      return entry.blockedUntilMs <= currentMs;
    });

    if (candidates.length === 0) return null;

    candidates.sort((left, right) => {
      if (left.profile.priority !== right.profile.priority) {
        return left.profile.priority - right.profile.priority;
      }
      const leftUsed = left.lastUsedAtMs ?? -1;
      const rightUsed = right.lastUsedAtMs ?? -1;
      if (leftUsed !== rightUsed) {
        return leftUsed - rightUsed;
      }
      return left.profile.profileId.localeCompare(right.profile.profileId);
    });

    const chosen = candidates[0]!;
    chosen.lastUsedAtMs = currentMs;
    return chosen.profile;
  }

  public recordSuccess(providerId: string, profileId: string): void {
    const entry = this.getState(providerId, profileId);
    if (!entry) return;
    entry.consecutiveFailures = 0;
    entry.blockedUntilMs = 0;
    entry.lastErrorReason = undefined;
    entry.lastUsedAtMs = this.now();
  }

  public recordFailure(
    providerId: string,
    profileId: string,
    options?: {
      readonly reason?: string;
      readonly retryAfterMs?: number;
      readonly permanent?: boolean;
    },
  ): CredentialHealthSnapshot | null {
    const entry = this.getState(providerId, profileId);
    if (!entry) return null;

    const currentMs = this.now();
    entry.consecutiveFailures += 1;
    entry.lastErrorReason = options?.reason;

    if (options?.permanent) {
      entry.profile = { ...entry.profile, enabled: false };
      entry.blockedUntilMs = Number.MAX_SAFE_INTEGER;
    } else {
      const ladderIndex = Math.min(entry.consecutiveFailures - 1, this.cooldownLadderMs.length - 1);
      const computedDelay = this.cooldownLadderMs[ladderIndex]!;
      const delayMs =
        typeof options?.retryAfterMs === 'number' && options.retryAfterMs > 0
          ? Math.max(options.retryAfterMs, computedDelay)
          : computedDelay;
      entry.blockedUntilMs = currentMs + delayMs;
    }

    return this.toSnapshot(entry, currentMs);
  }

  public getHealthSnapshots(providerId: string): readonly CredentialHealthSnapshot[] {
    const providerMap = this.statesByProvider.get(this.normalizeProviderKey(providerId));
    if (!providerMap) return [];
    const currentMs = this.now();
    return [...providerMap.values()].map((entry) => this.toSnapshot(entry, currentMs));
  }

  private getState(providerId: string, profileId: string): MutableCredentialState | null {
    const providerMap = this.statesByProvider.get(this.normalizeProviderKey(providerId));
    return providerMap?.get(profileId) ?? null;
  }

  private toSnapshot(entry: MutableCredentialState, currentMs: number): CredentialHealthSnapshot {
    const remaining =
      entry.profile.enabled === false
        ? Number.POSITIVE_INFINITY
        : Math.max(0, entry.blockedUntilMs - currentMs);
    return {
      profileId: entry.profile.profileId,
      providerId: entry.profile.providerId,
      healthy: entry.profile.enabled !== false && remaining === 0,
      cooldownRemainingMs: Number.isFinite(remaining) ? remaining : -1,
      consecutiveFailures: entry.consecutiveFailures,
      lastUsedAtMs: entry.lastUsedAtMs,
      lastErrorReason: entry.lastErrorReason,
    };
  }

  private normalizeProviderKey(providerId: string): string {
    return providerId.trim().toLowerCase();
  }
}
