export interface TombstoneEntry {
  readonly providerId: string;
  readonly modelId: string;
}

export class TombstoneStore {
  private readonly dead = new Set<string>();

  private static key(providerId: string, modelId: string): string {
    return `${providerId}::${modelId}`;
  }

  mark(providerId: string, modelId: string): void {
    this.dead.add(TombstoneStore.key(providerId, modelId));
  }

  unmark(providerId: string, modelId: string): void {
    this.dead.delete(TombstoneStore.key(providerId, modelId));
  }

  isDead(providerId: string, modelId: string): boolean {
    return this.dead.has(TombstoneStore.key(providerId, modelId));
  }

  list(): TombstoneEntry[] {
    const entries: TombstoneEntry[] = [];
    for (const key of this.dead) {
      const sep = key.indexOf('::');
      if (sep < 0) continue;
      entries.push({ providerId: key.slice(0, sep), modelId: key.slice(sep + 2) });
    }
    return entries;
  }

  clear(): void {
    this.dead.clear();
  }
}
