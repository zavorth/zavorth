import type { StoragePort } from '../../shell/ports.js';
import type { InboxDismissalRecord } from './inbox.types.js';

const DISMISSAL_VERSION = 1;

type DismissalFile = {
  readonly version: number;
  readonly dismissed: readonly InboxDismissalRecord[];
};

export class InboxDismissalStore {
  private readonly storage: StoragePort;
  private readonly storageKey: string;
  private dismissed = new Map<string, number>();

  public constructor(storage: StoragePort, storageKey = 'zv.notification-inbox.dismissals.v1') {
    this.storage = storage;
    this.storageKey = storageKey;
  }

  public load(): void {
    const raw = this.storage.load(this.storageKey);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Partial<DismissalFile>;
      if (parsed.version !== DISMISSAL_VERSION || !Array.isArray(parsed.dismissed)) return;
      this.dismissed = new Map(
        parsed.dismissed
          .filter((entry): entry is InboxDismissalRecord => typeof entry?.id === 'string')
          .map((entry) => [entry.id, entry.dismissedAt]),
      );
    } catch {
      return;
    }
  }

  public isDismissed(id: string): boolean {
    return this.dismissed.has(id);
  }

  public dismiss(id: string, now: number = Date.now()): void {
    this.dismissed.set(id, now);
    this.persist();
  }

  public reconcile(activeIds: ReadonlySet<string>): void {
    let changed = false;
    for (const id of Array.from(this.dismissed.keys())) {
      if (!activeIds.has(id)) {
        this.dismissed.delete(id);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  public snapshot(): readonly InboxDismissalRecord[] {
    return Array.from(this.dismissed.entries()).map(([id, dismissedAt]) => ({ id, dismissedAt }));
  }

  private persist(): void {
    const payload: DismissalFile = {
      version: DISMISSAL_VERSION,
      dismissed: this.snapshot(),
    };
    try {
      this.storage.save(this.storageKey, JSON.stringify(payload));
    } catch {
      return;
    }
  }
}
