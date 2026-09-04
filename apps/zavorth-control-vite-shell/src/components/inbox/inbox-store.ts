import type { I18nPort } from '../../shell/ports.js';
import type { InboxEntry, InboxSnapshot } from './inbox.types.js';

export interface InboxStoreOptions {
  readonly now?: () => number;
}

export class InboxStore {
  private readonly now: () => number;
  private snapshot: InboxSnapshot = { entries: [], blockingCount: 0, totalCount: 0, fetchedAt: 0 };
  private readonly listeners = new Set<(snapshot: InboxSnapshot) => void>();

  public constructor(options: InboxStoreOptions = {}) {
    this.now = options.now ?? Date.now;
  }

  public read(): InboxSnapshot {
    return this.snapshot;
  }

  public replace(entries: readonly InboxEntry[]): InboxSnapshot {
    const blockingCount = entries.filter((entry) => entry.blocking).length;
    this.snapshot = {
      entries: [...entries],
      blockingCount,
      totalCount: entries.length,
      fetchedAt: this.now(),
    };
    this.emit();
    return this.snapshot;
  }

  public remove(id: string): InboxSnapshot {
    return this.replace(this.snapshot.entries.filter((entry) => entry.id !== id));
  }

  public subscribe(listener: (snapshot: InboxSnapshot) => void): () => void {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(this.snapshot);
      } catch {
        continue;
      }
    }
  }
}

export function describeInboxCount(snapshot: InboxSnapshot, i18n: I18nPort): string {
  if (snapshot.totalCount === 0) return i18n.translate('inbox.empty', 'Nothing waiting.');
  return `${snapshot.blockingCount}/${snapshot.totalCount}`;
}
