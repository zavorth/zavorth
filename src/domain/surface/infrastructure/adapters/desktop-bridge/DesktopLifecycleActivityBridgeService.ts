import { logger } from '../../../../../logger.js';
import { readRecentLifecycleJournalEvents } from '../../../../../domain/governance/infrastructure/lifecycle/SystemLifecycleStreamService.js';
import type {
  LifecycleActivityGrantSummary,
  LifecycleActivitySnapshot,
} from '../../../../../contracts/desktop-bridge/DesktopLifecycleActivityContract.js';
import type { GrantVaultSqliteStore } from '../../../../governance/infrastructure/approvals/GrantVaultSqliteStore.js';

export interface DesktopLifecycleActivityBridgeOptions {
  readonly vault: GrantVaultSqliteStore;
  readonly journalPath: string;
}

export class DesktopLifecycleActivityBridgeService {
  private readonly options: DesktopLifecycleActivityBridgeOptions;

  constructor(options: DesktopLifecycleActivityBridgeOptions) {
    this.options = options;
  }

  public getLifecycleActivity(limit = 25): LifecycleActivitySnapshot {
    return {
      events: readRecentLifecycleJournalEvents(this.options.journalPath, limit),
      activeGrants: this.listActiveGrants(),
      journalPath: this.options.journalPath,
    };
  }

  private listActiveGrants(): readonly LifecycleActivityGrantSummary[] {
    try {
      return this.options.vault
        .listActiveGrants()
        .map((grant) => ({
          grantId: grant.grantId,
          namespace: grant.namespace,
          scope: grant.scope,
          grantedAt: grant.grantedAt,
          expiresAt: grant.expiresAt ?? null,
        }));
    } catch (error: unknown) {
      logger.warn('[DesktopLifecycleActivityBridgeService] Failed to list active grants:', error);
      return [];
    }
  }
}
