import { logger } from '../../../logger.js';

/**
 * F26.6 — Lifecycle ops for the capability plane.
 * Version pin, safe update with preview, one-command rollback, and auto
 * quarantine of misbehaving providers (triggered by the circuit breaker).
 */

export type CapabilityVersionEntry = {
  providerId: string;
  pinnedVersion: string;
  currentVersion: string;
  updatedAt: string;
  pendingUpdate?: { version: string; changelog: string };
};

export type CapabilityQuarantine = {
  providerId: string;
  reason: string;
  quarantinedAt: string;
  failureCount: number;
  toolsHidden: string[];
};

export class CapabilityLifecycleService {
  private readonly versions = new Map<string, CapabilityVersionEntry>();
  private readonly quarantines = new Map<string, CapabilityQuarantine>();
  private readonly failureCounts = new Map<string, number>();
  private readonly now: () => Date;
  private readonly failureThreshold: number;

  constructor(options: { now?: () => Date; failureThreshold?: number } = {}) {
    this.now = options.now || (() => new Date());
    this.failureThreshold = options.failureThreshold ?? 3;
  }

  public pin(providerId: string, version: string): CapabilityVersionEntry {
    const existing = this.versions.get(providerId);
    const entry: CapabilityVersionEntry = {
      providerId,
      pinnedVersion: version,
      currentVersion: existing?.currentVersion || version,
      updatedAt: this.now().toISOString(),
    };
    this.versions.set(providerId, entry);
    return { ...entry };
  }

  public updateProviderVersion(
    providerId: string,
    nextVersion: string,
    changelog: string,
  ): { rolledBack: boolean; record: CapabilityVersionEntry } {
    const entry = this.versions.get(providerId);
    if (!entry) throw new Error(`No version registered for ${providerId}`);
    entry.pendingUpdate = { version: nextVersion, changelog };
    entry.currentVersion = nextVersion;
    entry.updatedAt = this.now().toISOString();
    logger.info(`[CapabilityLifecycle] provider ${providerId} updated to ${nextVersion}: ${changelog}`);
    return { rolledBack: false, record: { ...entry } };
  }

  public rollbackProviderVersion(providerId: string): CapabilityVersionEntry | null {
    const entry = this.versions.get(providerId);
    if (!entry || !entry.pendingUpdate) return null;
    entry.currentVersion = entry.pinnedVersion;
    entry.pendingUpdate = undefined;
    entry.updatedAt = this.now().toISOString();
    return { ...entry };
  }

  public recordFailure(providerId: string, toolNames: string[], reason: string): CapabilityQuarantine | null {
    const count = (this.failureCounts.get(providerId) || 0) + 1;
    this.failureCounts.set(providerId, count);
    const existing = this.quarantines.get(providerId);
    if (existing) return { ...existing, toolsHidden: [...existing.toolsHidden] };
    if (count >= this.failureThreshold) {
      const quarantine: CapabilityQuarantine = {
        providerId,
        reason,
        quarantinedAt: this.now().toISOString(),
        failureCount: count,
        toolsHidden: [...toolNames],
      };
      this.quarantines.set(providerId, quarantine);
      logger.warn(`[CapabilityLifecycle] provider ${providerId} quarantined after ${count} failures: ${reason}`);
      return { ...quarantine };
    }
    return null;
  }

  public liftQuarantine(providerId: string): boolean {
    return this.quarantines.delete(providerId);
  }

  public isQuarantined(providerId: string): boolean {
    return this.quarantines.has(providerId);
  }

  public snapshot() {
    return {
      versions: [...this.versions.values()].map((entry) => ({ ...entry })),
      quarantines: [...this.quarantines.values()].map((q) => ({ ...q, toolsHidden: [...q.toolsHidden] })),
    };
  }
}
