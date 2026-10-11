export interface BlockedActorEntry {
  readonly platformActorRef: string;
  readonly surface?: string;
  readonly reason: string;
  readonly blockedAt: string;
  readonly expiresAt?: string;
}

export class BlocklistPolicy {
  public static isBlocked(
    platformActorRef: string,
    blockedEntries: readonly BlockedActorEntry[],
    currentTimeIso: string = new Date().toISOString(),
  ): { blocked: boolean; reason?: string } {
    const targetRef = String(platformActorRef || '').trim().toLowerCase();
    if (!targetRef) {
      return { blocked: false };
    }

    const currentMs = Date.parse(currentTimeIso);

    for (const entry of blockedEntries) {
      if (String(entry.platformActorRef || '').trim().toLowerCase() === targetRef) {
        if (entry.expiresAt) {
          const expiryMs = Date.parse(entry.expiresAt);
          if (!Number.isNaN(expiryMs) && currentMs > expiryMs) {
            continue;
          }
        }
        return {
          blocked: true,
          reason: entry.reason || 'Actor is globally blocklisted.',
        };
      }
    }

    return { blocked: false };
  }
}
